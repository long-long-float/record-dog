// 0 = Sunday, 2 = Tuesday
export const WEEK_STARTS_ON = 2;

const DAYS_IN_WEEK = 7;

export function getWeekDays(
  date: Date,
  weekStartsOn: number = WEEK_STARTS_ON,
): Date[] {
  const offset = (date.getDay() - weekStartsOn + DAYS_IN_WEEK) % DAYS_IN_WEEK;

  return Array.from({ length: DAYS_IN_WEEK }, (_, index) => {
    const day = new Date(date);
    day.setDate(date.getDate() - offset + index);
    day.setHours(0, 0, 0, 0);
    return day;
  });
}
