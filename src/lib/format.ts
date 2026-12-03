import { format, parseISO } from "date-fns";

/** 'YYYY-MM-DD' stored strings are rendered as written, never shifted by a zone. */
export function parsePartyDate(value: string): Date {
  return parseISO(value);
}

export function formatPartyDate(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return format(parsePartyDate(value), "EEE, d MMM yyyy");
  } catch {
    return value;
  }
}

export function formatShortDate(value: string): string {
  try {
    return format(parsePartyDate(value), "d MMM yyyy");
  } catch {
    return value;
  }
}

export function formatMonth(value: string): string {
  try {
    return format(parseISO(`${value}-01`), "MMMM yyyy");
  } catch {
    return value;
  }
}

/** Today as 'YYYY-MM-DD' in the server's zone; the MVP treats dates as local. */
export function todayIsoDate(now = new Date()): string {
  return format(now, "yyyy-MM-dd");
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseISO(value);
  return !Number.isNaN(date.getTime()) && format(date, "yyyy-MM-dd") === value;
}

/** Current 'YYYY-MM' month key for the calendar's default view. */
export function currentMonthKey(now = new Date()): string {
  return format(now, "yyyy-MM");
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const date = parseISO(`${monthKey}-01`);
  const shifted = new Date(date.getFullYear(), date.getMonth() + delta, 1);
  return format(shifted, "yyyy-MM");
}
