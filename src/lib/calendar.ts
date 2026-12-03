import {
  eachDayOfInterval,
  endOfWeek,
  format,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";

export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type CalendarDay = {
  date: string; // 'YYYY-MM-DD'
  dayOfMonth: number;
  inMonth: boolean;
};

export function isMonthKey(value: string | undefined): value is string {
  return Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));
}

/**
 * Days for the month's grid, padded to whole Monday-start weeks so every row has
 * seven cells.
 */
export function buildMonthGrid(monthKey: string): CalendarDay[] {
  const first = startOfMonth(parseISO(`${monthKey}-01`));
  const gridStart = startOfWeek(first, { weekStartsOn: 1 });
  const gridEnd = endOfWeek(new Date(first.getFullYear(), first.getMonth() + 1, 0), {
    weekStartsOn: 1,
  });

  return eachDayOfInterval({ start: gridStart, end: gridEnd }).map((day) => ({
    date: format(day, "yyyy-MM-dd"),
    dayOfMonth: day.getDate(),
    inMonth:
      day.getMonth() === first.getMonth() && day.getFullYear() === first.getFullYear(),
  }));
}

export function chunkIntoWeeks(days: CalendarDay[]): CalendarDay[][] {
  const weeks: CalendarDay[][] = [];
  for (let index = 0; index < days.length; index += 7) {
    weeks.push(days.slice(index, index + 7));
  }
  return weeks;
}
