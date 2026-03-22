import { useEffect, useState } from "react";
import { listRecords } from "@/lib/db";
import type { TimeRecord } from "@/lib/types";

function formatTimestamp(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleString();
}

function formatDuration(startTime: number, endTime: number | null): string {
  const end = endTime ?? Math.floor(Date.now() / 1000);
  const seconds = Math.max(0, end - startTime);
  const hours = Math.floor(seconds / 3600)
    .toString()
    .padStart(2, "0");
  const minutes = Math.floor((seconds % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const secs = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");

  return `${hours}:${minutes}:${secs}`;
}

export default function RecordsPage() {
  const [records, setRecords] = useState<TimeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <section className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">記録一覧</h1>
        <p className="text-sm text-muted-foreground">
          開始時刻の新しい順で表示しています。
        </p>
      </header>

      {loading && (
        <p className="text-sm text-muted-foreground">読み込み中...</p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {!loading && !error && records.length === 0 && (
        <p className="text-sm text-muted-foreground">
          まだ打刻記録はありません。
        </p>
      )}

      {!loading && !error && records.length > 0 && (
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
              {records.map((record) => (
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
                    {formatDuration(record.startTime, record.endTime)}
                  </td>
                  <td className="px-3 py-2">
                    {record.isAuto ? "自動" : "手動"}
                  </td>
                  <td className="px-3 py-2">{record.description || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
