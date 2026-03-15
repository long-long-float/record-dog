export type TimeRecord = {
  id: number;
  startTime: number;
  endTime: number | null;
  description: string;
};

export type ProcessConfig = {
  searchText: string;
};

export type ProcessConfigListItem = {
  id: number;
  searchText: string;
};

export type AppSettings = {
  autoStartEnabled: boolean;
  autoTrackEnabled: boolean;
};
