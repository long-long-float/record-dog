import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { trace } from "@tauri-apps/plugin-log";
import { X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  RecordTimeline,
  type TimelineRow,
  type TimelineSegment,
} from "@/components/record-timeline";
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
import { Calendar, CalendarDayButton } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createActiveRangeForDay,
  DEFAULT_ACTIVE_END_HOUR,
  DEFAULT_ACTIVE_START_HOUR,
  formatActiveHourLabel,
} from "@/lib/active-hours";
import {
  addManualRecord,
  deleteRecord,
  listCategories,
  listRecords,
} from "@/lib/db";
import { getFilename } from "@/lib/get-filename";
import { loadSettings } from "@/lib/settings";
import { getTotalCoveredSeconds, type TimeRange } from "@/lib/time-ranges";
import type { Category, TimeRecord } from "@/lib/types";

const DAY_IN_SECONDS = 24 * 60 * 60;
const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const UNCATEGORIZED_LABEL = "Uncategorized";

type DaySummary = {
  date: Date;
  startTime: number;
  endTime: number;
  totalSeconds: number;
  recordCount: number;
};

type CategorySummary = {
  categoryName: string;
  totalSeconds: number;
  recordCount: number;
};

type DaySummaryWithRanges = DaySummary & {
  ranges: TimeRange[];
};

function startOfDay(date: Date): Date {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return startOfDay(next);
}

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp * 1000);
  return `${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}`;
}

function formatDuration(seconds: number): string {
  const normalized = Math.max(0, seconds);
  const hours = Math.floor(normalized / 3600)
    .toString()
    .padStart(2, "0");
  const minutes = Math.floor((normalized % 3600) / 60)
    .toString()
    .padStart(2, "0");

  return `${hours}:${minutes}`;
}

function getRecordDuration(record: TimeRecord): number {
  const end = record.endTime ?? Math.floor(Date.now() / 1000);
  return Math.max(0, end - record.startTime);
}

function getRecordOverlapSeconds(
  record: TimeRecord,
  startTime: number,
  endTime: number,
): number {
  const recordEnd = record.endTime ?? Math.floor(Date.now() / 1000);
  const overlapStart = Math.max(record.startTime, startTime);
  const overlapEnd = Math.min(recordEnd, endTime);

  return Math.max(0, overlapEnd - overlapStart);
}

