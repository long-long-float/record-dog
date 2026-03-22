export type TimeRecord = {
  id: number;
  startTime: number;
  endTime: number | null;
  description: string;
  isAuto: boolean;
};

export type ProcessConfig = {
  executablePathes: string[];
};

export type ProcessConfigListItem = {
  id: number;
  executablePath: string;
};

export type AppSettings = {
  autoStartEnabled: boolean;
  autoTrackEnabled: boolean;
};
