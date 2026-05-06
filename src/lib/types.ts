export type TimeRecord = {
  id: number;
  startTime: number;
  endTime: number | null;
  description: string;
  isAuto: boolean;
  processConfigId: number | null;
  categoryName: string | null;
  categoryColor: string | null;
  processExecutablePath: string | null;
  processWindowTitle: string | null;
};

export type ProcessConfig = {
  items: ProcessConfigItem[];
};

export type ProcessConfigItem = {
  id: number;
  executablePath: string;
  windowTitle: string;
  categoryId: number | null;
  categoryName: string | null;
};

export type ProcessConfigListItem = {
  id: number;
  executablePath: string;
  windowTitle: string;
  categoryId: number | null;
  categoryName: string | null;
};

export type AppSettings = {
  autoStartEnabled: boolean;
  autoTrackEnabled: boolean;
  activeStartHour: number;
  activeEndHour: number;
};

export type Category = {
  id: number;
  name: string;
  color: string;
};
