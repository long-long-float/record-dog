export const DEFAULT_ACTIVE_START_HOUR = 0;
export const DEFAULT_ACTIVE_END_HOUR = 24;
const MIN_ACTIVE_HOUR = 0;
const MAX_ACTIVE_HOUR = 24;

export type ActiveHours = {
  activeStartHour: number;
  activeEndHour: number;
};

function clampActiveHour(value: number): number {
  return Math.min(Math.max(value, MIN_ACTIVE_HOUR), MAX_ACTIVE_HOUR);
}

export function isValidActiveHours(
  activeStartHour: number,
  activeEndHour: number,
): boolean {
  return (
    Number.isInteger(activeStartHour) &&
    Number.isInteger(activeEndHour) &&
    activeStartHour >= MIN_ACTIVE_HOUR &&
    activeEndHour <= MAX_ACTIVE_HOUR &&
    activeStartHour !== activeEndHour
  );
}

export function normalizeActiveHours(
  activeStartHour: number,
  activeEndHour: number,
): ActiveHours {
  const normalizedStartHour = clampActiveHour(activeStartHour);
  const normalizedEndHour = clampActiveHour(activeEndHour);

  if (isValidActiveHours(normalizedStartHour, normalizedEndHour)) {
    return {
      activeStartHour: normalizedStartHour,
      activeEndHour: normalizedEndHour,
    };
  }

  return {
    activeStartHour: DEFAULT_ACTIVE_START_HOUR,
    activeEndHour: DEFAULT_ACTIVE_END_HOUR,
  };
}

export function formatActiveHourLabel(hour: number): string {
  const normalized = hour > 24 ? hour % 24 : hour;
  return `${normalized.toString().padStart(2, "0")}:00`;
}

export function createActiveRangeForDay(
  dayStartTime: number,
  activeStartHour: number,
  activeEndHour: number,
): { startTime: number; endTime: number } {
  const normalized = normalizeActiveHours(activeStartHour, activeEndHour);
  const effectiveEndHour =
    normalized.activeStartHour > normalized.activeEndHour
      ? 24 + normalized.activeEndHour
      : normalized.activeEndHour;

  return {
    startTime: dayStartTime + normalized.activeStartHour * 60 * 60,
    endTime: dayStartTime + effectiveEndHour * 60 * 60,
  };
}
