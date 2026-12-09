import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { parseJsonDocument } from '@/lib/comparison/json-utils';
import { loadDeviceInventory } from '@/modules/device-inventory/server/inventory-loader';
import { validateImportCandidate } from '@/modules/titan-configuration/application/deployment-policy';
import { syntheticTitanJobs } from '@/modules/titan-configuration/application/synthetic-provider';
import {
  consumeDeploymentApproval,
  createDeploymentApproval,
  recordImportAttempt,
  recordDeploymentAudit,
} from '@/modules/titan-configuration/server/deployment-state';
import type { DeviceSite } from '@/modules/device-inventory/domain/models';
import { authorizeTitanConfiguration } from '@/modules/titan-configuration/server/internal-access';
import { importPreflightProvider } from '@/modules/titan-configuration/server/preflight-provider';
import { importDeploymentProvider } from '@/modules/titan-configuration/server/deployment-provider';
import { TitanPreflightDiagnosticError } from '@/modules/titan-configuration/domain/preflight-diagnostics';

type ImportBody = {
  operation?: 'validate' | 'approve' | 'deploy';
  deviceId?: string;
  configuration?: string;
  configurationSite?: DeviceSite;
  templateName?: string;
  approvalId?: string;
};

export async function POST(request: Request) {
  try {
    return await handlePost(request);
  } catch (error) {
    const code = error instanceof Error ? error.message : 'TITAN_IMPORT_INTERNAL_ERROR';
    return failure(code, 'Import request could not be completed. No retry or fallback was attempted.', 503);
  }
}

async function handlePost(request: Request) {
    const access = authorizeTitanConfiguration(request, 'admin');
    if (!access.ok) return access.response;
    let body: ImportBody;
    try {
      body = await request.json() as ImportBody;
    } catch {
      return failure('INVALID_REQUEST', 'The request body is not valid JSON.', 400);
    }
    const inventory = await loadDeviceInventory();
  if (!inventory.configured) {
    return failure('INVENTORY_UNAVAILABLE', inventory.message, 503);
  }
  if (!body.deviceId || !body.configuration || !body.configurationSite || !body.templateName) {
    return failure('INVALID_REQUEST', 'Target, generated configuration, site and template are required.', 400);
  }
  let configuration;
  try {
    configuration = parseJsonDocument(body.configuration);
  } catch {
    return failure('INVALID_CONFIGURATION', 'Generated configuration is not valid or exceeds comparison bounds.', 422);
  }
  const validation = validateImportCandidate(
    {
      deviceId: body.deviceId,
      configuration,
      configurationSite: body.configurationSite,
      templateName: body.templateName,
    },
    inventory.document.devices,
    new Set(syntheticTitanJobs(body.deviceId).map((job) => job.uid)),
    new Set<string>(),
  );
  if (!validation.valid) {
    auditRejected(body, 'VALIDATION_REJECTED');
    return NextResponse.json(
      { ok: false, code: 'VALIDATION_REJECTED', validation, mode: 'mock' },
      { status: 422 },
    );
  }
  let preflightMode: 'mock' | 'real-lab' = 'mock';
  try {
    const { provider, inventory: preflightInventory } = await importPreflightProvider();
    preflightMode = provider.mode === 'real-read-only' ? 'real-lab' : 'mock';
    const destination = preflightInventory.find((device) => device.id === body.deviceId);
    if (!destination) {
      return failure('TITAN_PREFLIGHT_DEVICE_MISMATCH', 'Destination device is unavailable.', 422);
    }
    const preflight = await provider.preflight(destination, validation.candidate);
    if (!preflight.valid) {
      auditRejected(body, preflight.code, validation.candidate.configurationHash);
      return NextResponse.json(
        { ok: false, code: preflight.code, message: preflight.message, vendorErrors: preflight.vendorErrors, mode: preflightMode },
        { status: 422 },
      );
    }
    if (preflight.candidateHash !== validation.candidate.configurationHash) {
      return failure('TITAN_PREFLIGHT_HASH_MISMATCH', 'Preflight result is not bound to this prepared payload.', 409);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'TITAN_PREFLIGHT_NETWORK_ERROR';
    auditRejected(body, message, validation.candidate.configurationHash);
    return NextResponse.json(
      {
        ok: false,
        code: message,
        message: 'Real preflight could not be completed. No fallback was attempted.',
        mode: preflightMode,
        diagnostic: error instanceof TitanPreflightDiagnosticError
          ? error.diagnostic
          : undefined,
      },
      { status: message.includes('AUTH') ? 401 : 503 },
    );
  }
  if (body.operation === 'validate' || !body.operation) {
    return NextResponse.json({
      ok: true,
      mode: 'mock',
      validation,
      approval: null,
    });
  }
  if (body.operation === 'approve') {
    return NextResponse.json({
      ok: true,
      mode: 'mock',
      validation,
      approval: createDeploymentApproval(validation.candidate),
    });
  }
  if (body.operation !== 'deploy' || !body.approvalId) {
    auditRejected(body, 'EXPLICIT_APPROVAL_REQUIRED', validation.candidate.configurationHash);
    return failure('EXPLICIT_APPROVAL_REQUIRED', 'Create and confirm a deployment approval before importing.', 409);
  }
  if (!consumeDeploymentApproval(body.approvalId, validation.candidate)) {
    auditRejected(body, 'APPROVAL_INVALID', validation.candidate.configurationHash);
    return failure('APPROVAL_INVALID', 'The authorization expired, was already used, or no longer matches this configuration.', 409);
  }
  if (!recordImportAttempt(
    validation.candidate.configurationHash,
    validation.candidate.deviceId,
  )) {
    auditRejected(body, 'DUPLICATE_SUBMISSION', validation.candidate.configurationHash);
    return failure('DUPLICATE_SUBMISSION', 'This exact simulated import was already submitted.', 409);
  }
  const deployment = await importDeploymentProvider();
  const result = await deployment.provider.importNewJob(validation.candidate);
  const resultCode = 'code' in result ? result.code : 'MOCK_DEPLOYMENT_COMPLETE';
  const event = recordDeploymentAudit({
    id: result.attemptId,
    actor: 'admin',
    action: 'import-new-job',
    mode: deployment.mode,
    deviceId: validation.candidate.deviceId,
    site: validation.candidate.deviceSite,
    configurationHash: validation.candidate.configurationHash,
    jobUid: validation.candidate.jobUid,
    outcome: result.outcome,
    code: result.outcome === 'verified' ? 'REAL_LAB_IMPORT_VERIFIED' : resultCode,
    timestamp: new Date().toISOString(),
  });
  return NextResponse.json({
    ok: true,
    outcome: result.outcome,
    attemptId: event.id,
    mode: deployment.mode,
    message: 'message' in result ? result.message : 'Simulated create-only import completed. No device was contacted.',
  });
}

function failure(code: string, message: string, status: number) {
  return NextResponse.json({ ok: false, code, message, mode: 'mock' }, { status });
}

function auditRejected(body: ImportBody, code: string, configurationHash = 'unavailable') {
  const deviceId = body.deviceId ?? 'unknown';
  recordDeploymentAudit({
    id: randomUUID(),
    actor: 'admin',
    action: 'import-new-job',
    mode: 'mock',
    deviceId,
    site: body.configurationSite ?? 'HN',
    configurationHash,
    jobUid: 'unavailable',
    outcome: 'rejected',
    code,
    timestamp: new Date().toISOString(),
  });
}
