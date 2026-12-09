import readXlsxFile from 'read-excel-file/browser';
import type { Branch, DeviceRole, Event, EventAllocation } from '../../domain/models';
import { isDiscardableAllocationValue, redactCredentialLikeText } from '../../domain/redact';
import type { WorkbookRows, XlsxParseOptions, XlsxParseResult, XlsxParser } from '../../ports/xlsx-parser';
import { readXlsxVisibility } from './xlsx-visibility';

type BlockKind = 'hn' | 'hcm' | 'satellite';
type HeaderProfile = {
  siteIndex: number;
  timeIndex: number;
  titleIndex: number;
  titleEmbeddedTime: boolean;
  columns: Array<{ index: number; header: string; role: DeviceRole; branch: Branch; isJob: boolean; kind: 'device' | 'signal-source'; isGateway: boolean }>;
};

const timePattern = /(?:\b([01]?\d|2[0-3]):([0-5]\d)\b|\b([01]?\d|2[0-3])h([0-5]\d)\b)/gi;
const ignoredHeader = /biss|encryption|khóa mã|stream key|pass|password|url|ip nhận|ip kh|ip khách|cms|finside|digital|test time|time test|frequency|freq|parameter/i;

function fingerprint(value: string) {
  let hash = 0x811c9dc5;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  return `fnv1a:${(hash >>> 0).toString(16)}`;
}

function clean(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.valueOf())) {
    return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
  }
  return redactCredentialLikeText(value).replace(/\s+/g, ' ').trim();
}

function raw(value: unknown) {
  return redactCredentialLikeText(value).trim();
}

export function worksheetDay(name: string, selectedMonth: number): number | undefined {
  const normalized = name.trim().replace(/[.]/g, '');
  const dayOnly = normalized.match(/^0?([1-9]|[12]\d|3[01])$/);
  if (dayOnly) return Number(dayOnly[1]);
  const date = normalized.match(/(?:^|[^\d])0?([1-9]|[12]\d|3[01])[\s/-]+0?(\d{1,2})(?:$|[^\d])/);
  if (date && Number(date[2]) === selectedMonth) return Number(date[1]);
  const containsDay = normalized.match(/(?:ngày|day)\s*0?([1-9]|[12]\d|3[01])/i);
  return containsDay ? Number(containsDay[1]) : undefined;
}

function fullIpv4(value: string) {
  const match = value.match(/\b((?:\d{1,3}\.){3}\d{1,3})\b/);
  if (!match) return undefined;
  return match[1].split('.').every((part) => Number(part) <= 255) ? match[1] : undefined;
}

function roleFromHeader(header: string): DeviceRole | undefined {
  if (ignoredHeader.test(header)) return undefined;
  if (/transcod|trancod/i.test(header)) return 'transcoder';
  if (/decoder|rx\s*studio|ns\s*\/\s*rx|ns2000|rx2000|ird/i.test(header)) return 'decoder';
  if (/encoder|titan\s*backup/i.test(header)) return 'encoder';
  if (/cabin|kumo|studio.cabin|địa chỉ nhận/i.test(header)) return 'processor';
  if (/nea[- /\s]*live?|nealine|nealiv|origin/i.test(header)) return 'origin';
  if (/source\s*(?:data|main|bk|aon|pon)?|input\s*raw|nimble|zixi|satellite|vệ tinh/i.test(header)) return 'signal-source';
  if (/gateway/i.test(header)) return 'contribution';
  if (/partner output|thiết bị chuyển/i.test(header)) return 'distribution';
  if (/ip multicast/i.test(header)) return 'transcoder';
  if (/vleague.*esport/i.test(header)) return 'transcoder';
  return undefined;
}

function isJobHeader(header: string) {
  if (/(^|\W)job($|\W)|kênh sự kiện|kênh ott|thiết bị ht/i.test(header)) return true;
  return !ignoredHeader.test(header) && false;
}

function isSourceHeader(header: string) {
  return /^(?:source|input raw|địa chỉ nhận|0\.\s*nimble|nimble|zixi)/i.test(header);
}

