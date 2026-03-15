import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  loadSettings,
  setAutoStartEnabled,
  setAutoTrackEnabled,
} from "@/lib/settings";

export default function OptionsPage() {
  const [autoStartEnabled, setAutoStart] = useState(false);
  const [autoTrackEnabled, setAutoTrack] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);

        const [settings, autoStartCurrent] = await Promise.all([
          loadSettings(),
          isEnabled(),
        ]);

        if (!mounted) {
          return;
        }

        setAutoStart(autoStartCurrent || settings.autoStartEnabled);
        setAutoTrack(settings.autoTrackEnabled);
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

  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">オプション</h1>
        <p className="text-sm text-muted-foreground">
          自動起動と自動打刻の有効/無効を設定できます。
        </p>
      </header>

      {loading && (
        <p className="text-sm text-muted-foreground">読み込み中...</p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {!loading && (
        <div className="max-w-lg space-y-4 rounded-lg border p-4">
          <label
            htmlFor="option-autostart"
            className="flex items-center justify-between gap-4"
          >
            <span className="text-sm font-medium">自動起動を有効にする</span>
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
            有効化時はアプリ自動起動と自動打刻有効化を同時に設定します。
          </p>

          <label
            htmlFor="option-autotrack"
            className="flex items-center justify-between gap-4"
          >
            <span className="text-sm font-medium">自動打刻を有効にする</span>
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
        </div>
      )}
    </section>
  );
}
