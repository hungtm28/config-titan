import type {
  AudioTrackSnapshot,
  MuxerProfileSnapshot,
  ProfileField,
  StandardProfileJob,
  VideoTrackSnapshot,
} from '../standard-profiles/types';

export type AuditMode = 'inspect' | 'current-template' | 'saved-standard';
export type AuditCategory = 'video' | 'audio' | 'output' | 'other';
export type AuditStatus =
  | 'PASS'
  | 'MISMATCH'
  | 'MISSING'
  | 'EXTRA'
  | 'UNKNOWN'
  | 'NOT APPLICABLE'
  | 'UNMATCHED'
  | 'AMBIGUOUS'
  | 'INSPECTED';

export type AuditEntityType =
  | 'job'
  | 'video-track'
  | 'audio-track'
  | 'video-variant'
  | 'audio-variant'
  | 'format-configuration'
  | 'muxer-profile';

export type ManualAuditMapping = {
  entityType: AuditEntityType;
  sourceJobIndex: number;
  referenceJobIndex: number;
  sourceEntityId: string;
  referenceEntityId: string;
  sourceParentId?: string;
  referenceParentId?: string;
};

export type AuditRow = {
  id: string;
  category: AuditCategory;
  jobName: string;
  referenceJobName?: string;
  jobIndex?: number;
  track: string;
  variant: string;
  profile: string;
  parameter: string;
  expected: ProfileField;
  actual: ProfileField;
  status: AuditStatus;
  entityType: AuditEntityType | 'track-mapping';
  detail?: string;
};

export type AuditCoverage = {
  matched: number;
  actual: number;
  expected: number;
  percentage: number;
};

export type AuditSummary = Record<AuditStatus, number>;

export type AuditReport = {
  mode: AuditMode;
  reference: {
    label: string;
    filename?: string;
    contentHash?: string;
    templateRevision?: number;
    driftStatus?: string;
  } | null;
  rows: AuditRow[];
  summary: AuditSummary;
  coverage: {
    jobs: AuditCoverage;
    profiles: AuditCoverage;
    parameters: AuditCoverage;
  };
};

export type AuditCategories = Record<AuditCategory, boolean>;

export type AuditInputs = {
  mode: AuditMode;
  actualJobs: StandardProfileJob[];
  referenceJobs?: StandardProfileJob[];
  reference: AuditReport['reference'];
  categories: AuditCategories;
  manualMappings?: ManualAuditMapping[];
};

export type AuditComponent =
  | VideoTrackSnapshot
  | AudioTrackSnapshot
  | MuxerProfileSnapshot;
