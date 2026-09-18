import { defaultWindowIcon } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { Menu } from "@tauri-apps/api/menu";
import { TrayIcon } from "@tauri-apps/api/tray";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { error } from "@tauri-apps/plugin-log";
import { exit } from "@tauri-apps/plugin-process";
import { useEffect, useMemo, useRef, useState } from "react";
import { Outlet, useOutletContext } from "react-router";
import {
  getActiveRecords,
  getProcessConfig,
  startRecord,
  stopActiveRecord,
  stopAllActiveRecords,
} from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import type { ProcessConfigItem, TimeRecord } from "@/lib/types";

type AutoPunchDecision = {
  action: "start" | "stop" | "none";
  process_name: string | null;
};

function formatDuration(seconds: number, showDots: boolean): [string, string] {
  const hh = Math.floor(seconds / 3600)
    .toString()
    .padStart(2, "0");
  const mm = Math.floor((seconds % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const ss = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");

  const dot = showDots ? ":" : " ";
  return [`${hh}:${mm}:${ss}`, `${hh}${dot}${mm}${dot}${ss}`];
}

function getElapsed(activeRecord: TimeRecord | null): number {
  if (!activeRecord) {
    return 0;
  }

  const now = Math.floor(Date.now() / 1000);
  return Math.max(0, now - activeRecord.startTime);
}

function getPrimaryActiveRecord(
  activeRecords: TimeRecord[],
): TimeRecord | null {
  return activeRecords[0] ?? null;
}

function getAutoRecordDescription(process: ProcessConfigItem): string {
  const windowTitle = (process.windowTitle ?? "").trim();
  return windowTitle
    ? `${process.executablePath} (${windowTitle})`
    : process.executablePath;
}

type ContextType = {
  activeRecords: TimeRecord[];
  runningProcesses: ProcessConfigItem[];
  displayCount: number;
  countToShow: string;
  loading: boolean;
  error: string | null;
  handleManualStart: (description: string) => Promise<void>;
  handleManualStop: (recordId: number) => Promise<void>;
};

export default function Recorder() {
  const [activeRecords, setActiveRecords] = useState<TimeRecord[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [autoTrackEnabled, setAutoTrackEnabled] = useState(false);
  const [runningProcesses, setRunningProcesses] = useState<ProcessConfigItem[]>(
    [],
  );

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const appWindow = useMemo(() => getCurrentWindow(), []);
  const [baseWindowTitle] = useState("Record Dog");
  const primaryActiveRecord = useMemo(
    () => getPrimaryActiveRecord(activeRecords),
    [activeRecords],
  );
  const trayRef = useRef<TrayIcon | null>(null);

  const [displayCount, setDisplayCount] = useState(0);

  // Initialize the tray icon and handle window close events.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    const init = async () => {
      const appWindow = getCurrentWindow();

      if (trayRef.current) {
        return;
      }

      trayRef.current = await TrayIcon.new({
        icon: (await defaultWindowIcon()) || undefined,
        menu: await Menu.new({
          items: [
            {
              id: "show",
              text: "Show",
              action: () => {
                appWindow.show().then(() => {
                  appWindow.setFocus();
                });
              },
            },
            {
              id: "quit",
              text: "Quit",
              action: () => {
                (async () => {
                  try {
                    setErrorMessage(null);
                    await stopAllActiveRecords();

                    if (cancelled) {
                      return;
                    }

                    setActiveRecords([]);
                    setElapsed(0);
                  } catch (e) {
                    if (cancelled) {
                      return;
                    }

                    // TODO: Log error
                    const message =
                      e instanceof Error ? e.message : "Failed to exit app";
                    await error(message);
                  } finally {
                    if (!cancelled) {
                      await exit(0);
                    }
                  }
                })();
              },
            },
          ],
        }),
        action: (event) => {
          if (event.type === "Click" && event.button === "Left") {
            appWindow.show().then(() => {
              appWindow.setFocus();
            });
          }
        },
      });

      if (cancelled) {
        trayRef.current.close();
        trayRef.current = null;
        return;
      }

      unlisten = await appWindow.onCloseRequested(async (event) => {
        event.preventDefault();

        await appWindow.hide();
      });
    };

    void init();

    return () => {
      cancelled = true;

      unlisten?.();

      trayRef.current?.close();
      trayRef.current = null;
    };
  }, []);

  // Initialize recorder state.
  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        setLoading(true);
        setErrorMessage(null);

        const [active, settings] = await Promise.all([
          getActiveRecords(),
          loadSettings(),
        ]);

        if (!mounted) {
          return;
        }

        setActiveRecords(active);
        setElapsed(getElapsed(getPrimaryActiveRecord(active)));
        setAutoTrackEnabled(settings.autoTrackEnabled);
      } catch (e) {
        if (!mounted) {
          return;
        }

        const message =
          e instanceof Error ? e.message : "Failed to initialize.";
        setErrorMessage(message);
        await error(message);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      mounted = false;
    };
  }, []);

  // Periodically reload active records so changes made outside the app (e.g. via MCP) are reflected.
  useEffect(() => {
    const interval = window.setInterval(() => {
      void (async () => {
        try {
          const current = await getActiveRecords();
          setActiveRecords((prev) =>
            JSON.stringify(prev) === JSON.stringify(current) ? prev : current,
          );
        } catch (e) {
          const message =
            e instanceof Error ? e.message : "Failed to load active records.";
          await error(message);
        }
      })();
    }, 3000);

    return () => {
      window.clearInterval(interval);
    };
  }, []);

  // Update elapsed time every second.
  useEffect(() => {
    if (!primaryActiveRecord) {
      setElapsed(0);
      return;
    }

    const initialElapsed = getElapsed(primaryActiveRecord);
    setElapsed(initialElapsed);
    const interval = window.setInterval(() => {
      setElapsed(getElapsed(primaryActiveRecord));
    }, 1000);

    return () => {
      window.clearInterval(interval);
    };
  }, [primaryActiveRecord]);

  // Periodically check processes and auto-start/stop records.
  useEffect(() => {
    if (!autoTrackEnabled) {
      return;
    }

    const interval = window.setInterval(() => {
      void (async () => {
        try {
          const config = await getProcessConfig();
          const currentActiveRecords = await getActiveRecords();
          const activeAutoRecords = currentActiveRecords.filter(
            (record) => record.isAuto,
          );
          const activeAutoDescriptions = new Set(
            activeAutoRecords.map((record) => record.description),
          );
          const newRunningProcesses: ProcessConfigItem[] = [];
          for (const processConfig of config.items) {
            if (!processConfig.executablePath) {
              continue;
            }

            const decision = await invoke<AutoPunchDecision>(
              "detect_auto_punch_action",
              {
                exePath: processConfig.executablePath,
                windowTitle: processConfig.windowTitle,
              },
            );

            if (decision.action === "start") {
              newRunningProcesses.push(processConfig);
            }
          }

          const nextAutoDescriptions = new Set(
            newRunningProcesses.map(getAutoRecordDescription),
          );

          for (const processConfig of newRunningProcesses) {
            const autoDescription = getAutoRecordDescription(processConfig);
            if (activeAutoDescriptions.has(autoDescription)) {
              continue;
            }

            await startRecord(autoDescription, true, processConfig.id);
          }

          for (const activeAutoRecord of activeAutoRecords) {
            if (nextAutoDescriptions.has(activeAutoRecord.description)) {
              continue;
            }

            await stopActiveRecord(activeAutoRecord.id);
          }

          const refreshed = await getActiveRecords();
          setActiveRecords(refreshed);
          setElapsed(getElapsed(getPrimaryActiveRecord(refreshed)));
          setRunningProcesses(newRunningProcesses);
        } catch (e) {
          await error(String(e));
        }
      })();
    }, 3000);

    return () => {
      window.clearInterval(interval);
    };
  }, [autoTrackEnabled]);

  // Reflect recording state in the tray icon.
  useEffect(() => {
    (async () => {
      if (activeRecords.length > 0) {
        trayRef.current?.setIcon("icons/icon-recording.png");
      } else {
        const defaultIcon = await defaultWindowIcon();
        if (defaultIcon) {
          trayRef.current?.setIcon(defaultIcon);
        }
      }
    })();
  }, [activeRecords]);

  const [countLabel, countToShow] = useMemo(() => {
    return formatDuration(elapsed, displayCount % 2 === 0);
  }, [elapsed, displayCount]);

  useEffect(() => {
    const nextTitle = primaryActiveRecord
      ? `${countLabel} - ${baseWindowTitle}`
      : baseWindowTitle;

    void appWindow.setTitle(nextTitle);
  }, [primaryActiveRecord, appWindow, baseWindowTitle, countLabel]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setDisplayCount((prev) => (prev + 1) % 1000);
    }, 500);

    return () => {
      window.clearInterval(interval);
    };
  }, []);

  const handleManualStart = async (description: string) => {
    try {
      setErrorMessage(null);
      await startRecord(description, false, null);
      const current = await getActiveRecords();
      setActiveRecords(current);
      setElapsed(getElapsed(getPrimaryActiveRecord(current)));
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Failed to start recording.";
      setErrorMessage(message);
      await error(message);
    }
  };

  const handleManualStop = async (recordId: number) => {
    try {
      setErrorMessage(null);
      await stopActiveRecord(recordId);
      const current = await getActiveRecords();
      setActiveRecords(current);
      setElapsed(getElapsed(getPrimaryActiveRecord(current)));
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Failed to stop recording.";
      setErrorMessage(message);
      await error(message);
    }
  };

  return (
    <Outlet
      context={
        {
          activeRecords,
          runningProcesses,
          displayCount,
          countToShow,
          loading,
          error: errorMessage,
          handleManualStart,
          handleManualStop,
        } satisfies ContextType
      }
    />
  );
}

export function useRecorder() {
  return useOutletContext<ContextType>();
}
