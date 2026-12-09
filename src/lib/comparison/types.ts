export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export type DifferenceType =
  | 'Matched'
  | 'Modified'
  | 'Added'
  | 'Removed'
  | 'Type Changed';

export type ComparisonMode = 'file-template' | 'file-file' | 'template-template' | 'titan-job-template';
export type ComparisonStrategy = 'titan-job-aware' | 'full-json' | 'legacy-first-job';
export type JobMatchMethod =
  | 'Job Name'
  | 'Template Name'
  | 'Verified Codec + Structure'
  | 'Track/Muxer Structure'
  | 'Manual'
  | 'Ambiguous'
  | 'Unmatched';
export type JobComparisonStatus = 'paired' | 'ambiguous' | 'unmatched-source' | 'unmatched-reference';

export type ManualJobMapping = {
  sourceIndex: number;
  referenceIndex: number;
};

export type ComparisonRow = {
  id: string;
  path: string;
  logicalPath?: string;
  sourcePath: string;
  referencePath: string;
  parameterName: string;
  sourcePresent: boolean;
  sourceValue: JsonValue | undefined;
  referencePresent: boolean;
  referenceValue: JsonValue | undefined;
  differenceType: DifferenceType;
  valueType: string;
  jobId?: string;
  jobIdentifier?: string;
  sourceJob?: string;
  referenceJob?: string;
  codec?: string;
  ignoredByRule?: string[];
};

export type ComparisonSummary = Record<DifferenceType, number> & {
  totalCompared: number;
};

export type ComparisonResult = {
  rows: ComparisonRow[];
  ignoredRows?: ComparisonRow[];
  summary: ComparisonSummary;
  ignoredValueCount: number;
  jobOverview?: JobComparisonOverview;
};

export type JobComparisonEntry = {
  id: string;
  status: JobComparisonStatus;
  sourceIndex?: number;
  referenceIndex?: number;
  sourceName?: string;
  referenceName?: string;
  sourceCodec?: string;
  referenceCodec?: string;
  sourceProfileCount?: number;
  referenceProfileCount?: number;
  matchReason?: string;
  codec: string;
  matchMethod: JobMatchMethod;
  summary: ComparisonSummary;
};

export type JobComparisonOverview = {
  totalSourceJobs: number;
  totalReferenceJobs: number;
  pairedJobs: number;
  unmatchedSourceJobs: number;
  unmatchedReferenceJobs: number;
  ambiguousJobs: number;
  comparisonCoverage: number;
  entries: JobComparisonEntry[];
};

export type ComparisonReportMetadata = {
  mode: ComparisonMode;
  strategy?: ComparisonStrategy;
  sourceLabel: string;
  referenceLabel: string;
  ignoredPaths: string[];
  search?: string;
  differenceFilter?: DifferenceType | 'all';
  differencesOnly?: boolean;
  jobOverview?: JobComparisonOverview;
};
