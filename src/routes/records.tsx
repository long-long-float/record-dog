import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { listRecords } from "@/lib/db";
import type { TimeRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

const DAY_IN_SECONDS = 24 * 60 * 60;
const DAY_IN_MILLISECONDS = DAY_IN_SECONDS * 1000;
const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];
const MAX_WEEK_DAY_INDEX = 6;

type DaySummary = {
  date: Date;
  startTime: number;
  endTime: number;
  totalSeconds: number;
  recordCount: number;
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

function startOfWeek(date: Date): Date {
  const dayStart = startOfDay(date);
  const offsetFromMonday =
    dayStart.getDay() === 0 ? MAX_WEEK_DAY_INDEX : dayStart.getDay() - 1;
  return addDays(dayStart, -offsetFromMonday);
}

function isSameDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

function formatTimestamp(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleString();
}

function formatDuration(seconds: number): string {
  const normalized = Math.max(0, seconds);
  const hours = Math.floor(normalized / 3600)
    .toString()
    .padStart(2, "0");
  const minutes = Math.floor((normalized % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const secs = Math.floor(normalized % 60)
    .toString()
    .padStart(2, "0");

  return `${hours}:${minutes}:${secs}`;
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

function formatWeekLabel(weekStart: Date): string {
  const weekEnd = addDays(weekStart, MAX_WEEK_DAY_INDEX);
  const formatter = new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });

  return `${formatter.format(weekStart)} - ${formatter.format(weekEnd)}`;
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

function getCalendarDayDifference(date: Date, baseDate: Date): number {
  const dateUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const baseDateUtc = Date.UTC(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
  );

  return Math.floor((dateUtc - baseDateUtc) / DAY_IN_MILLISECONDS);
}

function getWeekDayIndex(date: Date): number {
  return getCalendarDayDifference(date, startOfWeek(date));
}

export default function RecordsPage() {
  const today = useMemo(() => startOfDay(new Date()), []);
  const currentWeekStart = useMemo(() => startOfWeek(today), [today]);
  const [records, setRecords] = useState<TimeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState(currentWeekStart);
  const [selectedDate, setSelectedDate] = useState(today);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);

        const rows = await listRecords();

        if (!mounted) {
          return;
        }

        setRecords(rows);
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

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)),
    [weekStart],
  );

  const daySummaries = useMemo<DaySummary[]>(() => {
    return weekDays.map((date) => {
      const emptySummary = createEmptyDaySummary(date);
      let totalSeconds = 0;
      let recordCount = 0;

      for (const record of records) {
        const overlap = getRecordOverlapSeconds(
          record,
          emptySummary.startTime,
          emptySummary.endTime,
        );

        if (overlap > 0) {
          totalSeconds += overlap;
          recordCount += 1;
        }
      }

      return {
        ...emptySummary,
        totalSeconds,
        recordCount,
      };
    });
  }, [records, weekDays]);

  const selectedDaySummary = useMemo<DaySummary>(() => {
    return (
      daySummaries.find((summary) => isSameDay(summary.date, selectedDate)) ??
      daySummaries[0] ??
      createEmptyDaySummary(weekStart)
    );
  }, [daySummaries, selectedDate, weekStart]);

  const selectedDayRecords = useMemo(() => {
    return records.filter(
      (record) =>
        getRecordOverlapSeconds(
          record,
          selectedDaySummary.startTime,
          selectedDaySummary.endTime,
        ) > 0,
    );
  }, [records, selectedDaySummary]);

  const moveWeek = (offsetWeeks: number) => {
    const nextWeekStart = addDays(weekStart, offsetWeeks * 7);
    const selectedOffset = getWeekDayIndex(selectedDate);
    const normalizedOffset = Math.min(
      MAX_WEEK_DAY_INDEX,
      Math.max(0, selectedOffset),
    );

    setWeekStart(nextWeekStart);
    setSelectedDate(addDays(nextWeekStart, normalizedOffset));
  };

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">記録一覧</h1>
          <p className="text-sm text-muted-foreground">
            1週間ごとの合計作業時間を表示しています。日付を押すと、その日の記録を確認できます。
          </p>
        </div>

        <div className="flex items-center gap-2 self-start lg:self-auto">
          <Button variant="outline" size="sm" onClick={() => moveWeek(-1)}>
            前の週
          </Button>
          <p className="w-52 text-center text-sm text-muted-foreground">
            {formatWeekLabel(weekStart)}
          </p>
          <Button variant="outline" size="sm" onClick={() => moveWeek(1)}>
            次の週
          </Button>
        </div>
      </header>

      {loading && (
        <p className="text-sm text-muted-foreground">読み込み中...</p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {!loading && !error && (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
            {daySummaries.map((summary) => {
              const isSelected = isSameDay(summary.date, selectedDate);

              return (
                <button
                  type="button"
                  key={summary.startTime}
                  className={cn(
                    "rounded-lg border p-4 text-left transition-colors hover:bg-muted/50",
                    isSelected && "border-primary bg-primary/5",
                  )}
                  onClick={() => setSelectedDate(summary.date)}
                >
                  <p className="text-sm font-medium">
                    {formatDayLabel(summary.date)}
                  </p>
                  <p className="mt-2 text-lg font-semibold">
                    {formatDuration(summary.totalSeconds)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {summary.recordCount > 0
                      ? `${summary.recordCount}件の記録`
                      : "記録はありません"}
                  </p>
                </button>
              );
            })}
          </div>

          <section className="space-y-4">
            <header>
              <h2 className="text-lg font-semibold">
                {formatDayLabel(selectedDaySummary.date)} の記録
              </h2>
              <p className="text-sm text-muted-foreground">
                合計作業時間: {formatDuration(selectedDaySummary.totalSeconds)}
              </p>
            </header>

            {selectedDayRecords.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                この日の記録はありません。
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full border-collapse text-sm">
                  <thead className="bg-muted/40 text-left">
                    <tr>
                      <th className="px-3 py-2">開始</th>
                      <th className="px-3 py-2">終了</th>
                      <th className="px-3 py-2">作業時間</th>
                      <th className="px-3 py-2">記録種別</th>
                      <th className="px-3 py-2">説明</th>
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
                            : "進行中"}
                        </td>
                        <td className="px-3 py-2">
                          {formatDuration(getRecordDuration(record))}
                        </td>
                        <td className="px-3 py-2">
                          {record.isAuto ? "自動" : "手動"}
                        </td>
                        <td className="px-3 py-2">
                          {record.description || "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </section>
  );
}
