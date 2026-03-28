import { invoke } from "@tauri-apps/api/core";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { useEffect, useState } from "react";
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
  loadSettings,
  setAutoStartEnabled,
  setAutoTrackEnabled,
} from "@/lib/settings";

const LICENSE_LOAD_ERROR_MESSAGE = "ライセンス情報の読み込みに失敗しました。";

export default function OptionsPage() {
  const [autoStartEnabled, setAutoStart] = useState(false);
  const [autoTrackEnabled, setAutoTrack] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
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
          : "ログディレクトリを開く際にエラーが発生しました。";
      setError(message);
      console.error("Failed to open log directory:", e);
    }
  };

  return (
    <section className="space-y-5">
      <header>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">オプション</h1>
            <p className="text-sm text-muted-foreground">
              自動起動と自動打刻の有効/無効を設定できます。
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => {
                void handleOpenLogDirectory();
              }}
            >
              ログディレクトリを開く
            </Button>

            <Dialog
              open={isLicenseDialogOpen}
              onOpenChange={handleLicenseDialogOpenChange}
            >
              <DialogTrigger asChild>
                <Button variant="outline">ライセンス</Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-3xl">
                <DialogHeader>
                  <DialogTitle>ライセンス</DialogTitle>
                </DialogHeader>

                <div className="max-h-[70vh] overflow-y-auto rounded-md border bg-muted/20 p-3 font-mono text-xs">
                  {licenseLoading && (
                    <p className="font-sans text-sm text-muted-foreground">
                      読み込み中...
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