function formatDayLabel(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()} (${WEEKDAY_LABELS[date.getDay()]})`;
}

function createEmptyDaySummary(date: Date): DaySummary {
  const startTime = Math.floor(date.getTime() / 1000);

  return {
    date,
    startTime,
    endTime: startTime + DAY_IN_SECONDS,
    totalSeconds: 0,
    recordCount: 0,
  };
}

function getDateKey(date: Date): string {
  return `${date.getFullYear()}-${(date.getMonth() + 1)
    .toString()
    .padStart(2, "0")}-${date.getDate().toString().padStart(2, "0")}`;
}

function formatTimelineRowLabel(label: string): string {
  const normalized = label.trim();
  return normalized.length > 0 ? normalized : "Auto Record";
}

type AddForm = {
  startStr: string;
  endStr: string;
  categoryId: string;
  description: string;
};

function generateCsv(monthRecords: TimeRecord[]): string {
  const BOM = "﻿";
  const header = "作業日,開始時間,終了時間,作業時間";

  const completed = monthRecords
    .filter((r) => r.endTime !== null && r.endTime > r.startTime)
    .sort((a, b) => a.startTime - b.startTime);

  if (completed.length === 0) return BOM + header;

  // 分単位で連続しているレコードをまとめる
  const merged: Array<{ startTime: number; endTime: number }> = [];
  let current = {
    startTime: completed[0].startTime,
    endTime: completed[0].endTime!,
  };
  for (let i = 1; i < completed.length; i++) {
    const r = completed[i];
    if (Math.floor(current.endTime / 60) >= Math.floor(r.startTime / 60)) {
      current.endTime = Math.max(current.endTime, r.endTime!);
    } else {
      merged.push(current);
      current = { startTime: r.startTime, endTime: r.endTime! };
    }
  }
  merged.push(current);

  const rows = merged
    .filter(({ startTime, endTime }) => endTime - startTime > 15 * 60)
    .map(({ startTime, endTime }) => {
    const date = new Date(startTime * 1000);
    const dateStr = `${date.getFullYear()}年${(date.getMonth() + 1).toString().padStart(2, "0")}月${date.getDate().toString().padStart(2, "0")}日`;
    const start = formatTimestamp(startTime);
    const end = formatTimestamp(endTime);
    const durationSec = endTime - startTime;
    const hours = Math.floor(durationSec / 3600);
    const minutes = Math.floor((durationSec % 3600) / 60)
      .toString()
      .padStart(2, "0");
    return `${dateStr},${start},${end},${hours}:${minutes}`;
  });

  const totalSec = merged
    .filter(({ startTime, endTime }) => endTime - startTime > 15 * 60)
    .reduce((sum, { startTime, endTime }) => sum + (endTime - startTime), 0);
  const totalHours = Math.floor(totalSec / 3600);
  const totalMinutes = Math.floor((totalSec % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const totalRow = `合計,,,${totalHours}:${totalMinutes}`;

  return BOM + [header, ...rows, totalRow].join("\n");
}

function parseDatetimeLocal(str: string): number {
  const [datePart, timePart] = str.split("T");
  const [year, month, day] = datePart.split("-").map(Number);
  const [hours, minutes] = timePart.split(":").map(Number);

  return Math.floor(
    new Date(year, month - 1, day, hours, minutes, 0).getTime() / 1000,
  );
}

function toDatetimeLocal(timestamp: number): string {
  const date = new Date(timestamp * 1000);
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, "0");
  const day = date.getDate().toString().padStart(2, "0");
  const hours = date.getHours().toString().padStart(2, "0");
  const minutes = date.getMinutes().toString().padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function defaultStartForDate(date: Date): string {
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isToday) {
    now.setSeconds(0, 0);
    return toDatetimeLocal(Math.floor(now.getTime() / 1000));
  }

  const d = new Date(date);
  d.setHours(9, 0, 0, 0);
  return toDatetimeLocal(Math.floor(d.getTime() / 1000));
}

export default function RecordsPage() {
  const today = useMemo(() => startOfDay(new Date()), []);
  const [records, setRecords] = useState<TimeRecord[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeStartHour, setActiveStartHour] = useState(
    DEFAULT_ACTIVE_START_HOUR,
  );
  const [activeEndHour, setActiveEndHour] = useState(DEFAULT_ACTIVE_END_HOUR);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(today);
  const [visibleMonth, setVisibleMonth] = useState(
    new Date(today.getFullYear(), today.getMonth(), 1),
  );
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [recordToDelete, setRecordToDelete] = useState<TimeRecord | null>(null);
  const [deletingRecordId, setDeletingRecordId] = useState<number | null>(null);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [addForm, setAddForm] = useState<AddForm>({
    startStr: "",
    endStr: "",
    categoryId: "",
    description: "",
  });
  const [addSubmitting, setAddSubmitting] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);

        const [rows, settings, cats] = await Promise.all([
          listRecords(),
          loadSettings(),
          listCategories(),
        ]);

        if (!mounted) {
          return;
        }

        setRecords(rows);
        setActiveStartHour(settings.activeStartHour);
        setActiveEndHour(settings.activeEndHour);
        setCategories(cats);
      } catch (e) {
        if (!mounted) {
          return;
        }

        const message =
          e instanceof Error ? e.message : "Failed to load records.";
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

  // Reload when the window regains focus so records added outside the app (e.g. via MCP) appear.
  useEffect(() => {
    let mounted = true;
    let unlisten: (() => void) | undefined;

    void getCurrentWindow()
      .onFocusChanged(({ payload: focused }) => {
        if (!focused) {
          return;
        }

        listRecords()
          .then((rows) => {
            if (mounted) {
              setRecords(rows);
            }
          })
          .catch((e) => {
            if (mounted) {
              setError(
                e instanceof Error ? e.message : "Failed to load records.",
              );
            }
          });
      })
      .then((fn) => {
        if (mounted) {
          unlisten = fn;
        } else {
          fn();
        }
      });

    return () => {
      mounted = false;
      unlisten?.();
    };
  }, []);

  const handleConfirmDeleteRecord = async () => {
    if (!recordToDelete) return;
    try {
      setDeletingRecordId(recordToDelete.id);
      await deleteRecord(recordToDelete.id);
      setRecords((prev) => prev.filter((r) => r.id !== recordToDelete.id));
      setRecordToDelete(null);
    } catch (e) {
      console.error(e);
    } finally {
      setDeletingRecordId(null);
    }
  };

  const handleOpenAddDialog = () => {
    setAddForm({
      startStr: defaultStartForDate(selectedDate),
      endStr: "",
      categoryId: "",
      description: "",
    });
    setAddError(null);
    setAddDialogOpen(true);
  };

  const handleAddRecord = async () => {
    if (!addForm.startStr) {
      setAddError("Start time is required.");
      return;
    }

    trace(`Adding record: ${JSON.stringify(addForm)}`);

    const startTime = parseDatetimeLocal(addForm.startStr);
    const endTime = addForm.endStr
      ? parseDatetimeLocal(addForm.endStr)
      : Math.floor(Date.now() / 1000);

    if (endTime !== null && endTime <= startTime) {
      setAddError("End time must be after start time.");
      return;
    }

    try {
      setAddSubmitting(true);
      setAddError(null);
      const categoryId =
        addForm.categoryId && addForm.categoryId !== "none"
          ? Number(addForm.categoryId)
          : null;
      const record = await addManualRecord(
        startTime,
        endTime,
        categoryId,
        addForm.description,
      );
      setRecords((prev) =>
        [record, ...prev].sort((a, b) => b.startTime - a.startTime),
      );
      setAddDialogOpen(false);
    } catch (e) {
      setAddError(e instanceof Error ? e.message : "Failed to add record.");
    } finally {
      setAddSubmitting(false);
    }
  };

  const daySummaryMap = useMemo(() => {
    const map = new Map<string, DaySummaryWithRanges>();
    const now = Math.floor(Date.now() / 1000);

    for (const record of records) {
      const recordEnd = record.endTime ?? now;

      if (recordEnd <= record.startTime) {
        continue;
      }

      let cursor = startOfDay(new Date(record.startTime * 1000));
      const lastDate = startOfDay(new Date((recordEnd - 1) * 1000));

      while (cursor.getTime() <= lastDate.getTime()) {
        const summary = createEmptyDaySummary(cursor);
        const overlapStart = Math.max(record.startTime, summary.startTime);
        const overlapEnd = Math.min(recordEnd, summary.endTime);
        const overlap = Math.max(0, overlapEnd - overlapStart);

        if (overlap > 0) {
          const key = getDateKey(cursor);
          const existing = map.get(key);
          const range = { startTime: overlapStart, endTime: overlapEnd };

          if (existing) {
            existing.recordCount += 1;
            existing.ranges.push(range);
          } else {
            map.set(key, {
              ...summary,
              totalSeconds: 0,
              recordCount: 1,
              ranges: [range],
            });
          }
        }

        cursor = addDays(cursor, 1);
      }
    }

    return new Map<string, DaySummary>(
      [...map.entries()].map(([key, { ranges, ...summary }]) => [
        key,
        {
          ...summary,
          totalSeconds: getTotalCoveredSeconds(ranges),
        },
      ]),
    );
  }, [records]);

  const selectedDaySummary = useMemo<DaySummary>(() => {
    return (
      daySummaryMap.get(getDateKey(selectedDate)) ??
      createEmptyDaySummary(selectedDate)
    );
  }, [daySummaryMap, selectedDate]);

  const selectedDayActiveRange = useMemo(
    () =>
      createActiveRangeForDay(
        selectedDaySummary.startTime,
        activeStartHour,
        activeEndHour,
      ),
    [activeEndHour, activeStartHour, selectedDaySummary.startTime],
  );

  const selectedDayFilterEnd = Math.max(
    selectedDaySummary.endTime,
    selectedDayActiveRange.endTime,
  );

  const selectedDayRecords = useMemo(() => {
    return records.filter(
      (record) =>
        getRecordOverlapSeconds(
          record,
          selectedDaySummary.startTime,
          selectedDayFilterEnd,
        ) > 0,
    );
  }, [records, selectedDaySummary.startTime, selectedDayFilterEnd]);

  const selectedDayTimelineRows = useMemo<TimelineRow[]>(() => {
    const now = Math.floor(Date.now() / 1000);
    const timelineRange = createActiveRangeForDay(
      selectedDaySummary.startTime,
      activeStartHour,
      activeEndHour,
    );
    const timelineDuration = timelineRange.endTime - timelineRange.startTime;
    const autoRows = new Map<string, TimelineSegment[]>();
    const manualSegments: TimelineSegment[] = [];

    if (timelineDuration <= 0) {
      return [];
    }

    for (const record of selectedDayRecords) {
      const recordEnd = record.endTime ?? now;
      const overlapStart = Math.max(record.startTime, timelineRange.startTime);
      const overlapEnd = Math.min(recordEnd, timelineRange.endTime);

      if (overlapEnd <= overlapStart) {
        continue;
      }

      const startPercent =
        ((overlapStart - timelineRange.startTime) / timelineDuration) * 100;
      const endPercent =
        ((overlapEnd - timelineRange.startTime) / timelineDuration) * 100;

      const exePath = getFilename(record.processExecutablePath || "");
      const windowTitle = record.processWindowTitle;

      const label =
        (exePath && windowTitle && `${exePath} (${windowTitle})`) ||
        record.description ||
        "-";

      const segment: TimelineSegment = {
        id: record.id,
        startPercent,
        endPercent,
        color: record.categoryColor,
        startLabel: formatTimestamp(overlapStart),
        endLabel: record.endTime ? formatTimestamp(overlapEnd) : "Ongoing",
        durationLabel: formatDuration(overlapEnd - overlapStart),
        recordTypeLabel: record.isAuto ? "Auto" : "Manual",
        categoryLabel: record.categoryName || "-",
        descriptionLabel: label,
      };

      if (!record.isAuto) {
        manualSegments.push(segment);
        continue;
      }

      const autoRowLabel = formatTimelineRowLabel(label);
      const existing = autoRows.get(autoRowLabel);

      if (existing) {
        existing.push(segment);
      } else {
        autoRows.set(autoRowLabel, [segment]);
      }
    }

    const rows: TimelineRow[] = [...autoRows.entries()]
      .sort(([left], [right]) => left.localeCompare(right, "en"))
      .map(([label, segments]) => ({
        key: `auto-${label}`,
        label,
        segments: [...segments].sort(
          (left, right) => left.startPercent - right.startPercent,
        ),
      }));

    if (manualSegments.length > 0) {
      rows.push({
        key: "manual",
        label: "Manual",
        segments: [...manualSegments].sort(
          (left, right) => left.startPercent - right.startPercent,
        ),
      });
    }

    return rows;
  }, [
    activeEndHour,
    activeStartHour,
    selectedDayRecords,
    selectedDaySummary.startTime,
  ]);

  const selectedDayCategorySummaries = useMemo<CategorySummary[]>(() => {
    const map = new Map<string, CategorySummary>();

    for (const record of selectedDayRecords) {
      const categoryName = record.categoryName ?? UNCATEGORIZED_LABEL;
      const overlapSeconds = getRecordOverlapSeconds(
        record,
        selectedDaySummary.startTime,
        selectedDayFilterEnd,
      );

      if (overlapSeconds <= 0) {
        continue;
      }

      const existing = map.get(categoryName);
      if (existing) {
        existing.totalSeconds += overlapSeconds;
        existing.recordCount += 1;
        continue;
      }

      map.set(categoryName, {
        categoryName,
        totalSeconds: overlapSeconds,
        recordCount: 1,
      });
    }

    return [...map.values()].sort((left, right) =>
      left.categoryName.localeCompare(right.categoryName, "en"),
    );
  }, [selectedDayRecords, selectedDaySummary.startTime, selectedDayFilterEnd]);

  const moveToToday = () => {
    setSelectedDate(today);
    setVisibleMonth(new Date(today.getFullYear(), today.getMonth(), 1));
  };

  const handleExport = async () => {
    const year = visibleMonth.getFullYear();
    const month = visibleMonth.getMonth();
    const monthStart = new Date(year, month, 1).getTime() / 1000;
    const monthEnd = new Date(year, month + 1, 1).getTime() / 1000;
    const monthRecords = records.filter(
      (r) => r.startTime >= monthStart && r.startTime < monthEnd,
    );
    const csv = generateCsv(monthRecords);
    const defaultName = `records_${year}_${(month + 1).toString().padStart(2, "0")}.csv`;
    await invoke("export_csv", { content: csv, defaultName });
  };

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Records</h1>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void handleExport()}>
              Export
            </Button>
            <Button onClick={handleOpenAddDialog}>Add record</Button>
          </div>
        </div>
      </header>

      {loading && <p className="text-sm text-muted-foreground">Loading...</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {!loading && !error && (
        <div className="flex gap-6">
          <div className="space-y-3">
            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline">
                  {formatDayLabel(selectedDaySummary.date)}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-4">
                <PopoverHeader>
                  <PopoverTitle>Select Date</PopoverTitle>
                </PopoverHeader>

                <div className="flex justify-end">
                  <Button variant="outline" size="sm" onClick={moveToToday}>
                    Today
                  </Button>
                </div>

                <div className="w-fit rounded-lg border">
                  <Calendar
                    mode="single"
                    selected={selectedDate}
                    onSelect={(date) => {
                      if (!date) {
                        return;
                      }

                      setSelectedDate(startOfDay(date));
                      setCalendarOpen(false);
                    }}
                    month={visibleMonth}
                    onMonthChange={(date) => {
                      setVisibleMonth(
                        new Date(date.getFullYear(), date.getMonth(), 1),
                      );
                    }}
                    captionLayout="dropdown"
                    className="[--cell-size:--spacing(10)] md:[--cell-size:--spacing(12)]"
                    formatters={{
                      formatMonthDropdown: (date) =>
                        date.toLocaleString("en-US", { month: "long" }),
                    }}
                    components={{
                      DayButton: ({ children, day, modifiers, ...props }) => {
                        const summary = daySummaryMap.get(getDateKey(day.date));

                        return (
                          <CalendarDayButton
                            day={day}
                            modifiers={modifiers}
                            {...props}
                          >
                            {children}
                            {!modifiers.outside && (
                              <span>
                                {summary?.totalSeconds
                                  ? formatDuration(summary.totalSeconds)
                                  : "-"}
                              </span>
                            )}
                          </CalendarDayButton>
                        );
                      },
                    }}
                  />
                </div>
              </PopoverContent>
            </Popover>
          </div>

          <section className="space-y-4">
            <header>
              <h2 className="text-lg font-semibold">
                {formatDayLabel(selectedDaySummary.date)} Records
              </h2>
              <p className="text-sm text-muted-foreground">
                Total work time:{" "}
                {formatDuration(selectedDaySummary.totalSeconds)}
              </p>
            </header>

            <section className="space-y-2">
              <h3 className="text-sm font-medium">Daily Timeline</h3>
              <p className="text-xs text-muted-foreground">
                Display hours: {formatActiveHourLabel(activeStartHour)} -{" "}
                {formatActiveHourLabel(activeEndHour)}
              </p>
              {selectedDayTimelineRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No records to display in this day's timeline.
                </p>
              ) : (
                <RecordTimeline
                  rows={selectedDayTimelineRows}
                  startHour={activeStartHour}
                  endHour={
                    activeStartHour > activeEndHour
                      ? activeEndHour + 24
                      : activeEndHour
                  }
                />
              )}
            </section>

            {selectedDayCategorySummaries.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-medium">By Category</h3>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full border-collapse text-sm">
                    <thead className="bg-muted/40 text-left">
                      <tr>
                        <th className="px-3 py-2">Category</th>
                        <th className="px-3 py-2">Records</th>
                        <th className="px-3 py-2">Duration</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedDayCategorySummaries.map((summary) => (
                        <tr key={summary.categoryName} className="border-t">
                          <td className="px-3 py-2">{summary.categoryName}</td>
                          <td className="px-3 py-2">{summary.recordCount}</td>
                          <td className="px-3 py-2">
                            {formatDuration(summary.totalSeconds)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {selectedDayRecords.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No records for this day.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full border-collapse text-sm">
                  <thead className="bg-muted/40 text-left">
                    <tr>
                      <th className="px-3 py-2">Start</th>
                      <th className="px-3 py-2">End</th>
                      <th className="px-3 py-2">Duration</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Description</th>
                      <th className="px-3 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedDayRecords.map((record) => (
                      <tr key={record.id} className="border-t">
                        <td className="px-3 py-2">
                          {formatTimestamp(record.startTime)}
                        </td>
                        <td className="px-3 py-2">
                          {record.endTime
                            ? formatTimestamp(record.endTime)
                            : "Ongoing"}
                        </td>
                        <td className="px-3 py-2">
                          {formatDuration(getRecordDuration(record))}
                        </td>
                        <td className="px-3 py-2">
                          {record.isAuto ? "Auto" : "Manual"}
                        </td>
                        <td className="px-3 py-2">
                          {record.categoryName || "-"}
                        </td>
                        <td className="px-3 py-2">
                          {record.description || "-"}
                        </td>
                        <td className="px-3 py-2">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-destructive"
                            disabled={deletingRecordId === record.id}
                            onClick={() => setRecordToDelete(record)}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add record</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <Field>
              <FieldTitle>Start</FieldTitle>
              <Input
                type="datetime-local"
                value={addForm.startStr}
                onChange={(e) =>
                  setAddForm((prev) => ({ ...prev, startStr: e.target.value }))
                }
              />
            </Field>
            <Field>
              <FieldTitle>End</FieldTitle>
              <Input
                type="datetime-local"
                value={addForm.endStr}
                onChange={(e) =>
                  setAddForm((prev) => ({ ...prev, endStr: e.target.value }))
                }
              />
            </Field>
            <Field>
              <FieldTitle>Category</FieldTitle>
              <Select
                value={addForm.categoryId}
                onValueChange={(value) =>
                  setAddForm((prev) => ({ ...prev, categoryId: value }))
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={String(cat.id)}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldTitle>Description</FieldTitle>
              <Input
                type="text"
                placeholder="Optional"
                value={addForm.description}
                onChange={(e) =>
                  setAddForm((prev) => ({
                    ...prev,
                    description: e.target.value,
                  }))
                }
              />
            </Field>
            {addError && <p className="text-sm text-destructive">{addError}</p>}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setAddDialogOpen(false)}
              disabled={addSubmitting}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void handleAddRecord()}
              disabled={addSubmitting}
            >
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={recordToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setRecordToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this record?</AlertDialogTitle>
            <AlertDialogDescription>
              {recordToDelete
                ? `Delete record from ${formatTimestamp(recordToDelete.startTime)}.`
                : "This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingRecordId !== null}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => void handleConfirmDeleteRecord()}
              disabled={recordToDelete === null || deletingRecordId !== null}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
