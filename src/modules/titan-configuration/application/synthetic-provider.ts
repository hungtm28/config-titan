import type { DeviceInventoryEntry } from '@/modules/device-inventory/domain/models';
import type {
  TitanDeviceSummary,
  TitanJobConfiguration,
  TitanJobSummary,
} from '../domain/models';

export function sanitizeTitanDevices(devices: DeviceInventoryEntry[]): TitanDeviceSummary[] {
  return devices
    .filter((device) =>
      (device.site === 'HN' || device.site === 'HCM')
      && device.productFamily === 'TITAN Live',
    )
    .map((device) => ({
      uid: device.id,
      name: device.displayName,
      site: device.site,
    }))
    .sort((left, right) =>
      (left.site === right.site ? 0 : left.site === 'HN' ? -1 : 1)
      || left.name.localeCompare(right.name)
      || left.uid.localeCompare(right.uid),
    );
}

export function syntheticTitanJobs(deviceUid: string): TitanJobSummary[] {
  return [
    {
      uid: `${deviceUid}:job-primary`,
      name: 'Synthetic Primary H264',
      state: 'Running',
    },
    {
      uid: `${deviceUid}:job-backup`,
      name: 'Synthetic Backup H265',
      state: 'Stopped',
    },
  ];
}

export function syntheticTitanJobConfiguration(
  deviceUid: string,
  jobUid: string,
): TitanJobConfiguration | null {
  const job = syntheticTitanJobs(deviceUid).find((candidate) => candidate.uid === jobUid);
  if (!job) return null;
  const codec = job.name.includes('H265') ? 'H265' : 'H264';
  return {
    uid: job.uid,
    name: job.name,
    value: [{
      Name: job.name,
      UID: job.uid,
      Device: {
        Template: {
          Name: `Synthetic ${codec} Template`,
        },
      },
      Input: [{
        IPInputList: [{
          Url: 'udp://0.0.0.0:0',
        }],
      }],
      Outputs: [{
        Outputs: [{
          Interface: 'synthetic-interface',
          Url: 'udp://0.0.0.0:0',
        }],
      }],
    }],
  };
}
