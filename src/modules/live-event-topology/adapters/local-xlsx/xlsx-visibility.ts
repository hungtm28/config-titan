function decode(bytes: Uint8Array) {
  return new TextDecoder('utf-8').decode(bytes);
}

function attribute(source: string, name: string) {
  const escaped = name.replace(':', '\\:');
  const match = source.match(new RegExp(`(?:^|\\s)(?:[\\w.-]+:)?${escaped}=(?:"([^"]*)"|'([^']*)')`));
  return match?.[1] ?? match?.[2];
}

function elementMatches(xml: string, localName: string) {
  return [...xml.matchAll(new RegExp(`<(?:(?:[\\w.-]+):)?${localName}\\b[^>]*>`, 'g'))].map(([tag]) => tag);
}

function resolveTarget(target: string) {
  const segments = (target.startsWith('/') ? target.slice(1).split('/') : ['xl', ...target.split('/')]);
  const resolved: string[] = [];
  for (const segment of segments) {
    if (segment === '..') resolved.pop();
    else if (segment && segment !== '.') resolved.push(segment);
  }
  return resolved.join('/');
}

function isTrue(value: string | undefined) {
  return value !== undefined && /^(?:1|true)$/i.test(value);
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

export async function parseVisibilityXml(
  workbookXml: string,
  relationshipsXml: string,
  readSheet: (path: string) => Promise<string | undefined>,
) {
  try {
    const rels = new Map(
      elementMatches(relationshipsXml, 'Relationship').map((tag) =>
        [attribute(tag, 'Id'), attribute(tag, 'Target')] as const,
      ),
    );
    const sheets = await Promise.all(elementMatches(workbookXml, 'sheet').map(async (tag) => {
      const name = attribute(tag, 'name') ?? '';
      const relationshipId = attribute(tag, 'id') ?? '';
      const target = rels.get(relationshipId);
      if (!target) throw new Error(`Worksheet relationship is missing for ${name || 'unnamed sheet'}.`);
      const sheetXml = await readSheet(resolveTarget(target));
      if (!sheetXml) throw new Error(`Worksheet XML is missing for ${name}.`);
      return {
        name,
        hidden: /^(?:hidden|veryHidden)$/i.test(attribute(tag, 'state') ?? ''),
        hiddenRows: elementMatches(sheetXml, 'row')
          .filter((row) => isTrue(attribute(row, 'hidden')))
          .map((row) => Number(attribute(row, 'r')))
          .filter(Number.isFinite),
      };
    }));
    return { complete: true, sheets, warning: undefined };
  } catch (error) {
    return {
      complete: false,
      sheets: [],
      warning: error instanceof Error ? error.message : 'Unknown XLSX metadata error.',
    };
  }
}

export async function readXlsxVisibility(input: ArrayBuffer | Uint8Array) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  try {
    const workbook = await unzipEntry(bytes, 'xl/workbook.xml');
    const relationships = await unzipEntry(bytes, 'xl/_rels/workbook.xml.rels');
    if (!workbook || !relationships) {
      return { complete: false, sheets: [], warning: 'Missing workbook or relationship XML.' };
    }
    return parseVisibilityXml(decode(workbook), decode(relationships), async (path) => {
      const sheet = await unzipEntry(bytes, path);
      return sheet ? decode(sheet) : undefined;
    });
  } catch (error) {
    return {
      complete: false,
      sheets: [],
      warning: error instanceof Error ? error.message : 'Unknown XLSX metadata error.',
    };
  }
}
