import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
  deleteProcessConfig,
  listCategories,
  listProcessConfigs,
  updateProcessConfig,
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

const SELECT_PROCESS_ERROR = "Please select a process to add.";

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
  const [windowTitle, setWindowTitle] = useState("");
  const [selectedProcessIndex, setSelectedProcessIndex] = useState<
    number | null
  >(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editingConfig, setEditingConfig] =
    useState<ProcessConfigListItem | null>(null);
  const [editingWindowTitle, setEditingWindowTitle] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState("");
  const [configToDelete, setConfigToDelete] =
    useState<ProcessConfigListItem | null>(null);
  const [savingConfigId, setSavingConfigId] = useState<number | null>(null);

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

  const resetEditDialogState = () => {
    setEditingConfig(null);
    setEditingWindowTitle("");
    setEditingCategoryId("");
  };

  const handleSearchProcesses = async () => {
    const trimmed = query.trim();

    if (!trimmed) {
      setSearchError("Please enter a process name or window title.");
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
        e instanceof Error ? e.message : "Failed to search processes.";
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
          "This executable and window title combination is already registered.",
        );
        return;
      }

      setConfigs((prev) => [...prev, result.item]);
      setIsDialogOpen(false);
      resetDialogState();
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Failed to add process config.";
      setAddError(message);
    } finally {
      setAddingPath(null);
    }
  };

  const handleOpenEditDialog = (config: ProcessConfigListItem) => {
    setActionError(null);
    setEditingConfig(config);
    setEditingWindowTitle(config.windowTitle ?? "");
    setEditingCategoryId(config.categoryId?.toString() ?? "");
  };

  const handleUpdateProcessConfig = async () => {
    if (!editingConfig) {
      return;
    }

    try {
      setSavingConfigId(editingConfig.id);
      setActionError(null);

      const updated = await updateProcessConfig(
        editingConfig.id,
        editingWindowTitle,
        editingCategoryId ? Number(editingCategoryId) : null,
      );
      setConfigs((prev) =>
        prev.map((config) => (config.id === updated.id ? updated : config)),
      );
      resetEditDialogState();
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Failed to update process config.";
      setActionError(message);
    } finally {
      setSavingConfigId(null);
    }
  };

  const handleConfirmDeleteProcessConfig = async () => {
    if (!configToDelete) {
      return;
    }

    try {
      setSavingConfigId(configToDelete.id);
      setActionError(null);
      await deleteProcessConfig(configToDelete.id);
      setConfigs((prev) =>
        prev.filter((config) => config.id !== configToDelete.id),
      );

      if (editingConfig?.id === configToDelete.id) {
        resetEditDialogState();
      }

      setConfigToDelete(null);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Failed to delete process config.";
      setActionError(message);
    } finally {
      setSavingConfigId(null);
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

  return (
    <section className="space-y-4">
      <header>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Process Configs</h1>
            <p className="text-sm text-muted-foreground">
              Displays search strings saved in process_config.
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
              <Button>Add Process</Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-xl">
              <DialogHeader>
                <DialogTitle>Add Process</DialogTitle>
                <DialogDescription>
                  Search by process name or window title, then select an item to add.
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-3">
                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                  <Input
                    placeholder="e.g. Code"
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
                    {searchLoading ? "Searching..." : "Search"}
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
                        No matching processes found.
                      </p>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-12">Select</TableHead>
                            <TableHead>Process Name</TableHead>
                            <TableHead>Executable</TableHead>
                            <TableHead>Window Title</TableHead>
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
                                    aria-label={`Select ${process.process_name} / ${process.executable_path}`}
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
                    Window Title (Partial Match)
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
                    Matches processes whose window title contains this text. If empty, only the executable path is used.
                  </p>
                </div>

                <Field>
                  <FieldLabel>Category</FieldLabel>
                  <div className="flex items-center gap-2">
                    <Select
                      value={selectedCategoryId}
                      onValueChange={(value) => {
                        setSelectedCategoryId(value);
                        setAddError(null);
                      }}
                    >
                      <SelectTrigger className="w-[180px]">
                        <SelectValue placeholder="Select category" />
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
                      Clear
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
                  {addingPath ? "Adding..." : "Add"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </header>

      {loading && (
        <p className="text-sm text-muted-foreground">Loading...</p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {actionError && <p className="text-sm text-destructive">{actionError}</p>}

      {!loading && !error && configs.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No process configs yet.
        </p>
      )}

      {!loading && !error && configs.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="px-3 py-2">ID</th>
                <th className="px-3 py-2">Executable</th>
                <th className="px-3 py-2">Window Title</th>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {configs.map((config) => (
                <tr key={config.id} className="border-t">
                  <td className="px-3 py-2">{config.id}</td>
                  <td className="px-3 py-2">{config.executablePath || "-"}</td>
                  <td className="px-3 py-2">{config.windowTitle || "-"}</td>
                  <td className="px-3 py-2">{config.categoryName || "-"}</td>
                  <td className="space-x-2 px-3 py-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        handleOpenEditDialog(config);
                      }}
                      disabled={savingConfigId === config.id}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => {
                        setActionError(null);
                        setConfigToDelete(config);
                      }}
                      disabled={savingConfigId === config.id}
                    >
                      Delete
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={editingConfig !== null}
        onOpenChange={(open) => {
          if (open) {
            return;
          }

          resetEditDialogState();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Process Config</DialogTitle>
            <DialogDescription>
              You can change the window title and category.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4">
            <div className="grid gap-1">
              <p className="text-sm font-medium">Executable</p>
              <p className="text-sm text-muted-foreground break-all">
                {editingConfig?.executablePath || "-"}
              </p>
            </div>

            <div className="grid gap-2">
              <label
                htmlFor="edit-process-window-title"
                className="text-sm font-medium"
              >
                Window Title (Partial Match)
              </label>
              <Input
                id="edit-process-window-title"
                value={editingWindowTitle}
                onChange={(event) => {
                  setEditingWindowTitle(event.currentTarget.value);
                  setActionError(null);
                }}
              />
            </div>

            <Field>
              <FieldLabel>Category</FieldLabel>
              <div className="flex items-center gap-2">
                <Select
                  value={editingCategoryId}
                  onValueChange={(value) => {
                    setEditingCategoryId(value);
                    setActionError(null);
                  }}
                >
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="Select category" />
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
                  onClick={() => {
                    setEditingCategoryId("");
                    setActionError(null);
                  }}
                >
                  Clear
                </Button>
              </div>
            </Field>
          </div>

          <DialogFooter showCloseButton>
            <Button
              onClick={() => void handleUpdateProcessConfig()}
              disabled={editingConfig === null || savingConfigId !== null}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={configToDelete !== null}
        onOpenChange={(open) => {
          if (open) {
            return;
          }

          setConfigToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this process config?</AlertDialogTitle>
            <AlertDialogDescription>
              {configToDelete
                ? `Delete settings for "${configToDelete.executablePath}".`
                : "This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={
                configToDelete !== null && savingConfigId === configToDelete.id
              }
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => void handleConfirmDeleteProcessConfig()}
              disabled={
                configToDelete === null || savingConfigId === configToDelete.id
              }
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
