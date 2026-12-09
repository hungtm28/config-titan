import type { SignalState } from '../domain/models';

export interface SignalStateProvider {
  readonly id: string;
  getStates(edgeIds: readonly string[]): Promise<SignalState[]>;
}
