import { invoke } from "@tauri-apps/api/core";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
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
import { formatActiveHourLabel, isValidActiveHours } from "@/lib/active-hours";
import { DEFAULT_CATEGORY_COLOR } from "@/lib/category-color";
import {
  addCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from "@/lib/db";
import {
  loadSettings,
  setActiveHours,
  setAutoStartEnabled,
  setAutoTrackEnabled,
} from "@/lib/settings";
import type { Category } from "@/lib/types";

const LICENSE_LOAD_ERROR_MESSAGE = "Failed to load license information.";
const ACTIVE_HOUR_OPTIONS = Array.from({ length: 25 }, (_, index) => index);

export default function OptionsPage() {
  const [autoStartEnabled, setAutoStart] = useState(false);
  const [autoTrackEnabled, setAutoTrack] = useState(false);
  const [activeStartHour, setActiveStartHour] = useState(0);
  const [activeEndHour, setActiveEndHour] = useState(24);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeHoursError, setActiveHoursError] = useState<string | null>(null);
  const [savingActiveHours, setSavingActiveHours] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryColor, setNewCategoryColor] = useState(
    DEFAULT_CATEGORY_COLOR,
  );
  const [addingCategory, setAddingCategory] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingColor, setEditingColor] = useState(DEFAULT_CATEGORY_COLOR);
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(
    null,
  );
  const [savingCategoryId, setSavingCategoryId] = useState<number | null>(null);
  const [isLicenseDialogOpen, setIsLicenseDialogOpen] = useState(false);
  const [licenseText, setLicenseText] = useState<string | null>(null);
  const [licenseLoading, setLicenseLoading] = useState(false);
  const [licenseError, setLicenseError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);

        const [settings, autoStartCurrent, categoryRows] = await Promise.all([
          loadSettings(),
          isEnabled(),
          listCategories(),
        ]);

        if (!mounted) {
          return;
        }

        setAutoStart(autoStartCurrent || settings.autoStartEnabled);
        setAutoTrack(settings.autoTrackEnabled);
        setActiveStartHour(settings.activeStartHour);
        setActiveEndHour(settings.activeEndHour);
        setCategories(categoryRows);
      } catch (e) {
        if (!mounted) {
          return;
        }

        const message =
          e instanceof Error ? e.message : "Failed to load options.";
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

  const handleAutoStartChange = async (value: boolean) => {
    try {
      setError(null);

      if (value) {
        await enable();
        await setAutoStartEnabled(true);
        await setAutoTrackEnabled(true);
        setAutoStart(true);
        setAutoTrack(true);
      } else {
        await disable();
        await setAutoStartEnabled(false);
        setAutoStart(false);
      }
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Failed to update autostart.";
      setError(message);
    }
  };

  const handleAutoTrackChange = async (value: boolean) => {
    try {
      setError(null);
      await setAutoTrackEnabled(value);
      setAutoTrack(value);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Failed to update auto tracking.";
      setError(message);
    }
  };

  const handleSaveActiveHours = async () => {
    if (!isValidActiveHours(activeStartHour, activeEndHour)) {
      setActiveHoursError(
        "Please set different values for start and end hour.",
      );
      return;
    }

    try {
      setSavingActiveHours(true);
      setActiveHoursError(null);
      await setActiveHours(activeStartHour, activeEndHour);
    } catch (e) {
      const message =
        e instanceof Error
          ? e.message
          : "Failed to update timeline display hours.";
      setActiveHoursError(message);
    } finally {
      setSavingActiveHours(false);
    }
  };

  const handleLicenseDialogOpenChange = (open: boolean) => {
    setIsLicenseDialogOpen(open);

    const shouldSkipLicenseFetch = !open || !!licenseText || licenseLoading;

    if (shouldSkipLicenseFetch) {
      return;
    }

    void (async () => {
      try {
        setLicenseLoading(true);
        setLicenseError(null);

        const response = await fetch(
          new URL("generated/licenses.txt", window.location.href),
        );

        if (!response.ok) {
          throw new Error(LICENSE_LOAD_ERROR_MESSAGE);
        }

        setLicenseText(await response.text());
      } catch (e) {
        const message =
          e instanceof Error ? e.message : LICENSE_LOAD_ERROR_MESSAGE;
        setLicenseError(message);
      } finally {
        setLicenseLoading(false);
      }
    })();
  };

  const handleOpenLogDirectory = async () => {
    try {
      await invoke("open_log_directory");
    } catch (e) {
      const message =
        e instanceof Error
          ? e.message
          : "An error occurred while opening the log directory.";
      setError(message);
      console.error("Failed to open log directory:", e);
    }
  };

  const handleAddCategory = async () => {
    try {
      setAddingCategory(true);
      setCategoryError(null);

      const category = await addCategory(newCategoryName, newCategoryColor);
      setCategories((prev) => [...prev, category]);
      setNewCategoryName("");
      setNewCategoryColor(DEFAULT_CATEGORY_COLOR);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Failed to add category.";
      setCategoryError(message);
    } finally {
      setAddingCategory(false);
    }
  };

  const handleUpdateCategory = async () => {
    if (!editingCategory) {
      return;
    }

    try {
      setSavingCategoryId(editingCategory.id);
      setCategoryError(null);

      const updated = await updateCategory(
        editingCategory.id,
        editingName,
        editingColor,
      );
      setCategories((prev) =>
        prev.map((category) =>
          category.id === updated.id ? updated : category,
        ),
      );
      setEditingCategory(null);
      setEditingName("");
      setEditingColor(DEFAULT_CATEGORY_COLOR);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Failed to update category.";
      setCategoryError(message);
    } finally {
      setSavingCategoryId(null);
    }
  };

  const handleRequestDeleteCategory = (category: Category) => {
    setCategoryError(null);
    setCategoryToDelete(category);
  };

  const handleConfirmDeleteCategory = async () => {
    if (!categoryToDelete) {
      return;
    }

    try {
      setSavingCategoryId(categoryToDelete.id);
      setCategoryError(null);
      await deleteCategory(categoryToDelete.id);
      setCategories((prev) =>
        prev.filter((item) => item.id !== categoryToDelete.id),
      );

      if (editingCategory?.id === categoryToDelete.id) {
        setEditingCategory(null);
        setEditingName("");
      }

      setCategoryToDelete(null);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Failed to delete category.";
      setCategoryError(message);
    } finally {
      setSavingCategoryId(null);
    }
  };

  return (
    <section className="space-y-5">
      <header>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Options</h1>
            <p className="text-sm text-muted-foreground">
              Configure automatic startup and automatic tracking.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => {
                void handleOpenLogDirectory();
              }}
            >
              Open Log Directory
            </Button>

            <Dialog
              open={isLicenseDialogOpen}
              onOpenChange={handleLicenseDialogOpenChange}
            >
              <DialogTrigger asChild>
                <Button variant="outline">Licenses</Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-3xl">
                <DialogHeader>
                  <DialogTitle>Licenses</DialogTitle>
                </DialogHeader>

                <div className="max-h-[70vh] overflow-y-auto rounded-md border bg-muted/20 p-3 font-mono text-xs">
                  {licenseLoading && (
                    <p className="font-sans text-sm text-muted-foreground">
                      Loading...
                    </p>
                  )}
                  {licenseError && (
                    <p className="font-sans text-sm text-destructive">
                      {licenseError}
                    </p>
                  )}
                  {!licenseLoading && !licenseError && licenseText && (
                    <pre className="whitespace-pre-wrap break-words">
                      {licenseText}
                    </pre>
                  )}
                </div>

                <DialogFooter showCloseButton />
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </header>

      {loading && <p className="text-sm text-muted-foreground">Loading...</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {!loading && (
        <div className="space-y-5">
          <div className="max-w-lg space-y-4 rounded-lg border p-4">
            <label
              htmlFor="option-autostart"
              className="flex items-center justify-between gap-4"
            >
              <span className="text-sm font-medium">Enable Auto-start</span>
              <Input
                id="option-autostart"
                className="h-5 w-5"
                type="checkbox"
                checked={autoStartEnabled}
                onChange={(event) => {
                  void handleAutoStartChange(event.currentTarget.checked);
                }}
              />
            </label>

            <p className="text-xs text-muted-foreground">
              When enabled, this also turns on app auto-start and automatic
              tracking.
            </p>

            <label
              htmlFor="option-autotrack"
              className="flex items-center justify-between gap-4"
            >
              <span className="text-sm font-medium">Enable Auto-tracking</span>
              <Input
                id="option-autotrack"
                className="h-5 w-5"
                type="checkbox"
                checked={autoTrackEnabled}
                onChange={(event) => {
                  void handleAutoTrackChange(event.currentTarget.checked);
                }}
              />
            </label>

            <div className="space-y-3 border-t pt-4">
              <div>
                <p className="text-sm font-medium">Timeline Display Hours</p>
                <p className="text-xs text-muted-foreground">
                  Set the start and end hours shown in the timeline on the
                  Records page.
                </p>
              </div>

              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-2">
                  <label
                    htmlFor="option-active-start-hour"
                    className="text-sm font-medium"
                  >
                    Start Hour
                  </label>
                  <Select
                    value={activeStartHour.toString()}
                    onValueChange={(value) => {
                      setActiveStartHour(Number.parseInt(value, 10));
                      setActiveHoursError(null);
                    }}
                  >
                    <SelectTrigger
                      id="option-active-start-hour"
                      className="w-[120px]"
                    >
                      <SelectValue placeholder="Select start hour" />
                    </SelectTrigger>
                    <SelectContent>
                      {ACTIVE_HOUR_OPTIONS.slice(0, -1).map((hour) => (
                        <SelectItem key={hour} value={hour.toString()}>
                          {formatActiveHourLabel(hour)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="option-active-end-hour"
                    className="text-sm font-medium"
                  >
                    End Hour
                  </label>
                  <Select
                    value={activeEndHour.toString()}
                    onValueChange={(value) => {
                      setActiveEndHour(Number.parseInt(value, 10));
                      setActiveHoursError(null);
                    }}
                  >
                    <SelectTrigger
                      id="option-active-end-hour"
                      className="w-[120px]"
                    >
                      <SelectValue placeholder="Select end hour" />
                    </SelectTrigger>
                    <SelectContent>
                      {ACTIVE_HOUR_OPTIONS.slice(1).map((hour) => (
                        <SelectItem key={hour} value={hour.toString()}>
                          {formatActiveHourLabel(hour)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <Button
                  variant="outline"
                  onClick={() => void handleSaveActiveHours()}
                  disabled={savingActiveHours}
                >
                  {savingActiveHours ? "Saving..." : "Save"}
                </Button>
              </div>

              {activeHoursError && (
                <p className="text-sm text-destructive">{activeHoursError}</p>
              )}
            </div>
          </div>

          <section className="space-y-4 rounded-lg border p-4">
            <header className="space-y-1">
              <h2 className="text-lg font-semibold">Categories</h2>
              <p className="text-sm text-muted-foreground">
                Add, edit, or delete categories linked to process configs.
              </p>
            </header>

            <div className="flex gap-3">
              <Input
                value={newCategoryName}
                onChange={(event) => {
                  setNewCategoryName(event.currentTarget.value);
                  setCategoryError(null);
                }}
                placeholder="e.g. Study"
              />
              <Input
                type="color"
                value={newCategoryColor}
                onChange={(event) => {
                  setNewCategoryColor(event.currentTarget.value);
                  setCategoryError(null);
                }}
                aria-label="New category color"
                className="w-14 shrink-0 p-1"
              />
              <Button
                onClick={() => void handleAddCategory()}
                disabled={addingCategory}
              >
                {addingCategory ? "Adding..." : "Add Category"}
              </Button>
            </div>

            {categoryError && (
              <p className="text-sm text-destructive">{categoryError}</p>
            )}

            {categories.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No categories yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>ID</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Color</TableHead>
                      <TableHead className="w-40">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {categories.map((category) => (
                      <TableRow key={category.id}>
                        <TableCell>{category.id}</TableCell>
                        <TableCell>{category.name}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span
                              className="size-5 rounded border"
                              style={{ backgroundColor: category.color }}
                              aria-hidden="true"
                            />
                            <span>{category.color}</span>
                          </div>
                        </TableCell>
                        <TableCell className="space-x-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditingCategory(category);
                              setEditingName(category.name);
                              setEditingColor(category.color);
                              setCategoryError(null);
                            }}
                            disabled={savingCategoryId === category.id}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => {
                              handleRequestDeleteCategory(category);
                            }}
                            disabled={savingCategoryId === category.id}
                          >
                            Delete
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>
        </div>
      )}

      <Dialog
        open={editingCategory !== null}
        onOpenChange={(open) => {
          if (open) {
            return;
          }

          setEditingCategory(null);
          setEditingName("");
          setEditingColor(DEFAULT_CATEGORY_COLOR);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Category</DialogTitle>
          </DialogHeader>

          <div className="grid gap-2">
            <label htmlFor="edit-category-name" className="text-sm font-medium">
              Category Name
            </label>
            <Input
              id="edit-category-name"
              value={editingName}
              onChange={(event) => {
                setEditingName(event.currentTarget.value);
                setCategoryError(null);
              }}
            />
            <label
              htmlFor="edit-category-color"
              className="text-sm font-medium"
            >
              Category Color
            </label>
            <Input
              id="edit-category-color"
              type="color"
              value={editingColor}
              onChange={(event) => {
                setEditingColor(event.currentTarget.value);
                setCategoryError(null);
              }}
              className="w-20 p-1"
            />
          </div>

          <DialogFooter showCloseButton>
            <Button
              onClick={() => void handleUpdateCategory()}
              disabled={editingCategory === null || savingCategoryId !== null}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={categoryToDelete !== null}
        onOpenChange={(open) => {
          if (open) {
            return;
          }

          setCategoryToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this category?</AlertDialogTitle>
            <AlertDialogDescription>
              {categoryToDelete
                ? `Delete "${categoryToDelete.name}"? Linked process configs will have no category.`
                : "Linked process configs will have no category."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={
                categoryToDelete !== null &&
                savingCategoryId === categoryToDelete.id
              }
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => void handleConfirmDeleteCategory()}
              disabled={
                categoryToDelete === null ||
                savingCategoryId === categoryToDelete.id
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
