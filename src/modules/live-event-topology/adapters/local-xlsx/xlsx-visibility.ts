function decode(bytes: Uint8Array) {
  return new TextDecoder('utf-8').decode(bytes);
}

function attribute(source: string, name: string) {
  const match = source.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`));
  return match?.[1];
}

async function unzipEntry(bytes: Uint8Array, name: string): Promise<Uint8Array | undefined> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('Invalid XLSX archive.');
  const centralOffset = view.getUint32(end + 16, true);
  const centralCount = view.getUint16(end + 10, true);
  let offset = centralOffset;
  for (let index = 0; index < centralCount; index += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const size = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const entryName = decode(bytes.slice(offset + 46, offset + 46 + nameLength));
    const localOffset = view.getUint32(offset + 42, true);
    offset += 46 + nameLength + extraLength + commentLength;
    if (entryName !== name) continue;
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    if (method === 0) return bytes.slice(dataStart, dataStart + size);
    if (method !== 8 || typeof DecompressionStream === 'undefined') {
      throw new Error(`Unsupported XLSX compression for ${name}.`);
    }
    const stream = new Blob([bytes.slice(dataStart, dataStart + size)])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return undefined;
}

export async function readXlsxVisibility(input: ArrayBuffer | Uint8Array) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const workbook = await unzipEntry(bytes, 'xl/workbook.xml');
  const relationships = await unzipEntry(bytes, 'xl/_rels/workbook.xml.rels');
  if (!workbook || !relationships) return [];
  const rels = new Map(
    [...decode(relationships).matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) =>
      [attribute(tag, 'Id'), attribute(tag, 'Target')] as const,
    ),
  );
  return Promise.all([...decode(workbook).matchAll(/<sheet\b[^>]*>/g)].map(async ([tag]) => {
    const name = attribute(tag, 'name') ?? '';
    const relationshipId = attribute(tag, 'r:id') ?? '';
    const target = rels.get(relationshipId) ?? '';
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`.replace('xl/../', '');
    const sheetXml = await unzipEntry(bytes, path);
    const hiddenRows = sheetXml
      ? [...decode(sheetXml).matchAll(/<row\b[^>]*\bhidden="1"[^>]*>/g)]
          .map(([row]) => Number(attribute(row, 'r')))
      : [];
    return {
      name,
      hidden: /(?:state="hidden"|state="veryHidden")/.test(tag),
      hiddenRows,
    };
  }));
}
