import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ContextType, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getActiveRecord,
  getProcessConfig,
  startRecord,
  stopActiveRecord,
} from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import type { ProcessConfigItem, TimeRecord } from "@/lib/types";
import { Table, TableBody, TableCell, TableRow } from "./components/ui/table";
import { useRecorder } from "./routes/recorder";

export default function App() {
  const [description, setDescription] = useState("");
  const {
    activeRecord,
    elapsed,
    autoTrackEnabled,
    runningProcesses,
    displayCount,
    countToShow,
    loading,
    error,
    handleManualStart,
    handleManualStop,
  } = useRecorder();

  const runningProcessNameForLcd = useMemo(() => {
    const runningProcessName =
      runningProcesses[0]?.executablePath
        .split(/[/\\]/)
        ?.pop()
        ?.replace(/ /g, "!") || "-";

    if (runningProcessName.length <= 5) {
      return runningProcessName.padStart(5, "!");
    } else {
      const start = displayCount % (runningProcessName.length + 1); // including a separator;
      return `${runningProcessName}!${runningProcessName}`.slice(
        start,
        start + 5,
      );
    }
  }, [displayCount, runningProcesses]);

  return (
    <section className="space-y-6">
      {loading && (
        <p className="text-sm text-muted-foreground">読み込み中...</p>
      )}

      {!loading && (
        <>
          {error && <p className="text-sm text-destructive">{error}</p>}

          {!activeRecord ? (
            <Button
              className="w-full"
              variant="destructive"
              onClick={() => void handleManualStart(description)}
            >
              記録開始
            </Button>
          ) : activeRecord.isAuto ? (
            <Button className="w-full" variant="destructive" disabled={true}>
              記録終了するには、実行中のプロセスを終了してください
            </Button>
          ) : (
            <Button
              className="w-full"
              variant="destructive"
              onClick={() => void handleManualStop()}
            >
              記録終了
            </Button>
          )}

          <div className="flex bg-background-counter rounded-lg border border-black p-2">
            <div className="flex-5">
              <div>
                <LcdText text="Ready" enabled={!activeRecord} />
                <LcdText
                  text="Recording..."
                  enabled={!!activeRecord && !activeRecord.isAuto}
                />
                <LcdText
                  text="AutoRecording..."
                  enabled={!!activeRecord && activeRecord.isAuto}
                />
              </div>
            </div>
            <div className="grow-5 flex items-center justify-center flex-col">
              <div className="relative inline-block">
                <p className="text-6xl font-semibold font-dseg text-off-counter translate-x-[2px] translate-y-[2px]">
                  88:88:88
                </p>
                <p className="absolute inset-0 text-6xl font-semibold font-dseg">
                  {countToShow}
                </p>
              </div>
            </div>
            <div className="flex-5">
              <LcdText text="Running Process" enabled={true} />
              <div className="relative inline-block">
                <p className="text-3xl font-semibold font-dseg text-off-counter translate-x-[2px] translate-y-[2px]">
                  88888
                </p>
                <p className="absolute inset-0 text-3xl font-semibold font-dseg">
                  {runningProcessNameForLcd}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="task-description" className="text-sm font-medium">
              タスク説明
            </label>
            <Input
              id="task-description"
              value={description}
              onChange={(event) => {
                setDescription(event.currentTarget.value);
              }}
              placeholder="例: 仕様書の作成"
            />
          </div>

          {runningProcesses.length > 0 && (
            <div className="space-y-1">
              <p className="text-sm font-medium">実行中のプロセス</p>
              <Table>
                <TableBody>
                  {runningProcesses.map((proc) => (
                    <TableRow key={proc.executablePath}>
                      <TableCell>{proc.executablePath}</TableCell>
                      <TableCell>{proc.windowTitle}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function LcdText({ text, enabled }: { text: string; enabled: boolean }) {
  return (
    <div>
      <div className="relative inline-block">
        <p className="text-sm text-off-counter translate-x-[2px] translate-y-[2px]">
          {text}
        </p>
        {enabled && <p className="absolute inset-0 text-sm">{text}</p>}
      </div>
    </div>
  );
}
