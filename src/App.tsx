import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";
import { useRecorder } from "./routes/recorder";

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

export default function App() {
  const [description, setDescription] = useState("");
  const {
    activeRecords,
    runningProcesses,
    displayCount,
    countToShow,
    loading,
    error,
    handleManualStart,
    handleManualStop,
  } = useRecorder();
  const hasManualRecord = activeRecords.some((record) => !record.isAuto);
  const hasAutoRecord = activeRecords.some((record) => record.isAuto);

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

            <div className="flex bg-background-counter rounded-lg border border-black p-2">
              <div className="flex-5">
                <div>
                  <LcdText text="Ready" enabled={activeRecords.length === 0} />
                  <LcdText text="Recording..." enabled={hasManualRecord} />
                  <LcdText text="AutoRecording..." enabled={hasAutoRecord} />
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

            {activeRecords.length > 0 && (
              <div className="space-y-1">
                <p className="text-sm font-medium">進行中の記録</p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>開始</TableHead>
                      <TableHead>時間</TableHead>
                      <TableHead>種別</TableHead>
                      <TableHead>説明</TableHead>
                      <TableHead>操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {activeRecords.map((record) => (
                      <TableRow key={record.id}>
                        <TableCell>{formatRecordTime(record.startTime)}</TableCell>
                        <TableCell>
                          {formatElapsedTime(record.startTime, currentTimestamp)}
                        </TableCell>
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
