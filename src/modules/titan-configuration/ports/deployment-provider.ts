import type { ImportCandidate } from '../domain/deployment';

export type RealImportResult =
  | {
      outcome: 'verified';
      attemptId: string;
      jobUid: string;
      state: string;
      message: string;
    }
  | {
      outcome: 'rejected';
      attemptId: string;
      code: string;
      message: string;
    }
  | {
      outcome: 'uncertain';
      attemptId: string;
      code: string;
      message: string;
    };

export interface TitanImportDeploymentProvider {
  importNewJob(candidate: ImportCandidate): Promise<RealImportResult>;
}

