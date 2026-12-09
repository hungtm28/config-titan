import { randomUUID } from 'node:crypto';
import type {
  DeploymentApproval,
  DeploymentAuditEvent,
  ImportCandidate,
} from '../domain/deployment';

const approvals = new Map<string, DeploymentApproval>();
const attempts = new Set<string>();
const auditEvents: DeploymentAuditEvent[] = [];
const approvalLifetimeMs = 5 * 60 * 1000;

export function createDeploymentApproval(
  candidate: ImportCandidate,
  now = Date.now(),
): DeploymentApproval {
  for (const [id, approval] of approvals) {
    if (approval.expiresAt <= now) approvals.delete(id);
  }
  const approval = {
    id: randomUUID(),
    deviceId: candidate.deviceId,
    configurationHash: candidate.configurationHash,
    jobUid: candidate.jobUid,
    expiresAt: now + approvalLifetimeMs,
  };
  approvals.set(approval.id, approval);
  return approval;
}

export function consumeDeploymentApproval(
  approvalId: string,
  candidate: ImportCandidate,
  now = Date.now(),
) {
  const approval = approvals.get(approvalId);
  approvals.delete(approvalId);
  return Boolean(
    approval
    && approval.expiresAt > now
    && approval.deviceId === candidate.deviceId
    && approval.configurationHash === candidate.configurationHash
    && approval.jobUid === candidate.jobUid,
  );
}

export function recordImportAttempt(configurationHash: string, deviceId: string) {
  const key = `${deviceId}:${configurationHash}`;
  if (attempts.has(key)) return false;
  attempts.add(key);
  if (attempts.size > 1000) attempts.delete(attempts.values().next().value as string);
  return true;
}

export function recordDeploymentAudit(event: DeploymentAuditEvent) {
  auditEvents.push(event);
  if (auditEvents.length > 1000) auditEvents.splice(0, auditEvents.length - 1000);
  return event;
}

export function deploymentAuditEvents() {
  return [...auditEvents];
}

