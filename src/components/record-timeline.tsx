import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatActiveHourLabel } from "@/lib/active-hours";
import { getCategoryColor } from "@/lib/category-color";

export type TimelineSegment = {
  id: number;
  startPercent: number;
  endPercent: number;
  color: string | null;
  startLabel: string;
  endLabel: string;
  durationLabel: string;
  recordTypeLabel: string;
  categoryLabel: string;
  descriptionLabel: string;
};

export type TimelineRow = {
  key: string;
  label: string;
  segments: TimelineSegment[];
};

type RecordTimelineProps = {
  rows: TimelineRow[];
  startHour: number;
  endHour: number;
};

function getHourMarkers(startHour: number, endHour: number): number[] {
  return Array.from(
    // Don't include end hour as a marker since it's the end boundary
    { length: Math.max(0, endHour - startHour) },
    (_, index) => startHour + index,
  );
}

export function RecordTimeline({
  rows,
  startHour,
  endHour,
}: RecordTimelineProps) {
  const hourMarkers = getHourMarkers(startHour, endHour);
  const totalHours = endHour - startHour;

  return (
    <div className="overflow-x-auto rounded-lg border">
      <div className="min-w-[920px]">
        <div className="grid grid-cols-[9rem_1fr] border-b bg-muted/40">
          <div className="border-r px-3 py-2 text-xs font-medium text-muted-foreground"></div>
          <div className="relative h-10">
            {hourMarkers.map((hour) => {
              const leftPercent = ((hour - startHour) / totalHours) * 100;
              return (
                <div
                  key={hour}
                  className="absolute top-0 h-full"
                  style={{ left: `${leftPercent}%` }}
                >
                  <div className="h-full border-l border-border/70" />
                  <span className="absolute left-1 top-1 text-[10px] text-muted-foreground">
                    {formatActiveHourLabel(hour)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {rows.map((row) => (
          <div
            key={row.key}
            className="grid grid-cols-[9rem_1fr] border-t first:border-t-0"
          >
            <div className="border-r bg-muted/20 px-3 py-3 text-sm font-medium">
              {row.label}
            </div>
            <div className="relative h-14">
              {hourMarkers.map((hour) => {
                const leftPercent = ((hour - startHour) / totalHours) * 100;
                return (
                  <div
                    key={`${row.key}-${hour}`}
                    className="pointer-events-none absolute top-0 h-full border-l border-border/60"
                    style={{ left: `${leftPercent}%` }}
                  />
                );
              })}

              {row.segments.map((segment) => {
                const rightPercent = Math.max(0, 100 - segment.endPercent);
                return (
                  <Tooltip key={segment.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        className="absolute top-1/2 h-8 min-w-[6px] -translate-y-1/2 rounded ring-offset-background transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        style={{
                          backgroundColor: getCategoryColor(segment.color),
                          left: `${segment.startPercent}%`,
                          right: `${rightPercent}%`,
                        }}
                        aria-label={`${segment.descriptionLabel} ${segment.startLabel}-${segment.endLabel}`}
                      />
                    </TooltipTrigger>
                    <TooltipContent
                      side="top"
                      sideOffset={6}
                      className="max-w-sm"
                    >
                      <div className="space-y-1 text-xs">
                        <p>{segment.descriptionLabel}</p>
                        <p>
                          {segment.startLabel} - {segment.endLabel}
                        </p>
                        <p>Duration: {segment.durationLabel}</p>
                        <p>Type: {segment.recordTypeLabel}</p>
                        <p>Category: {segment.categoryLabel}</p>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
