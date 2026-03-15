import { useEffect, useState } from "react";
import { listProcessConfigs } from "@/lib/db";
import type { ProcessConfigListItem } from "@/lib/types";

export default function ProcessConfigsPage() {
  const [configs, setConfigs] = useState<ProcessConfigListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <section className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">プロセス設定一覧</h1>
        <p className="text-sm text-muted-foreground">
          process_configに保存されている検索文字列を表示します。
        </p>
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
