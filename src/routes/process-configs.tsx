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
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  addProcessConfig,
  listCategories,
  listProcessConfigs,
  updateProcessConfigCategory,
} from "@/lib/db";
import type { Category, ProcessConfigListItem } from "@/lib/types";

type ProcessSearchItem = {
  pid: number;
  process_name: string;
  executable_path: string;
  window_titles: string[];
};

type ProcessSearchResult = {
  query: string;
  processes: ProcessSearchItem[];
};

const SELECT_PROCESS_ERROR = "追加するプロセスを選択してください。";

export default function ProcessConfigsPage() {
  const [configs, setConfigs] = useState<ProcessConfigListItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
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
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [updatingConfigId, setUpdatingConfigId] = useState<number | null>(null);
  const [windowTitle, setWindowTitle] = useState("");
  const [selectedProcessIndex, setSelectedProcessIndex] = useState<
    number | null
  >(null);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);

        const [rows, categoryRows] = await Promise.all([
          listProcessConfigs(),
          listCategories(),
        ]);

        if (!mounted) {
          return;
        }

        setConfigs(rows);
        setCategories(categoryRows);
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
    setSelectedCategoryId("");
    setWindowTitle("");
    setSelectedProcessIndex(null);
  };

  const handleSearchProcesses = async () => {
    const trimmed = query.trim();

    if (!trimmed) {
      setSearchError("プロセス名またはウィンドウタイトルを入力してください。");
      setSearchResult(null);
      setSelectedProcessIndex(null);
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
      setSelectedProcessIndex(null);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "プロセス検索に失敗しました。";
      setSearchError(message);
      setSearchResult(null);
      setSelectedProcessIndex(null);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleAddProcess = async () => {
    if (!searchResult || selectedProcessIndex === null) {
      setAddError(SELECT_PROCESS_ERROR);
      return;
    }

    const process = searchResult.processes[selectedProcessIndex];

    if (!process) {
      setAddError(SELECT_PROCESS_ERROR);
      return;
    }

    try {
      setAddingPath(process.executable_path);
      setAddError(null);

      const categoryId = selectedCategoryId ? Number(selectedCategoryId) : null;
      const result = await addProcessConfig(
        process.executable_path,
        windowTitle,
        categoryId,
      );

      if (!result.inserted) {
        setAddError(
          "このプロセスとウィンドウタイトルの組み合わせは既に登録されています。",
        );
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

  const handleSelectProcess = (index: number) => {
    const process = searchResult?.processes[index];

    setSelectedProcessIndex(index);
    setAddError(null);

    const defaultWindowTitle = process?.window_titles.find(
      (title) => title.trim().length > 0,
    );

    if (!defaultWindowTitle) {
      return;
    }

    setWindowTitle((current) =>
      current === "" ? defaultWindowTitle : current,
    );
  };

  const handleCategoryChange = async (
    configId: number,
    nextCategoryId: string,
  ) => {
    try {
      setUpdatingConfigId(configId);
      setError(null);

      const categoryId = nextCategoryId ? Number(nextCategoryId) : null;
      await updateProcessConfigCategory(configId, categoryId);

      setConfigs((prev) =>
        prev.map((config) =>
          config.id === configId
            ? {
                ...config,
                categoryId,
                categoryName:
                  categories.find((category) => category.id === categoryId)
                    ?.name ?? null,
              }
            : config,
        ),
      );
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "カテゴリの更新に失敗しました。";
      setError(message);
    } finally {
      setUpdatingConfigId(null);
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
                  プロセス名またはウィンドウタイトルで検索し、追加したい項目を選択してください。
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
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-12">選択</TableHead>
                            <TableHead>プロセス名</TableHead>
                            <TableHead>実行ファイル</TableHead>
                            <TableHead>ウィンドウタイトル</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {searchResult.processes.map((process, index) => {
                            const key = `${process.pid}-${process.executable_path}`;

                            return (
                              <TableRow
                                key={key}
                                className="cursor-pointer"
                                data-state={
                                  selectedProcessIndex === index
                                    ? "selected"
                                    : undefined
                                }
                                onClick={() => {
                                  if (!addingPath) {
                                    handleSelectProcess(index);
                                  }
                                }}
                              >
                                <TableCell>
                                  <input
                                    type="radio"
                                    name="process-search-result"
                                    aria-label={`${process.process_name} / ${process.executable_path} を選択`}
                                    checked={selectedProcessIndex === index}
                                    onChange={() => {
                                      handleSelectProcess(index);
                                    }}
                                    disabled={!!addingPath}
                                  />
                                </TableCell>
                                <TableCell>{process.process_name}</TableCell>
                                <TableCell className="max-w-0 whitespace-normal break-all">
                                  {process.executable_path}
                                </TableCell>
                                <TableCell className="max-w-0 whitespace-normal break-all">
                                  {process.window_titles.length > 0
                                    ? process.window_titles.join(" / ")
                                    : "-"}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    )}
                  </div>
                )}

                <div className="grid gap-2">
                  <label htmlFor="window-title" className="text-sm font-medium">
                    ウィンドウタイトル (部分一致)
                  </label>
                  <Input
                    id="window-title"
                    value={windowTitle}
                    onChange={(event) => {
                      setWindowTitle(event.currentTarget.value);
                      setAddError(null);
                    }}
                  />
                  <p className="text-xs text-muted-foreground">
                    入力した文字列を含むウィンドウタイトルのプロセスに一致します。空欄の場合は実行ファイルのみで判定します。
                  </p>
                </div>

                <Field>
                  <FieldLabel>カテゴリ</FieldLabel>
                  <div className="flex items-center gap-2">
                    <Select
                      value={selectedCategoryId}
                      onValueChange={(value) => {
                        setSelectedCategoryId(value);
                        setAddError(null);
                      }}
                    >
                      <SelectTrigger className="w-[180px]">
                        <SelectValue placeholder="カテゴリを選択" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {categories.map((category) => (
                            <SelectItem
                              key={category.id}
                              value={category.id.toString()}
                            >
                              {category.name}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      onClick={() => setSelectedCategoryId("")}
                    >
                      クリア
                    </Button>
                  </div>
                </Field>
              </div>

              <DialogFooter showCloseButton>
                <Button
                  onClick={() => void handleAddProcess()}
                  disabled={
                    selectedProcessIndex === null ||
                    !!addingPath ||
                    searchResult?.processes.length === 0
                  }
                >
                  {addingPath ? "追加中..." : "追加"}
                </Button>
              </DialogFooter>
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
                <th className="px-3 py-2">実行ファイル</th>
                <th className="px-3 py-2">ウィンドウタイトル</th>
                <th className="px-3 py-2">カテゴリ</th>
              </tr>
            </thead>
            <tbody>
              {configs.map((config) => (
                <tr key={config.id} className="border-t">
                  <td className="px-3 py-2">{config.id}</td>
                  <td className="px-3 py-2">{config.executablePath || "-"}</td>
                  <td className="px-3 py-2">{config.windowTitle || "-"}</td>
                  <td className="px-3 py-2">
                    <select
                      className="flex h-9 min-w-36 rounded-md border bg-transparent px-3 py-1 text-sm shadow-xs"
                      value={config.categoryId?.toString() ?? ""}
                      onChange={(event) => {
                        void handleCategoryChange(
                          config.id,
                          event.currentTarget.value,
                        );
                      }}
                      disabled={updatingConfigId === config.id}
                    >
                      <option value="">なし</option>
                      {categories.map((category) => (
                        <option
                          key={category.id}
                          value={category.id.toString()}
                        >
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
