import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  getActiveRecord,
  getProcessConfig,
  saveProcessConfig,
  startRecord,
  stopActiveRecord,
} from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import type { TimeRecord } from "@/lib/types";

type AutoPunchDecision = {
  action: "start" | "stop" | "none";
  process_name: string | null;
};

type ProcessSearchResult = {
  query: string;
  processes: {
    process_name: string;
    executable_path: string;
  }[];
};

function formatDuration(seconds: number): string {
  const hh = Math.floor(seconds / 3600)
    .toString()
    .padStart(2, "0");
  const mm = Math.floor((seconds % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const ss = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");

  return `${hh}:${mm}:${ss}`;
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
  const [processSearchText, setProcessSearchText] = useState("");
  const [activeRecord, setActiveRecord] = useState<TimeRecord | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [autoTrackEnabled, setAutoTrackEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processSearchLoading, setProcessSearchLoading] = useState(false);
  const [processSearchError, setProcessSearchError] = useState<string | null>(
    null,
  );
  const [processSearchResult, setProcessSearchResult] =
    useState<ProcessSearchResult | null>(null);

  const descriptionRef = useRef(description);

  useEffect(() => {
    descriptionRef.current = description;
  }, [description]);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);

        const [active, config, settings] = await Promise.all([
          getActiveRecord(),
          getProcessConfig(),
          loadSettings(),
        ]);

        if (!mounted) {
          return;
        }

        setActiveRecord(active);
        setElapsed(getElapsed(active));
        setProcessSearchText(config.executablePath);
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

    const interval = window.setInterval(() => {
      void (async () => {
        try {
          const config = await getProcessConfig();
          const query = config.executablePath.trim();

          if (!query) {
            return;
          }

          const decision = await invoke<AutoPunchDecision>(
            "detect_auto_punch_action",
            {
              query,
              hasActiveRecord: !!(await getActiveRecord()),
            },
          );

          if (decision.action === "start") {
            const autoDescription =
              descriptionRef.current.trim() || decision.process_name || "";
            await startRecord(autoDescription);
            const refreshed = await getActiveRecord();
            setActiveRecord(refreshed);
            setElapsed(getElapsed(refreshed));
            return;
          }

          if (decision.action === "stop") {
            await stopActiveRecord();
            setActiveRecord(null);
            setElapsed(0);
          }
        } catch {
          // Do not interrupt polling due to a single polling error.
        }
      })();
    }, 3000);

    return () => {
      window.clearInterval(interval);
    };
  }, [autoTrackEnabled]);

  const countLabel = useMemo(() => formatDuration(elapsed), [elapsed]);

  const handleManualStart = async () => {
    try {
      setError(null);
      await startRecord(description);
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

  const handleSearchProcesses = async () => {
    const query = processSearchText.trim();

    if (!query) {
      setProcessSearchError("プロセス検索文字列を入力してください。");
      setProcessSearchResult(null);
      return;
    }

    try {
      setError(null);
      setProcessSearchError(null);
      setProcessSearchLoading(true);

      const result = await invoke<ProcessSearchResult>("search_processes", {
        query,
      });

      setProcessSearchResult(result);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "プロセス検索に失敗しました。";
      setProcessSearchError(message);
      setProcessSearchResult(null);
    } finally {
      setProcessSearchLoading(false);
    }
  };

  const handleAddProcessToDescription = async (executablePath: string) => {
    await saveProcessConfig({
      executablePath: executablePath.trim(),
    });
    setProcessSearchText("");
    setProcessSearchResult(null);
  };

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">打刻</h1>
        <p className="text-sm text-muted-foreground">
          手動打刻とプロセス監視による自動打刻を行います。
        </p>
      </header>

      {loading && (
        <p className="text-sm text-muted-foreground">読み込み中...</p>
      )}

      {!loading && (
        <>
          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="grid gap-4 md:grid-cols-2">
            <article className="space-y-4 rounded-lg border p-4">
              <div>
                <p className="text-sm text-muted-foreground">経過時間</p>
                <p className="text-3xl font-semibold tabular-nums">
                  {countLabel}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  onClick={() => void handleManualStart()}
                  disabled={!!activeRecord}
                >
                  開始
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => void handleManualStop()}
                  disabled={!activeRecord}
                >
                  終了
                </Button>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="task-description"
                  className="text-sm font-medium"
                >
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

              <p className="text-xs text-muted-foreground">
                状態: {activeRecord ? "進行中" : "停止中"} / 自動打刻:
                {autoTrackEnabled ? " 有効" : " 無効"}
              </p>
            </article>

            <article className="space-y-4 rounded-lg border p-4">
              <h2 className="text-base font-semibold">プロセス設定</h2>

              <div className="space-y-1">
                <label htmlFor="process-search" className="text-sm font-medium">
                  プロセス検索文字列
                </label>
                <Input
                  id="process-search"
                  value={processSearchText}
                  onChange={(event) => {
                    setProcessSearchText(event.currentTarget.value);
                    setProcessSearchResult(null);
                    setProcessSearchError(null);
                  }}
                  placeholder="例: Code"
                />
              </div>

              <div>
                <Button
                  variant="outline"
                  onClick={() => void handleSearchProcesses()}
                  disabled={processSearchLoading}
                >
                  {processSearchLoading ? "検索中..." : "検索"}
                </Button>
              </div>

              {processSearchError && (
                <p className="text-xs text-destructive">{processSearchError}</p>
              )}

              {processSearchResult && (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    検索結果: 「{processSearchResult.query}」
                  </p>
                  {processSearchResult.processes.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      一致するプロセスはありません。
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>プロセス名</TableHead>
                          <TableHead>実行ファイルパス</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {processSearchResult.processes.map((process) => (
                          <TableRow
                            key={`${process.process_name}-${process.executable_path}`}
                          >
                            <TableCell>
                              <button
                                type="button"
                                className="text-left text-primary underline-offset-4 hover:underline"
                                onClick={() => {
                                  handleAddProcessToDescription(
                                    process.executable_path,
                                  );
                                }}
                              >
                                {process.process_name}
                              </button>
                            </TableCell>
                            <TableCell>{process.executable_path}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>
              )}

              <p className="text-xs text-muted-foreground">
                自動打刻は3秒ごとにRust側のプロセス検知コマンドを呼び出します。
              </p>
            </article>
          </div>
        </>
      )}
    </section>
  );
}
