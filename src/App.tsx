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
  process_names: string[];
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
  const [configStatus, setConfigStatus] = useState<string | null>(null);
  const [processTestLoading, setProcessTestLoading] = useState(false);
  const [processTestError, setProcessTestError] = useState<string | null>(null);
  const [processTestResult, setProcessTestResult] =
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
        setProcessSearchText(config.searchText);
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
          const query = config.searchText.trim();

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

  const handleSaveProcessConfig = async () => {
    try {
      setError(null);
      await saveProcessConfig({
        searchText: processSearchText,
      });

      setConfigStatus("プロセス設定を保存しました。");
      window.setTimeout(() => {
        setConfigStatus(null);
      }, 1800);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "設定保存に失敗しました。";
      setError(message);
    }
  };

  const handleTestProcessSearch = async () => {
    const query = processSearchText.trim();

    if (!query) {
      setProcessTestError("プロセス検索文字列を入力してください。");
      setProcessTestResult(null);
      return;
    }

    try {
      setError(null);
      setProcessTestError(null);
      setProcessTestLoading(true);

      const result = await invoke<ProcessSearchResult>("search_processes", {
        query,
      });

      setProcessTestResult(result);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "プロセス検索のテストに失敗しました。";
      setProcessTestError(message);
      setProcessTestResult(null);
    } finally {
      setProcessTestLoading(false);
    }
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
                    setProcessTestResult(null);
                    setProcessTestError(null);
                  }}
                  placeholder="例: Code"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  onClick={() => void handleSaveProcessConfig()}
                >
                  設定を保存
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void handleTestProcessSearch()}
                  disabled={processTestLoading}
                >
                  {processTestLoading ? "テスト中..." : "テスト"}
                </Button>
              </div>

              {configStatus && (
                <p className="text-xs text-muted-foreground">{configStatus}</p>
              )}

              {processTestError && (
                <p className="text-xs text-destructive">{processTestError}</p>
              )}

              {processTestResult && (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    テスト結果: 「{processTestResult.query}」
                  </p>
                  {processTestResult.process_names.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      一致するプロセスはありません。
                    </p>
                  ) : (
                    (() => {
                      const nameOccurrences: Record<string, number> = {};

                      return (
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>プロセス名</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {processTestResult.process_names.map((name) => {
                              const nextCount =
                                (nameOccurrences[name] ?? 0) + 1;
                              nameOccurrences[name] = nextCount;

                              return (
                                <TableRow key={`${name}-${nextCount}`}>
                                  <TableCell>{name}</TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      );
                    })()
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