function branchFromHeader(header: string, fallback: Branch = 'unknown'): Branch {
  if (/backup|\bbk\b|\b5b\b/i.test(header)) return 'backup';
  if (/main|\braw main\b|\b5a\b/i.test(header)) return 'main';
  if (/ip multicast/i.test(header)) return 'main';
  if (/vleague.*esport/i.test(header)) return 'backup';
  return fallback;
}

function detectBlock(row: unknown[]): BlockKind | undefined {
  const values = row.map(clean).filter(Boolean);
  const text = values.join(' ');
  if (values.length > 3) return undefined;
  if (/checklist\s+vệ\s+tinh|checklist.*satellite/i.test(text)) return 'satellite';
  if (/checklist\s+sự\s+kiện\s+hcm/i.test(text)) return 'hcm';
  if (/checklist\s+sự\s+kiện\s+hn/i.test(text) || values.length === 1 && /^HN$/i.test(text)) return 'hn';
  return undefined;
}


function detectHeader(row: unknown[], blockKind: BlockKind | undefined): HeaderProfile | undefined {
  const values = row.map(clean);
  const siteIndex = values.findIndex((value) => /^site$/i.test(value));
  const timeIndex = values.findIndex((value) => /time thể thao|^time$|schedule|giờ/i.test(value));
  const titleIndex = values.findIndex((value) => /^(tên chương trình|chương trình|title|program|programme|event)$/i.test(value));
  if (titleIndex < 0 || (siteIndex < 0 && !/^(HN|HCM|Date)$/i.test(values[0]))) return undefined;
  const columns = values.flatMap((header, index) => {
    const role = roleFromHeader(header);
    const isJob = isJobHeader(header);
    if (!role && !isJob) return [];
    return [{
      index,
      header,
      role: role ?? 'unknown',
      branch: branchFromHeader(header),
      isJob,
      kind: isSourceHeader(header) && !/gateway/i.test(header) ? 'signal-source' as const : 'device' as const,
      isGateway: /gateway/i.test(header),
    }];
  });
  if (columns.length === 0) return undefined;
  return {
    siteIndex,
    timeIndex,
    titleIndex,
    titleEmbeddedTime: timeIndex < 0 && blockKind === 'hcm',
    columns,
  };
}

function parseTimes(value: string) {
  const values = [...value.matchAll(timePattern)].map((match) => `${(match[1] ?? match[3]).padStart(2, '0')}:${match[2] ?? match[4]}`);
  return values.length ? [values[0], values[1] ?? values[0]] as const : undefined;
}

function dateInstant(year: number, month: number, day: number, time: string, nextDay = false) {
  const [hours, minutes] = time.split(':').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (nextDay) date.setUTCDate(date.getUTCDate() + 1);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00+07:00`;
}

function fragments(value: string) {
  return value
    .split(/\r?\n/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter((part) => part && !isDiscardableAllocationValue(part))
    .filter((part) => !/(?:PASSPHRASE|BISS\s*KEY?|password|stream key)/i.test(part));
}

export function parseEncoderAllocation(value: string) {
  const matches = [...value.matchAll(/(?:^|\n)\s*(?:Enc|Encoder)\s*[:#-]?\s*(\d{2,3})\s*:\s*([^\r\n]+)/gi)];
  return matches.map((match) => {
    const suffix = match[1];
    const rawValue = match[0].trim();
    const outputs = [...rawValue.matchAll(/\((\s*(?:9|10)\.[^)]+)\)/g)]
      .map((output) => output[1].trim())
      .filter(Boolean)
      .map((reference) => ({
        reference,
        vlan: reference.startsWith('9.') ? 62 as const : reference.startsWith('10.') ? 50 as const : undefined,
      }));
    let channelName = match[2].trim();
    for (const output of outputs) {
      channelName = channelName.replace(`(${output.reference})`, '').trim();
    }
    return { suffix, channelName, outputReferences: outputs, rawValue };
  });
}

export function parseSignalReference(value: string): {
  reference: string;
  protocol: 'udp' | 'srt' | 'rtp' | 'http' | 'other';
  port?: number;
  vlan?: number;
} | undefined {
  const cleaned = value.replace(/^(?:Vlan\s*\d+\s*:?\s*)/i, '').trim();
  if (/(?:passphrase|biss|credential|password|stream key)/i.test(cleaned)) return undefined;
  const url = cleaned.match(/^(udp|srt|rtp):\/\/((?:\d{1,3}\.){3}\d{1,3}|9\.\d+(?:\.\d+)?|10\.\d+(?:\.\d+)?)(?::(\d+))?/i);
  if (url) {
    const address = url[2];
    return { reference: `${url[1].toLowerCase()}://${address}${url[3] ? `:${url[3]}` : ''}`, protocol: url[1].toLowerCase() as 'udp' | 'srt' | 'rtp', port: url[3] ? Number(url[3]) : undefined, vlan: address.startsWith('9.') ? 62 : address.startsWith('10.') ? 50 : undefined };
  }
  const rawAddress = cleaned.match(/((?:\d{1,3}\.){3}\d{1,3}|9\.\d+(?:\.\d+){0,2}|10\.\d+(?:\.\d+){0,2})(?::(\d+))?/);
  if (!rawAddress) return undefined;
  const address = rawAddress[1];
  return {
    reference: `${address}${rawAddress[2] ? `:${rawAddress[2]}` : ''}`,
    protocol: /multicast|udp/i.test(cleaned) || address.startsWith('239.') || address.startsWith('225.') ? 'udp' : 'other',
    port: rawAddress[2] ? Number(rawAddress[2]) : undefined,
    vlan: address.startsWith('9.') ? 62 : address.startsWith('10.') ? 50 : undefined,
  };
}

