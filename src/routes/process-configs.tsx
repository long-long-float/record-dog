import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { addProcessConfig, listProcessConfigs } from "@/lib/db";
import type { ProcessConfigListItem } from "@/lib/types";

type ProcessSearchItem = {
  process_name: string;
  executable_path: string;
};

type ProcessSearchResult = {
  query: string;
  processes: ProcessSearchItem[];
};

export default function ProcessConfigsPage() {
  const [configs, setConfigs] = useState<ProcessConfigListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<ProcessSearchResult | null>(
    null,
  );
  const [addError, setAddError] = useState<string | null>(null);
  const [addingPath, setAddingPath] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);

        const rows = await listProcessConfigs();

        if (!mounted) {
          return;
        }

        setConfigs(rows);
      } catch (e) {
        if (!mounted) {
          return;
        }

        const message =
          e instanceof Error ? e.message : "Failed to load process configs.";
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

  const resetDialogState = () => {
    setQuery("");
    setSearchError(null);
    setSearchResult(null);
    setAddError(null);
    setSearchLoading(false);
    setAddingPath(null);
  };

  const handleSearchProcesses = async () => {
    const trimmed = query.trim();

    if (!trimmed) {
      setSearchError("プロセス名を入力してください。");
      setSearchResult(null);
      return;
    }

    try {
      setSearchLoading(true);
      setSearchError(null);
      setAddError(null);

      const result = await invoke<ProcessSearchResult>("search_processes", {
        query: trimmed,
      });

      setSearchResult(result);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "プロセス検索に失敗しました。";
      setSearchError(message);
      setSearchResult(null);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleAddProcess = async (process: ProcessSearchItem) => {
    try {
      setAddingPath(process.executable_path);
      setAddError(null);

      const result = await addProcessConfig(process.executable_path);

      if (!result.inserted) {
        setAddError("このプロセスは既に登録されています。");
        return;
      }

      setConfigs((prev) => [...prev, result.item]);
      setIsDialogOpen(false);
      resetDialogState();
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "プロセス設定の追加に失敗しました。";
      setAddError(message);
    } finally {
      setAddingPath(null);
    }
  };

  return (
    <section className="space-y-4">
      <header>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">プロセス設定一覧</h1>
            <p className="text-sm text-muted-foreground">
              process_configに保存されている検索文字列を表示します。
            </p>
          </div>

          <Dialog
            open={isDialogOpen}
            onOpenChange={(open) => {
              setIsDialogOpen(open);

              if (!open) {
                resetDialogState();
              }
            }}
          >
            <DialogTrigger asChild>
              <Button>プロセス追加</Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-xl">
              <DialogHeader>
                <DialogTitle>プロセス追加</DialogTitle>
                <DialogDescription>
                  プロセス名で検索し、追加したい項目をクリックしてください。
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-3">
                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                  <Input
                    placeholder="例: Code"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.currentTarget.value);
                      setSearchError(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void handleSearchProcesses();
                      }
                    }}
                  />
                  <Button
                    variant="outline"
                    onClick={() => void handleSearchProcesses()}
                    disabled={searchLoading}
                  >
                    {searchLoading ? "検索中..." : "検索"}
                  </Button>
                </div>

                {searchError && (
                  <p className="text-sm text-destructive">{searchError}</p>
                )}
                {addError && (
                  <p className="text-sm text-destructive">{addError}</p>
                )}

                {searchResult && (
                  <div className="max-h-72 overflow-y-auto rounded-md border">
                    {searchResult.processes.length === 0 ? (
                      <p className="px-3 py-2 text-sm text-muted-foreground">
                        一致するプロセスはありません。
                      </p>
                    ) : (
                      <ul>
                        {searchResult.processes.map((process) => {
                          const key = `${process.process_name}-${process.executable_path}`;
                          const isAdding =
                            addingPath === process.executable_path;

                          return (
                            <li key={key} className="border-t first:border-t-0">
                              <button
                                type="button"
                                className="w-full px-3 py-2 text-left hover:bg-muted/50 disabled:cursor-not-allowed disabled:opacity-60"
                                disabled={!!addingPath}
                                onClick={() => {
                                  void handleAddProcess(process);
                                }}
                              >
                                <p className="text-sm font-medium">
                                  {isAdding
                                    ? "追加中..."
                                    : process.process_name}
                                </p>
                                <p className="text-xs text-muted-foreground break-all">
                                  {process.executable_path}
                                </p>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <DialogFooter showCloseButton />
            </DialogContent>
          </Dialog>
        </div>
      </header>

      {loading && (
        <p className="text-sm text-muted-foreground">読み込み中...</p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {!loading && !error && configs.length === 0 && (
        <p className="text-sm text-muted-foreground">
          プロセス設定はまだありません。
        </p>
      )}

      {!loading && !error && configs.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="px-3 py-2">ID</th>
                <th className="px-3 py-2">検索文字列 (search_text)</th>
              </tr>
            </thead>
            <tbody>
              {configs.map((config) => (
                <tr key={config.id} className="border-t">
                  <td className="px-3 py-2">{config.id}</td>
                  <td className="px-3 py-2">{config.searchText || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
