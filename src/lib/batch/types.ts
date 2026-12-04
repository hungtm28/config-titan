import type { ConfiguratorValues } from '../definitions';
import type { TemplateCatalogDocument } from '../template-catalog';

export type BatchRowStatus = 'pending' | 'processing' | 'success' | 'failed';

export type BatchIssueSeverity = 'error' | 'warning';

export type BatchFailurePhase = 'validation' | 'generation' | 'integrity';

export type BatchIssueCode =
  | 'FIELD_INVALID'
  | 'DUPLICATE_ROW_ID'
  | 'TEMPLATE_NOT_FOUND'
  | 'TEMPLATE_DISABLED'
  | 'TEMPLATE_INVALID'
  | 'TEMPLATE_NOT_CONFIGURATOR_COMPATIBLE'
  | 'SITE_INVALID'
  | 'IP_TYPE_INVALID'
  | 'IP_OUTPUT_NOT_ALLOWED'
  | 'LOGO_INVALID'
  | 'LOGO_POSITION_INVALID'
  | 'LOGO_POSITION_WITHOUT_LOGO'
  | 'IP_MAPPING_MISSING'
  | 'IP_OUTPUT_NOT_IN_VALUE_MAP'
  | 'FILENAME_UNSAFE'
  | 'FILENAME_DUPLICATE'
  | 'SAME_SITE_IP_OUTPUT'
  | 'OUTPUT_ENDPOINT_OVERLAP'
  | 'GENERATION_FAILED'
  | 'OUTPUT_INVALID'
  | 'JOB_COUNT_MISMATCH'
  | 'CODEC_MISSING';

export interface BatchIssue {
  severity: BatchIssueSeverity;
  code: BatchIssueCode;
  message: string;
  field?: keyof ConfiguratorValues;
  relatedRowIds?: string[];
}

/** One batch row is one complete Configurator request. `rowId` is optional and assigned by index when absent. */
export interface BatchRowInput extends ConfiguratorValues {
  rowId?: string;
}

export interface BatchOutputEndpoint {
  url: string;
  interface?: string;
}

export interface BatchRowResult {
  filename: string;
  content: string;
  byteLength: number;
  template: {
    filename: string;
    displayName: string;
    templateRevision: number;
    contentHash: string;
  };
  jobCount: number;
  jobNames: string[];
  codecs: string[];
  endpoints: BatchOutputEndpoint[];
}

export interface BatchRowFailure {
  phase: BatchFailurePhase;
  message: string;
}

export interface BatchRowState {
  rowId: string;
  index: number;
  input: ConfiguratorValues;
  status: BatchRowStatus;
  attempts: number;
  issues: BatchIssue[];
  result?: BatchRowResult;
  failure?: BatchRowFailure;
  durationMs?: number;
}

export interface BatchState {
  rows: BatchRowState[];
}

export type BatchActionResult =
  | { ok: true; state: BatchState }
  | { ok: false; message: string };

export interface BatchCounts {
  total: number;
  pending: number;
  processing: number;
  success: number;
  failed: number;
  errors: number;
  warnings: number;
}

export interface BatchEngineDeps {
  catalog: TemplateCatalogDocument;
  ipMappingRules: unknown;
  /** Must be the shared Configurator generation function so batch output equals single output. */
  generate: (values: ConfiguratorValues) => Promise<string>;
}

export interface BatchRunOptions {
  concurrency?: number;
  maxRows?: number;
  /** Stops starting new rows once accumulated output exceeds this size; unstarted rows stay Pending. */
  maxOutputBytes?: number;
  onRowUpdate?: (row: BatchRowState) => void;
}