function inferRoleFromValue(value: string): DeviceRole | undefined {
  if (/^\s*GW\s*|\bGW\s*(?:64|65)\b/i.test(value)) return 'contribution';
  if (/^(?:De|Decoder|IRD)\s+/i.test(value)) return 'decoder';
  if (/^(?:Cabin|Kumo)\s*/i.test(value) || /Cabin\s+\d/i.test(value)) return 'processor';
  if (/^(?:Enc|Encoder)\s+/i.test(value)) return 'encoder';
  if (/^(?:su-kien|event)[\s-]/i.test(value)) return 'origin';
  return undefined;
}

function inferBranchFromValue(value: string, fallback: Branch): Branch {
  if (/\bGW\s*64\b|\bDe\s*203\b|#201|=>\s*201|\bbackup\b|\bbk\b/i.test(value)) return 'backup';
  if (/\bGW\s*65\b|\bDe\s*202\b|#200|=>\s*200/i.test(value)) return 'main';
  return fallback;
}

function contributionType(event: string, sourceText: string): Event['contributionType'] {
  const text = `${event} ${sourceText}`;
  if (/talk|bản tin|khát vọng|direct feed|thả sóng|studio/i.test(text)) return /talk|bản tin|khát vọng/i.test(text) ? 'studio-talk' : 'direct-feed';
  if (/satellite|vệ tinh|dvbs|dvbs2/i.test(text)) return 'satellite';
  if (/\bsrt\b|gateway|gw\s*\d/i.test(text)) return 'srt';
  return 'unknown';
}

function titanGroups(value: string, branch: Branch) {
  const groups: Array<{ id: string; branch: Branch; jobs: string[] }> = [];
  let activeBranch = branch;
  let current: (typeof groups)[number] | undefined;
  for (const rawLine of value.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line || isDiscardableAllocationValue(line)) continue;
    if (/^\(?(?:Main)\)?:?\s*OK$/i.test(line)) {
      activeBranch = 'main';
      continue;
    }
    if (/^\(?(?:BK|Backup)\)?:?\s*OK$/i.test(line)) {
      activeBranch = 'backup';
      continue;
    }
    const identified = line.match(/^(\d{2,3}):\s*(.+)$/);
    if (identified) {
      current = { id: identified[1], branch: activeBranch, jobs: [identified[2]] };
      groups.push(current);
      continue;
    }
    if (current && /H264|H265|Cmaf|audio|IP\d+|EPL_|Event_/i.test(line)) {
      current.jobs.push(line);
    }
  }
  return groups;
}

function formatFromText(value: string): Event['format'] {
  if (/\b4k\b|\bUHD\b/i.test(value)) return 'uhd';
  if (/\bHD\b/i.test(value)) return 'hd';
  return 'unknown';
}

function lifecycle(startsAt: string, endsAt: string, now = new Date()): Event['lifecycle'] {
  const start = new Date(startsAt).valueOf();
  const end = new Date(endsAt).valueOf();
  if (now.valueOf() < start) return 'upcoming';
  if (now.valueOf() >= end) return 'ended';
  return 'active';
}

function parseSheet(name: string, rows: unknown[][], hiddenRows: number[], options: XlsxParseOptions, events: Event[], warnings: string[]) {
  const sheetDay = worksheetDay(name, options.selectedMonth);
  if (!sheetDay) {
    warnings.push(`Skipped ${name}: worksheet is not a day sheet.`);
    return;
  }
  let block: BlockKind = 'hn';
  let profile: HeaderProfile | undefined;
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    if (hiddenRows.includes(rowIndex + 1)) continue;
    const current = rows[rowIndex];
    const nextBlock = detectBlock(current);
    if (nextBlock) {
      block = nextBlock;
      profile = undefined;
    }
    const header = detectHeader(current, block);
    if (header) {
      const headerSite = current.map(clean)[0];
      if (/^HCM$/i.test(headerSite)) block = 'hcm';
      if (/^HN$/i.test(headerSite)) block = 'hn';
      profile = header;
      continue;
    }
    if (!profile) continue;
    const values = current.map(clean);
    const titleCell = values[profile.titleIndex] ?? '';
    const titleMatch = parseTimes(profile.titleEmbeddedTime ? titleCell : values[profile.timeIndex] ?? '');
    if (!titleMatch) continue;
    const titleEmbeddedTime = profile.titleEmbeddedTime;
    const detailTitle = values[profile.titleIndex + (titleEmbeddedTime ? 1 : 0)] ?? '';
    const primaryTitle = titleEmbeddedTime
      ? titleCell.replace(/^\s*(?:\d{1,2}:\d{2}|\d{1,2}h\d{2})\s*(?:ngày\s+\d{1,2}\/\d{1,2})?\s*/i, '').trim()
      : titleCell;
    const title = [primaryTitle, titleEmbeddedTime ? detailTitle : ''].filter(Boolean).join(' — ');
    if (!title || /^(CHECKLIST|Site|False|True)$/i.test(title)) continue;
    const explicitDate = `${values[profile.timeIndex] ?? ''} ${titleCell}`.match(/ngày\s+(\d{1,2})\/(\d{1,2})/i);
    const day = explicitDate ? Number(explicitDate[1]) : sheetDay;
    const month = explicitDate ? Number(explicitDate[2]) : options.selectedMonth;
    const checklistDate = dateInstant(options.selectedYear, options.selectedMonth, sheetDay, '00:00').slice(0, 10);
    const siteCell = profile.siteIndex >= 0 ? values[profile.siteIndex] ?? '' : '';
    const site: Event['site'] = /HCM/i.test(siteCell) || block === 'hcm' ? 'HCM' : /HN/i.test(siteCell) || block === 'hn' || block === 'satellite' ? 'HN' : 'unknown';
    const [start, end] = titleMatch;
    const titleDayIsNextMonth = explicitDate && month < options.selectedMonth;
    const eventYear = titleDayIsNextMonth ? options.selectedYear + 1 : options.selectedYear;
    const startsAt = dateInstant(eventYear, month, day, start);
    const endsAt = dateInstant(eventYear, month, day, end, end < start);
    const coordinate = { worksheet: name, row: rowIndex + 1, block: block.toUpperCase() };
    const allocations: EventAllocation[] = [];
    let hasGateway = false;
    for (const column of profile.columns) {
      const rawColumnValue = raw(current[column.index]);
      if (/transcod|trancod|titan\s*(?:encoder|backup)/i.test(column.header)) {
        const ips = rawColumnValue.split(/\r?\n/).map(fullIpv4).filter((ip): ip is string => Boolean(ip));
        if (ips.length > 0) {
          for (const ip of ips) {
            const number = ip.split('.').at(-1);
            allocations.push({
              id: '',
              eventId: '',
              rawRole: column.header,
              role: /titan\s*encoder|titan\s*backup/i.test(column.header) ? 'encoder' : 'transcoder',
              kind: 'device',
              branch: column.branch,
              sourceCoordinate: { ...coordinate, column: String(column.index + 1), columnName: column.header },
              deviceCandidates: [{
                name: number ? `TITAN ${number}` : 'TITAN',
                deviceId: `${site}:${ip}`,
                managementIp: ip,
                site,
                siteEvidence: 'inherited',
                branch: column.branch,
                confidence: 'verified',
              }],
              jobCandidates: [],
              warnings: ['Job association needs manual review'],
            });
          }
          continue;
        }
      }
      if (/transcod|trancod/i.test(column.header)) {
        const groups = titanGroups(rawColumnValue, column.branch);
        if (groups.length > 0) {
          for (const group of groups) {
            allocations.push({
              id: '',
              eventId: '',
              rawRole: column.header,
              role: 'transcoder',
              kind: 'device',
              branch: group.branch,
              sourceCoordinate: { ...coordinate, column: String(column.index + 1), columnName: column.header },
              deviceCandidates: [{ name: `TITAN ${group.id}`, deviceId: `titan:${group.id}`, branch: group.branch, confidence: 'verified' }],
              jobCandidates: group.jobs.map((name) => ({ name, confidence: 'inferred' })),
              warnings: [],
            });
          }
          continue;
        }
      }
      if (/nea[- /\s]*live?|nealine|nealiv|origin/i.test(column.header)) {
        const fragmentsInCell = fragments(rawColumnValue);
        const channels = fragmentsInCell.filter((line) => !/^\d+(?:\.\d+){1,3}(?::\d+)?$/.test(line));
        if (channels.length > 0) {
          const physicalHosts = fragmentsInCell.flatMap((line) => {
            const address = fullIpv4(line)?.split('.');
            const suffix = address?.at(-1);
            if (suffix !== '223' && suffix !== '224') return [];
            return [{
              name: suffix === '223' ? 'NEA-Live Main' : 'NEA-Live Slave',
              deviceId: `nea-live:hcm:${suffix === '223' ? 'main' : 'slave'}`,
              branch: suffix === '223' ? 'main' as const : 'backup' as const,
              confidence: 'verified' as const,
              site: 'HCM' as const,
            }];
          });
          allocations.push({
            id: '',
            eventId: '',
            rawRole: column.header,
            role: 'origin',
            kind: 'device',
            branch: column.branch,
            sourceCoordinate: { ...coordinate, column: String(column.index + 1), columnName: column.header },
            deviceCandidates: physicalHosts.length > 0
              ? physicalHosts
              : [{ name: 'NEA-Live', branch: column.branch, confidence: 'inferred', site: /HCM/i.test(column.header) ? 'HCM' as const : undefined }],
            jobCandidates: channels.map((name) => ({ name, confidence: 'inferred' })),
            warnings: [],
          });
          continue;
        }
      }
      for (const [part, text] of fragments(raw(current[column.index])).entries()) {
        if (column.role === 'encoder') {
          const encoderEntries = parseEncoderAllocation(text);
          if (encoderEntries.length > 0) {
            for (const entry of encoderEntries) {
              allocations.push({
                id: '',
                eventId: '',
                rawRole: column.header,
                rawValue: entry.rawValue,
                role: 'encoder',
                kind: 'device',
                branch: 'unknown',
                sourceCoordinate: { ...coordinate, column: String(column.index + 1), columnName: column.header },
                deviceCandidates: [{
                  name: `Enc ${entry.suffix}`,
                  branch: 'unknown',
                  confidence: 'inferred',
                  site: site === 'HCM' ? 'HCM' : 'HN',
                  siteEvidence: 'inherited',
                }],
                jobCandidates: entry.channelName ? [{ name: entry.channelName, confidence: 'inferred' }] : [],
                channelNames: entry.channelName ? [entry.channelName] : [],
                outputReferences: entry.outputReferences,
                warnings: [],
              });
            }
            continue;
          }
        }
        const signal = column.kind === 'signal-source' ? parseSignalReference(text) : undefined;
        if (column.kind === 'signal-source' && !signal) continue;
        const allowContentRole = /^(?:RX Studio|Titan Encoder|Titan backup|Job)$/i.test(column.header);
        const valueRole = allowContentRole ? inferRoleFromValue(text) : undefined;
        if ((column.isGateway || valueRole === 'contribution') && text && !isDiscardableAllocationValue(text)) hasGateway = true;
        const branch = inferBranchFromValue(text, column.branch !== 'unknown' ? column.branch : 'unknown');
        const isJob = column.isJob && !valueRole || !valueRole && (column.role === 'unknown' || /job|kênh sự kiện/i.test(column.header)) && !/^[\d.]+$/.test(text);
        const role = isJob ? 'unknown' : valueRole ?? column.role;
        const networkValue = /(?:\d{1,3}\.){1,3}\d{1,3}|=>/.test(text);
        const devicePrefix = column.role === 'contribution' && /SRT|Zixi|Nimble|GW/i.test(text)
          ? text.split(/\s+(?:IP|Vlan|=>)|:\s*\d/i)[0].trim()
          : '';
        const genericRole = column.role === 'distribution' ? 'Partner Output' : column.role === 'transcoder' ? 'Transcoder' : column.role === 'decoder' ? 'Decoder' : column.role === 'encoder' ? 'Encoder' : 'Source';
        const label = networkValue && !devicePrefix
          ? `${genericRole} ${branch !== 'unknown' ? branch : ''}`.trim()
          : devicePrefix || role === 'origin' && /^(?:su-kien|event)/i.test(text)
            ? devicePrefix || 'NEA-Live'
            : text;
        allocations.push({
          id: '',
          eventId: '',
          rawRole: column.header,
          role: column.kind === 'signal-source' ? 'signal-source' : role,
          kind: column.kind,
          branch,
          sourceCoordinate: { ...coordinate, column: String(column.index + 1), columnName: column.header },
          deviceCandidates: isJob ? [] : [{
            name: signal?.reference ?? label,
            branch,
            confidence: valueRole || signal || text === label ? 'inferred' : 'unknown',
            site: /\bGW\s*64\b/i.test(text) || /HCM/i.test(`${column.header} ${text}`) ? 'HCM' : undefined,
            siteEvidence: /\bGW\s*64\b/i.test(text) || /HCM/i.test(`${column.header} ${text}`) ? 'explicit' : 'inherited',
          }],
          jobCandidates: isJob || role === 'origin' && /^(?:su-kien|event)/i.test(text)
            ? [{ name: text, confidence: 'inferred' }]
            : [],
          warnings: networkValue && column.kind === 'device' ? ['Network details omitted from topology'] : [],
        });
      }
    }
    const withoutSources = hasGateway ? allocations.filter((allocation) => allocation.kind !== 'signal-source') : allocations;
    const uniqueAllocations = [...new Map(withoutSources.map((allocation) => [
      `${allocation.role}|${allocation.branch}|${allocation.deviceCandidates[0]?.name ?? allocation.jobCandidates[0]?.name}|${allocation.channelNames?.join(',') ?? ''}|${allocation.outputReferences?.map((item) => item.reference).join(',') ?? ''}`,
      allocation,
    ])).values()];
    const identityBase = `${options.sourceId}|${checklistDate}|${block}|${site}|${title}|${startsAt}`;
    const allocationSignature = uniqueAllocations
      .flatMap((allocation) => allocation.deviceCandidates.map((device) => `${allocation.role}|${allocation.branch}|${device.deviceId ?? device.managementIp ?? device.name}`))
      .sort()
      .join('|');
    const identityKey = fingerprint(identityBase);
    const deduplicationKey = fingerprint(`${identityBase}|${allocationSignature}`);
    const occurrence = events.filter((event) => event.deduplicationKey === deduplicationKey).length + 1;
    const broadcastInstance = `${identityKey}:${occurrence}`;
    const legacyFingerprint = fingerprint(`${options.sourceId}|${name}|${block}|${rowIndex}|${title}|${startsAt}`);
    const sourceFingerprint = fingerprint(`${identityBase}|${name}|row:${rowIndex + 1}|${allocationSignature}`);
    const id = `event:${identityKey.slice(6)}:${occurrence}`;
    const linkedAllocations = uniqueAllocations.map((allocation, index) => ({
      ...allocation,
      id: `${id}:allocation:${index + 1}`,
      eventId: id,
    }));
    const sourceText = linkedAllocations.filter((item) => item.role === 'contribution').map((item) => item.deviceCandidates[0]?.name ?? '').join(' ');
    const classification = block === 'satellite' ? 'satellite' : contributionType(title, sourceText);
    events.push({
      id,
      identityKey,
      deduplicationKey,
      broadcastInstance,
      legacyIds: [`event:${legacyFingerprint.slice(6)}`],
      title,
      checklistDate,
      startsAt,
      endsAt,
      timeZone: 'Asia/Ho_Chi_Minh',
      site,
      contributionType: classification,
      format: formatFromText(title),
      eventType: `${formatFromText(title)} ${classification}`,
      sourceFingerprint,
      sourceCoordinates: [coordinate],
      lifecycle: lifecycle(startsAt, endsAt),
      sourceState: site === 'unknown' || linkedAllocations.length === 0 ? 'needs-review' : 'active',
      needsReview: [
        ...(site === 'unknown' ? ['Unresolved site'] : []),
        ...(linkedAllocations.some((item) => item.warnings.length) ? ['Some network details omitted'] : []),
      ],
      allocations: linkedAllocations,
    });
  }
}

