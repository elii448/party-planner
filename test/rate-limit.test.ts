import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  rateLimit,
  rateLimitEntryCount,
  resetAllRateLimits,
  resetRateLimit,
} from "@/server/rate-limit";

beforeEach(() => {
  resetAllRateLimits();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("rateLimit", () => {
  it("allows attempts up to the limit, then blocks", () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      expect(rateLimit("user:1", 10, 1000).allowed).toBe(true);
    }

    const blocked = rateLimit("user:1", 10, 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);
  });

  it("does not share buckets between keys", () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      rateLimit("user:1", 10, 1000);
    }
    expect(rateLimit("user:1", 10, 1000).allowed).toBe(false);
    expect(rateLimit("user:2", 10, 1000).allowed).toBe(true);
  });

  it("stays bounded when unique keys keep arriving", () => {
    for (let index = 0; index < 10_050; index += 1) {
      rateLimit(`reset:${index}`, 5, 1000);
    }

    expect(rateLimitEntryCount()).toBeLessThanOrEqual(10_000);
  });

  it("resets after the window and on demand", () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      rateLimit("user:1", 10, 1000);
    }
    expect(rateLimit("user:1", 10, 1000).allowed).toBe(false);

    vi.advanceTimersByTime(1001);
    expect(rateLimit("user:1", 10, 1000).allowed).toBe(true);

    for (let attempt = 0; attempt < 10; attempt += 1) {
      rateLimit("user:2", 10, 1000);
    }
    expect(rateLimit("user:2", 10, 1000).allowed).toBe(false);
    resetRateLimit("user:2");
    expect(rateLimit("user:2", 10, 1000).allowed).toBe(true);
  });
});
