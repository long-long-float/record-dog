import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getActiveRecord,
  getProcessConfig,
  startRecord,
  stopActiveRecord,
} from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import type { ProcessConfigItem, TimeRecord } from "@/lib/types";
import { Table, TableBody, TableCell, TableRow } from "./components/ui/table";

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

export default function App() {
  const [description, setDescription] = useState("");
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

  const runningProcessNameForLcd = useMemo(() => {
    const runningProcessName =
      runningProcesses[0]?.executablePath
        .split(/[/\\]/)
        ?.pop()
        ?.replace(/ /g, "!") || "-";

    if (runningProcessName.length <= 5) {
      return runningProcessName.padStart(5, "!");
    } else {
      const start = displayCount % (runningProcessName.length + 1); // including a separator;
      return `${runningProcessName}!${runningProcessName}`.slice(
        start,
        start + 5,
      );
    }
  }, [displayCount, runningProcesses]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setDisplayCount((prev) => (prev + 1) % 1000);
    }, 500);

    return () => {
      window.clearInterval(interval);
    };
  }, []);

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

  useEffect(() => {
    if (!autoTrackEnabled) {
      return;
    }

    // 定期的にプロセスをチェックして、打刻の自動開始/停止を行う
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

  const handleManualStart = async () => {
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
    <section className="space-y-6">
      {loading && (
        <p className="text-sm text-muted-foreground">読み込み中...</p>
      )}

      {!loading && (
        <>
          {error && <p className="text-sm text-destructive">{error}</p>}

          {!activeRecord ? (
            <Button
              className="w-full"
              variant="destructive"
              onClick={() => void handleManualStart()}
            >
              記録開始
            </Button>
          ) : activeRecord.isAuto ? (
            <Button className="w-full" variant="destructive" disabled={true}>
              記録終了するには、実行中のプロセスを終了してください
            </Button>
          ) : (
            <Button
              className="w-full"
              variant="destructive"
              onClick={() => void handleManualStop()}
            >
              記録終了
            </Button>
          )}

          <div className="flex bg-background-counter rounded-lg border border-black p-2">
            <div className="flex-5">
              <div>
                <LcdText text="Ready" enabled={!activeRecord} />
                <LcdText
                  text="Recording..."
                  enabled={!!activeRecord && !activeRecord.isAuto}
                />
                <LcdText
                  text="AutoRecording..."
                  enabled={!!activeRecord && activeRecord.isAuto}
                />
              </div>
            </div>
            <div className="grow-5 flex items-center justify-center flex-col">
              <div className="relative inline-block">
                <p className="text-6xl font-semibold font-dseg text-off-counter translate-x-[2px] translate-y-[2px]">
                  88:88:88
                </p>
                <p className="absolute inset-0 text-6xl font-semibold font-dseg">
                  {countToShow}
                </p>
              </div>
            </div>
            <div className="flex-5">
              <LcdText text="Running Process" enabled={true} />
              <div className="relative inline-block">
                <p className="text-3xl font-semibold font-dseg text-off-counter translate-x-[2px] translate-y-[2px]">
                  88888
                </p>
                <p className="absolute inset-0 text-3xl font-semibold font-dseg">
                  {runningProcessNameForLcd}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="task-description" className="text-sm font-medium">
              タスク説明
            </label>
            <Input
              id="task-description"
              value={description}
              onChange={(event) => {
                setDescription(event.currentTarget.value);
              }}
              placeholder="例: 仕様書の作成"
            />
          </div>

          {runningProcesses.length > 0 && (
            <div className="space-y-1">
              <p className="text-sm font-medium">実行中のプロセス</p>
              <Table>
                <TableBody>
                  {runningProcesses.map((proc) => (
                    <TableRow key={proc.executablePath}>
                      <TableCell>{proc.executablePath}</TableCell>
                      <TableCell>{proc.windowTitle}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function LcdText({ text, enabled }: { text: string; enabled: boolean }) {
  return (
    <div>
      <div className="relative inline-block">
        <p className="text-sm text-off-counter translate-x-[2px] translate-y-[2px]">
          {text}
        </p>
        {enabled && <p className="absolute inset-0 text-sm">{text}</p>}
      </div>
    </div>
  );
}
