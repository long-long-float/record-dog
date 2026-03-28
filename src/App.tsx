import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TimeRecord } from "@/lib/types";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";
import { useRecorder } from "./routes/recorder";

const LCD_LABEL_WIDTH = 18;
const LCD_LABEL_SHADOW = "X".repeat(LCD_LABEL_WIDTH);
const LCD_EMPTY_LABEL = "-".repeat(LCD_LABEL_WIDTH);

function formatRecordTime(timestamp: number): string {
  const date = new Date(timestamp * 1000);
  return `${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}:${date.getSeconds().toString().padStart(2, "0")}`;
}

function formatElapsedTime(
  startTimestamp: number,
  currentTimestamp: number,
): string {
  const elapsedSeconds = Math.max(0, currentTimestamp - startTimestamp);
  const hh = Math.floor(elapsedSeconds / 3600)
    .toString()
    .padStart(2, "0");
  const mm = Math.floor((elapsedSeconds % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const ss = Math.floor(elapsedSeconds % 60)
    .toString()
    .padStart(2, "0");

  return `${hh}:${mm}:${ss}`;
}

function getRecordDisplayName(record: TimeRecord): string {
  if (!record.description) {
    return record.isAuto ? "AUTO" : "MANUAL";
  }

  const descriptionWithoutWindowTitle = record.description.split(" (")[0];
  const processPath = descriptionWithoutWindowTitle || record.description;
  const processName = processPath.split(/[/\\]/).pop();
  return processName || processPath;
}

function formatLcdLabel(text: string, displayCount: number): string {
  if (text.length <= LCD_LABEL_WIDTH) {
    return text.padEnd(LCD_LABEL_WIDTH, " ");
  }

  const start = displayCount % (text.length + 1);
  return `${text} ${text}`.slice(start, start + LCD_LABEL_WIDTH);
}

export default function App() {
  const [description, setDescription] = useState("");
  const {
    activeRecords,
    runningProcesses,
    displayCount,
    loading,
    error,
    handleManualStart,
    handleManualStop,
  } = useRecorder();
  const hasManualRecord = activeRecords.some((record) => !record.isAuto);
  const hasAutoRecord = activeRecords.some((record) => record.isAuto);
  const currentTimestamp = Math.floor(Date.now() / 1000);

  return (
    <section className="space-y-6">
      {loading && (
        <p className="text-sm text-muted-foreground">読み込み中...</p>
      )}

      {!loading && (
          <>
            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button
              className="w-full"
              variant="destructive"
              onClick={() => void handleManualStart(description)}
            >
              記録開始
            </Button>

            <div className="flex gap-4 bg-background-counter rounded-lg border border-black p-2">
              <div className="flex-2">
                <div>
                  <LcdText text="Ready" enabled={activeRecords.length === 0} />
                  <LcdText text="Recording..." enabled={hasManualRecord} />
                  <LcdText text="AutoRecording..." enabled={hasAutoRecord} />
                </div>
              </div>
              <div className="flex-8 space-y-2">
                {activeRecords.length === 0 ? (
                  <ActiveRecordLcd
                    title="No Active Record"
                    label={LCD_EMPTY_LABEL}
                    elapsedTime="00:00:00"
                  />
                ) : (
                  activeRecords.map((record) => (
                    <ActiveRecordLcd
                      key={record.id}
                      title={record.isAuto ? "Running Process" : "Manual Record"}
                      label={formatLcdLabel(
                        getRecordDisplayName(record),
                        displayCount,
                      )}
                      elapsedTime={formatElapsedTime(
                        record.startTime,
                        currentTimestamp,
                      )}
                    />
                  ))
                )}
               </div>
            </div>

            {activeRecords.length > 0 && (
              <div className="space-y-1">
                <p className="text-sm font-medium">進行中の記録</p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>開始</TableHead>
                      <TableHead>種別</TableHead>
                      <TableHead>説明</TableHead>
                      <TableHead>操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {activeRecords.map((record) => (
                      <TableRow key={record.id}>
                        <TableCell>{formatRecordTime(record.startTime)}</TableCell>
                        <TableCell>{record.isAuto ? "自動" : "手動"}</TableCell>
                        <TableCell>{record.description || "-"}</TableCell>
                        <TableCell>
                          {record.isAuto ? (
                            <Button variant="outline" size="sm" disabled={true}>
                              実行中のプロセスを終了
                            </Button>
                          ) : (
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => void handleManualStop(record.id)}
                            >
                              記録終了
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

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
                      <TableRow
                        key={`${proc.executablePath}:${proc.windowTitle ?? ""}`}
                      >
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

function ActiveRecordLcd({
  title,
  label,
  elapsedTime,
}: {
  title: string;
  label: string;
  elapsedTime: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded border border-black/30 px-3 py-2">
      <div>
        <LcdText text={title} enabled={true} />
        <div className="relative inline-block">
          <p className="text-3xl font-semibold font-dseg text-off-counter translate-x-[2px] translate-y-[2px]">
            {LCD_LABEL_SHADOW}
          </p>
          <p className="absolute inset-0 text-3xl font-semibold font-dseg">
            {label}
          </p>
        </div>
      </div>
      <div className="relative inline-block">
        <p className="text-5xl font-semibold font-dseg text-off-counter translate-x-[2px] translate-y-[2px]">
          88:88:88
        </p>
        <p className="absolute inset-0 text-5xl font-semibold font-dseg">
          {elapsedTime}
        </p>
      </div>
    </div>
  );
}
