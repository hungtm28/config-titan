import { randomUUID } from 'node:crypto';
import type { ImportCandidate } from '../domain/deployment';

export type DeploymentProvider = {
  importNewJob(candidate: ImportCandidate): Promise<{
    outcome: 'simulated';
    attemptId: string;
  }>;
};

export class MockDeploymentProvider implements DeploymentProvider {
  async importNewJob(_candidate: ImportCandidate) {
    return { outcome: 'simulated' as const, attemptId: randomUUID() };
  }
}
