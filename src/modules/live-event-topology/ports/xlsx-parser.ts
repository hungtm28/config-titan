import type { Event } from '../domain/models';

export interface WorkbookSheetRow {
  name: string;
  rows: unknown[][];
  hidden?: boolean;
  hiddenRows?: number[];
}

export interface WorkbookRows {
  sheets: WorkbookSheetRow[];
}

export interface XlsxParseOptions {
  selectedMonth: number;
  selectedYear: number;
  sourceId: string;
}

export interface XlsxParseResult {
  events: Event[];
  warnings: string[];
  rejectedSheets: Array<{ name: string; reason: string }>;
}

export interface XlsxParser {
  parse(workbook: WorkbookRows, options: XlsxParseOptions): XlsxParseResult;
  parseBytes(bytes: ArrayBuffer | Uint8Array, options: XlsxParseOptions): Promise<XlsxParseResult>;
}
