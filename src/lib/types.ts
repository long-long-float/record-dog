export type TimeRecord = {
  id: number;
  startTime: number;
  endTime: number | null;
  description: string;
  isAuto: boolean;
};

export type ProcessConfig = {
  items: ProcessConfigItem[];
};

export type ProcessConfigItem = {
  executablePath: string;
  windowTitle: string;
};

export type ProcessConfigListItem = {
  id: number;
  executablePath: string;
  windowTitle: string;
};

export type AppSettings = {
  autoStartEnabled: boolean;
  autoTrackEnabled: boolean;
};
