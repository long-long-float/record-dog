import { defaultWindowIcon } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { Menu } from "@tauri-apps/api/menu";
import { TrayIcon } from "@tauri-apps/api/tray";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { exit } from "@tauri-apps/plugin-process";
import { useEffect, useMemo, useRef, useState } from "react";
import { Outlet, useOutletContext } from "react-router";
import {
  getActiveRecord,
  getProcessConfig,
  startRecord,
  stopActiveRecord,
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

type ContextType = {
  activeRecord: TimeRecord | null;
  elapsed: number;
  autoTrackEnabled: boolean;
  runningProcesses: ProcessConfigItem[];
  displayCount: number;
  countToShow: string;
  loading: boolean;
  error: string | null;
  handleManualStart: (description: string) => Promise<void>;
  handleManualStop: () => Promise<void>;
};

export default function Recorder() {
  const [activeRecord, setActiveRecord] = useState<TimeRecord | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [autoTrackEnabled, setAutoTrackEnabled] = useState(false);
  const [runningProcesses, setRunningProcesses] = useState<ProcessConfigItem[]>(
    [],
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const appWindow = useMemo(() => getCurrentWindow(), []);
  const [baseWindowTitle] = useState("Record Dog");
  const isClosingRef = useRef(false);

  const [displayCount, setDisplayCount] = useState(0);

  // タスクトレイの初期化やウィンドウのcloseイベントの処理を行う
  useEffect(() => {
    let unlisten: (() => void) | undefined;

    const init = async () => {
      const appWindow = getCurrentWindow();

      const tray = await TrayIcon.new({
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
                void exit(0);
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

      unlisten = await appWindow.onCloseRequested(async (event) => {
        event.preventDefault();

        // TODO: レコードを保存する処理を書く

        console.log("Close requested, hiding window instead.");
        await appWindow.hide();
      });
    };

    void init();

    return () => {
      unlisten?.();
    };
  }, []);

  // 各種状態の初期化をする
  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);

        const [active, settings] = await Promise.all([
          getActiveRecord(),
          loadSettings(),
        ]);

        if (!mounted) {
          return;
        }

        setActiveRecord(active);
        setElapsed(getElapsed(active));
        setAutoTrackEnabled(settings.autoTrackEnabled);
      } catch (e) {
        if (!mounted) {
          return;
        }

        const message =
          e instanceof Error ? e.message : "初期化に失敗しました。";
        setError(message);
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

  // elapsedを1秒ごとに更新をする
  useEffect(() => {
    if (!activeRecord) {
      setElapsed(0);
      return;
    }

    setElapsed(getElapsed(activeRecord));
    const interval = window.setInterval(() => {
      setElapsed(getElapsed(activeRecord));
    }, 1000);

    return () => {
      window.clearInterval(interval);
    };
  }, [activeRecord]);

  // 定期的にプロセスをチェックして、打刻の自動開始/停止を行う
  useEffect(() => {
    if (!autoTrackEnabled) {
      return;
    }

    const interval = window.setInterval(() => {
      void (async () => {
        try {
          const config = await getProcessConfig();

          const currentActiveRecord = await getActiveRecord();
          const hasActiveRecord = !!currentActiveRecord;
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

          if (newRunningProcesses.length > 0 && !hasActiveRecord) {
            const autoDescription = newRunningProcesses
              .map(
                (process) =>
                  process.executablePath.split(/[/\\]/).pop() ||
                  process.executablePath,
              )
              .join(", ");
            await startRecord(autoDescription, true);

            const refreshed = await getActiveRecord();
            setActiveRecord(refreshed);
            setElapsed(getElapsed(refreshed));
          } else if (
            newRunningProcesses.length === 0 &&
            currentActiveRecord?.isAuto
          ) {
            await stopActiveRecord();
            setActiveRecord(null);
            setElapsed(0);
          }

          setRunningProcesses(newRunningProcesses);
        } catch (e) {
          console.error(e);
        }
      })();
    }, 3000);

    return () => {
      window.clearInterval(interval);
    };
  }, [autoTrackEnabled]);

  const [countLabel, countToShow] = useMemo(() => {
    return formatDuration(elapsed, displayCount % 2 === 0);
  }, [elapsed, displayCount]);

  useEffect(() => {
    const nextTitle = activeRecord
      ? `${countLabel} - ${baseWindowTitle}`
      : baseWindowTitle;

    void appWindow.setTitle(nextTitle);
  }, [activeRecord, appWindow, baseWindowTitle, countLabel]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setDisplayCount((prev) => (prev + 1) % 1000);
    }, 500);

    return () => {
      window.clearInterval(interval);
    };
  }, []);

  // useEffect(() => {
  //   let cancelled = false;
  //   let unlisten: (() => void) | undefined;

  // const listenCloseRequest = async () => {
  //   unlisten = await appWindow.onCloseRequested(async (event) => {
  //     if (isClosingRef.current || !activeRecord) {
  //       return;
  //     }

  //     event.preventDefault();

  //     try {
  //       setError(null);
  //       await stopActiveRecord();

  //       if (cancelled) {
  //         return;
  //       }

  //       setActiveRecord(null);
  //       setElapsed(0);
  //       isClosingRef.current = true;
  //       await appWindow.close();
  //     } catch (_) {
  //       if (cancelled) {
  //         return;
  //       }

  //       // TODO: Log error
  //     }
  //   });
  // };

  // void listenCloseRequest();

  //   return () => {
  //     cancelled = true;
  //     unlisten?.();
  //   };
  // }, [activeRecord, appWindow]);

  const handleManualStart = async (description: string) => {
    try {
      setError(null);
      await startRecord(description, false);
      const current = await getActiveRecord();
      setActiveRecord(current);
      setElapsed(getElapsed(current));
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "作業開始の記録に失敗しました。";
      setError(message);
    }
  };

  const handleManualStop = async () => {
    try {
      setError(null);
      await stopActiveRecord();
      setActiveRecord(null);
      setElapsed(0);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "作業終了の記録に失敗しました。";
      setError(message);
    }
  };

  return (
    <Outlet
      context={
        {
          activeRecord,
          elapsed,
          autoTrackEnabled,
          runningProcesses,
          displayCount,
          countToShow,
          loading,
          error,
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
