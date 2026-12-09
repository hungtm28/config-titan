'use server';

import { headers } from 'next/headers';
import { readSession } from '@/modules/live-event-topology/server/internal-session';
import { canAccess } from '@/modules/live-event-topology/domain/internal-role';
import { configurationReadProvider } from './read-provider';
import { sanitizedTitanReadError } from '../domain/read-contract';
import type { TitanDeviceSummary, TitanJobConfiguration, TitanJobSummary } from '../domain/models';
import { titanReadMode } from '../domain/read-contract';

function assertStageALocalOnly() {
  if (process.env.VERCEL) {
    throw new Error('TITAN configuration access is unavailable in public deployments.');
  }
}

async function assertViewerSession() {
  assertStageALocalOnly();
  const incoming = await headers();
  const request = new Request('http://headend.internal/titan-configuration', {
    headers: incoming,
  });
  if (!canAccess(readSession(request), 'viewer')) {
    throw new Error('An internal Viewer, Operator or Admin session is required.');
  }
}

async function context() {
  try {
    return await configurationReadProvider();
  } catch (error) {
    throw new Error(sanitizedTitanReadError(error));
  }
}

export async function listTitanConfigurationDevices(): Promise<TitanDeviceSummary[]> {
  await assertViewerSession();
  const { provider, inventory } = await context();
  return provider.listDevices(inventory);
}

export async function getTitanConfigurationReadMode() {
  await assertViewerSession();
  return titanReadMode();
}

export async function listTitanConfigurationJobs(deviceUid: string): Promise<TitanJobSummary[]> {
  await assertViewerSession();
  const { provider, inventory } = await context();
  const device = inventory.find((candidate) => candidate.id === deviceUid);
  if (!device) throw new Error('The selected TITAN device is no longer available.');
  if (!provider.listDevices(inventory).some((candidate) => candidate.uid === deviceUid)) {
    throw new Error('TITAN_READ_DEVICE_NOT_ALLOWED');
  }
  try {
    return await provider.listJobs(device);
  } catch (error) {
    throw new Error(sanitizedTitanReadError(error));
  }
}

export async function getTitanConfigurationJob(
  deviceUid: string,
  jobUid: string,
): Promise<TitanJobConfiguration> {
  await assertViewerSession();
  const { provider, inventory } = await context();
  const device = inventory.find((candidate) => candidate.id === deviceUid);
  if (!device) throw new Error('The selected TITAN device is no longer available.');
  if (!provider.listDevices(inventory).some((candidate) => candidate.uid === deviceUid)) {
    throw new Error('TITAN_READ_DEVICE_NOT_ALLOWED');
  }
  try {
    return await provider.getJob(device, jobUid);
  } catch (error) {
    throw new Error(sanitizedTitanReadError(error));
  }
}
