"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { primaryButtonClass, secondaryButtonClass, smallButtonClass } from "@/components/ui";
import type { TourStatus } from "@/lib/enums";
import { nextTourIndex, previousTourIndex, type TourPlan } from "@/lib/tour";
import {
  beginTourAction,
  completeTourAction,
  dismissTourAction,
  setTourStepAction,
} from "@/server/actions/tour";

/**
 * The tour is deliberately non-modal: no scrim, no focus trap. It is a step card
 * above the bottom navigation, so the page underneath stays usable and a user who
 * is interrupted can simply close it. Progress lives in the DB; this component
 * only owns what is currently on screen.
 *
 * Advancing and closing await the write before the UI moves on, so an
 * interruption can never leave the saved step behind the visible one.
 */
const TOUR_OPEN_EVENT = "pp:tour-open";

export function TourTrigger({ label = "Take the tour" }: { label?: string }) {
  return (
    <button
      type="button"
      className={secondaryButtonClass}
      onClick={() => {
        window.dispatchEvent(new Event(TOUR_OPEN_EVENT));
      }}
    >
      {label}
    </button>
  );
}

type TourProps = {
  plan: TourPlan;
  /** Null means no row: the tour has never been started. */
  status: TourStatus | null;
};

export function Tour({ plan, status }: TourProps) {
  const router = useRouter();
  const panelRef = useRef<HTMLElement | null>(null);
  // A completed tour replays from the first step, not from where it ended.
  const finishedRef = useRef(status === "COMPLETED");
  const autoOpen = status === null || status === "PENDING";

  const [open, setOpen] = useState(autoOpen);
  const [index, setIndex] = useState(status === "COMPLETED" ? 0 : plan.startIndex);
  const [isPending, startTransition] = useTransition();

  // Mark the auto-open as seen once. Conditional on PENDING on the server, so a
  // close that lands first is never overwritten.
  useEffect(() => {
    if (!autoOpen) return;
    void beginTourAction();
  }, [autoOpen]);

  // The permanent entry points live on real pages, so they announce themselves.
  useEffect(() => {
    function handleOpen() {
      if (finishedRef.current) {
        finishedRef.current = false;
        setIndex(0);
      }
      setOpen(true);
    }

    window.addEventListener(TOUR_OPEN_EVENT, handleOpen);
    return () => window.removeEventListener(TOUR_OPEN_EVENT, handleOpen);
  }, []);

  // Escape closes, matching the visible Close control.
  useEffect(() => {
    if (!open) return;

    function handleKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      void dismissTourAction();
    }

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open]);

  useEffect(() => {
    if (open) panelRef.current?.focus();
  }, [open]);

  const step = plan.steps[index];
  const isLast = index >= plan.steps.length - 1;

  function close() {
    startTransition(async () => {
      await dismissTourAction();
      setOpen(false);
    });
  }

  function finish() {
    startTransition(async () => {
      await completeTourAction();
      finishedRef.current = true;
      setOpen(false);
    });
  }

  function goTo(next: number) {
    const target = plan.steps[next];
    if (!target) return;

    startTransition(async () => {
      await setTourStepAction(target.id);
      setIndex(next);
      if (target.href) router.push(target.href);
    });
  }

  function next() {
    if (isLast) {
      finish();
      return;
    }
    goTo(nextTourIndex(index));
  }

  function back() {
    if (index === 0) return;
    goTo(previousTourIndex(index));
  }

  if (!open || !step) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-4 pb-[calc(env(safe-area-inset-bottom)+4.5rem)]">
      <section
        ref={panelRef}
        tabIndex={-1}
        aria-label="Guided tour"
        className="pointer-events-auto mx-auto w-full max-w-3xl rounded-2xl border border-line bg-surface p-4 shadow-lg outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">
            Step {index + 1} of {plan.steps.length}
          </p>
          <button
            type="button"
            onClick={close}
            disabled={isPending}
            className={smallButtonClass}
          >
            Close
          </button>
        </div>

        <h2 className="mt-1 text-base font-semibold text-ink">{step.title}</h2>
        <p aria-live="polite" className="mt-1 text-sm text-ink-muted">
          {step.body}
        </p>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={back}
            disabled={index === 0 || isPending}
            className={secondaryButtonClass}
          >
            Back
          </button>
          <button
            type="button"
            onClick={next}
            disabled={isPending}
            className={primaryButtonClass}
          >
            {isLast ? "Finish" : "Next"}
          </button>
        </div>
      </section>
    </div>
  );
}
