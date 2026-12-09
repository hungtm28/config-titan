export type TitanSite = 'HN' | 'HCM';

export type TitanDeviceSummary = {
  uid: string;
  name: string;
  site: TitanSite;
};

export type TitanJobState = 'Running' | 'Stopped';

export type TitanJobSummary = {
  uid: string;
  name: string;
  state: TitanJobState;
};

export type TitanJobConfiguration = {
  uid: string;
  name: string;
  value: unknown;
};
