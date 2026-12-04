import { describe, expect, it } from "vitest";

import { resolveAppOrigin } from "@/lib/app-origin";

/**
 * `APP_ORIGIN` is the only external input to emailed reset links, and the value
 * is typed by hand into a hosting dashboard. These cases are the shapes an
 * operator actually pastes — the regression is that a bare host or a quoted
 * value used to crash "Send reset link" with an unhandled error.
 */

const production = { nodeEnv: "production" } as const;

describe("resolveAppOrigin", () => {
  it("accepts a bare hostname and assumes https", () => {
    const resolved = resolveAppOrigin({
      configured: "party-planner.vercel.app",
      ...production,
    });

    expect(resolved).toEqual({
      ok: true,
      origin: "https://party-planner.vercel.app",
      normalised: "https://party-planner.vercel.app",
    });
  });

  it("strips the surrounding quotes .env.example shows in its example", () => {
    const resolved = resolveAppOrigin({
      configured: '"https://party.example.com"',
      ...production,
    });

    expect(resolved).toEqual({
      ok: true,
      origin: "https://party.example.com",
      normalised: "https://party.example.com",
    });
  });

  it("normalises trailing slashes, whitespace and host casing", () => {
    const resolved = resolveAppOrigin({
      configured: "  https://Party.Example.com///  ",
      ...production,
    });

    expect(resolved).toEqual({
      ok: true,
      origin: "https://party.example.com",
      normalised: "https://party.example.com",
    });
  });

  it("leaves an already correct origin untouched", () => {
    expect(
      resolveAppOrigin({ configured: "https://party.example.com", ...production }),
    ).toEqual({ ok: true, origin: "https://party.example.com" });
  });

  it("names the value it refused, so the deployment can be fixed from its log", () => {
    const resolved = resolveAppOrigin({ configured: "party planner", ...production });

    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.reason).toContain("APP_ORIGIN");
    expect(resolved.reason).toContain('"party planner"');
    expect(resolved.reason).toContain("https://party.example.com");
  });

  it("refuses plain http in production and says which value to change", () => {
    const resolved = resolveAppOrigin({
      configured: "http://party.example.com",
      ...production,
    });

    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.reason).toContain('"http://party.example.com"');
    expect(resolved.reason).toContain("https");
  });

  it("refuses a scheme that is not http or https", () => {
    const resolved = resolveAppOrigin({
      configured: "javascript:alert(1)",
      ...production,
    });

    expect(resolved.ok).toBe(false);
  });

  it("refuses a loopback origin in production, which no reader can open", () => {
    const resolved = resolveAppOrigin({ configured: "localhost:3000", ...production });

    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.reason).toContain("only resolves on this machine");
  });

  it("falls back to the request host outside production only", () => {
    const development = resolveAppOrigin({
      configured: undefined,
      nodeEnv: "development",
      requestHost: "127.0.0.1:3000",
      requestProtocol: "http",
    });
    expect(development).toEqual({ ok: true, origin: "http://127.0.0.1:3000" });

    const leaked = resolveAppOrigin({
      configured: undefined,
      nodeEnv: "production",
      requestHost: "attacker.example",
      requestProtocol: "https",
    });
    expect(leaked.ok).toBe(false);
    if (leaked.ok) return;
    expect(leaked.reason).toContain("APP_ORIGIN");
  });

  it("treats a configured empty value like an unset one", () => {
    const resolved = resolveAppOrigin({ configured: "   ", nodeEnv: "development" });

    expect(resolved).toEqual({ ok: true, origin: "http://localhost:3000" });
  });
});