export class WorkbookXlsxParser implements XlsxParser {
  parse(workbook: WorkbookRows, options: XlsxParseOptions): XlsxParseResult {
    if (!Number.isInteger(options.selectedMonth) || options.selectedMonth < 1 || options.selectedMonth > 12) throw new Error('selectedMonth must be between 1 and 12.');
    if (!Number.isInteger(options.selectedYear) || options.selectedYear < 2000 || options.selectedYear > 2100) throw new Error('selectedYear is outside the supported range.');
    const events: Event[] = [];
    const warnings: string[] = [];
    for (const sheet of workbook.sheets) {
      if (sheet.hidden) {
        warnings.push(`Skipped ${sheet.name}: worksheet is hidden.`);
        continue;
      }
      parseSheet(sheet.name, sheet.rows, sheet.hiddenRows ?? [], options, events, warnings);
    }
    const deduplicated = [...events.reduce((byEvent, event) => {
      const key = event.deduplicationKey;
      const existing = byEvent.get(key);
      if (!existing || event.allocations.length > existing.allocations.length) {
        byEvent.set(key, {
          ...event,
          sourceCoordinates: existing ? [...existing.sourceCoordinates, ...event.sourceCoordinates] : event.sourceCoordinates,
        });
      } else {
        existing.sourceCoordinates = [...existing.sourceCoordinates, ...event.sourceCoordinates];
      }
      return byEvent;
    }, new Map<string, Event>()).values()];
    return { events: deduplicated, warnings, rejectedSheets: workbook.sheets.filter((sheet) => !deduplicated.some((event) => event.sourceCoordinates.some((coordinate) => coordinate.worksheet === sheet.name))).map((sheet) => ({ name: sheet.name, reason: 'No recognizable event rows.' })) };
  }

  async parseBytes(bytes: ArrayBuffer | Uint8Array, options: XlsxParseOptions): Promise<XlsxParseResult> {
    const sheets = await readXlsxFile(bytes);
    const visibilityResult = await readXlsxVisibility(bytes);
    if (!visibilityResult.complete) {
      return {
        events: [],
        warnings: [`XLSX visibility metadata could not be read: ${visibilityResult.warning}`],
        rejectedSheets: sheets.map((sheet) => ({ name: sheet.sheet, reason: 'Visibility metadata unavailable.' })),
      };
    }
    const visibility = visibilityResult.sheets;
    return this.parse({
      sheets: sheets.map((sheet) => {
        const metadata = visibility.find((item) => item.name === sheet.sheet);
        return { name: sheet.sheet, rows: sheet.data, hidden: metadata?.hidden, hiddenRows: metadata?.hiddenRows };
      }),
    }, options);
  }
}
