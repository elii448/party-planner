import type { Metadata } from "next";
import Link from "next/link";

import { Card, EmptyState, PageHeader, cn, smallButtonClass } from "@/components/ui";
import { WEEKDAY_LABELS, buildMonthGrid, chunkIntoWeeks, isMonthKey } from "@/lib/calendar";
import {
  currentMonthKey,
  formatMonth,
  formatPartyDate,
  shiftMonthKey,
  todayIsoDate,
} from "@/lib/format";
import { requireUser } from "@/server/auth";
import { listConfirmedDates } from "@/server/calendar";

export const metadata: Metadata = { title: "Calendar" };

type PageProps = { searchParams: Promise<{ month?: string }> };

export default async function CalendarPage({ searchParams }: PageProps) {
  const { month } = await searchParams;
  const user = await requireUser("/calendar");

  const monthKey = isMonthKey(month) ? month : currentMonthKey();
  const today = todayIsoDate();

  const entries = await listConfirmedDates(user.id);
  const upcoming = entries.filter((entry) => entry.date >= today);
  const past = entries.filter((entry) => entry.date < today).reverse();
  const monthEntries = entries.filter((entry) => entry.date.startsWith(monthKey));

  const days = buildMonthGrid(monthKey);
  const weeks = chunkIntoWeeks(days);

  const partiesByDate = new Map<string, typeof entries>();
  for (const entry of entries) {
    const existing = partiesByDate.get(entry.date) ?? [];
    existing.push(entry);
    partiesByDate.set(entry.date, existing);
  }

  const isCurrentMonth = monthKey === currentMonthKey();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendar"
        description="Every confirmed party date, in one place."
      />

      {entries.length === 0 ? (
        <EmptyState
          title="Nothing confirmed yet"
          description="Once a party's date poll settles on a winner, the date shows up here."
        />
      ) : null}

      <Card>
        <div className="flex items-center justify-between gap-2">
          <Link
            href={`/calendar?month=${shiftMonthKey(monthKey, -1)}`}
            className={smallButtonClass}
            aria-label="Previous month"
          >
            ←
          </Link>
          <h2 className="text-base font-semibold text-ink">{formatMonth(monthKey)}</h2>
          <Link
            href={`/calendar?month=${shiftMonthKey(monthKey, 1)}`}
            className={smallButtonClass}
            aria-label="Next month"
          >
            →
          </Link>
        </div>

        {!isCurrentMonth ? (
          <p className="mt-2 text-center">
            <Link
              href="/calendar"
              className="text-sm font-medium text-brand-text hover:underline"
            >
              Back to this month
            </Link>
          </p>
        ) : null}

        <table className="mt-3 w-full table-fixed border-collapse">
          <caption className="sr-only">
            {formatMonth(monthKey)} — confirmed party dates are highlighted
          </caption>
          <thead>
            <tr>
              {WEEKDAY_LABELS.map((label) => (
                <th
                  key={label}
                  scope="col"
                  className="pb-1 text-center text-xs font-medium text-ink-subtle"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0]?.date}>
                {week.map((day) => {
                  const parties = partiesByDate.get(day.date);
                  const marked = Boolean(parties?.length);
                  const isToday = day.date === today;
                  return (
                    <td key={day.date} className="p-0.5 align-middle">
                      <div
                        className={cn(
                          "flex aspect-square flex-col items-center justify-center rounded-lg text-sm",
                          day.inMonth ? "text-ink-muted" : "text-ink-subtle/55",
                          marked && "bg-brand font-semibold text-on-brand",
                          isToday && !marked && "ring-2 ring-focus",
                        )}
                        title={
                          marked
                            ? parties!.map((party) => party.partyName).join(", ")
                            : undefined
                        }
                      >
                        <span>{day.dayOfMonth}</span>
                        {marked ? (
                          <span
                            aria-hidden="true"
                            className="mt-0.5 h-1 w-1 rounded-full bg-on-brand"
                          />
                        ) : null}
                        {marked ? (
                          <span className="sr-only">
                            {parties!.map((party) => party.partyName).join(", ")}
                          </span>
                        ) : null}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 border-t border-line-subtle pt-3">
          <h3 className="text-sm font-semibold text-ink">
            Confirmed in {formatMonth(monthKey)}
          </h3>
          {monthEntries.length === 0 ? (
            <p className="mt-1 text-sm text-ink-subtle">Nothing confirmed this month.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {monthEntries.map((entry) => (
                <li key={entry.partyId}>
                  <Link
                    href={`/parties/${entry.partyId}`}
                    className="flex items-baseline justify-between gap-3 rounded-lg px-1 py-1 text-sm hover:bg-surface-muted"
                  >
                    <span className="font-medium text-ink">{entry.partyName}</span>
                    <span className="shrink-0 text-ink-subtle">
                      {formatPartyDate(entry.date)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {upcoming.length > 0 ? (
        <section className="space-y-3" aria-labelledby="upcoming-heading">
          <h2
            id="upcoming-heading"
            className="text-sm font-semibold tracking-wide text-ink-subtle uppercase"
          >
            Coming up
          </h2>
          <ul className="space-y-2">
            {upcoming.map((entry) => (
              <li key={entry.partyId}>
                <Link
                  href={`/parties/${entry.partyId}`}
                  className="flex items-baseline justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm shadow-xs hover:border-brand-soft-line"
                >
                  <span className="font-medium text-ink">{entry.partyName}</span>
                  <span className="shrink-0 font-medium text-ink-muted">
                    {formatPartyDate(entry.date)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {past.length > 0 ? (
        <section className="space-y-3" aria-labelledby="past-heading">
          <h2
            id="past-heading"
            className="text-sm font-semibold tracking-wide text-ink-subtle uppercase"
          >
            Past
          </h2>
          <ul className="space-y-2">
            {past.map((entry) => (
              <li key={entry.partyId}>
                <Link
                  href={`/parties/${entry.partyId}`}
                  className="flex items-baseline justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-muted shadow-xs hover:border-brand-soft-line"
                >
                  <span className="font-medium text-ink">{entry.partyName}</span>
                  <span className="shrink-0">{formatPartyDate(entry.date)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
