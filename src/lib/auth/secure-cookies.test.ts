import { afterEach, describe, expect, it, vi } from "vitest";
import { shouldUseSecureCookies } from "./secure-cookies";

afterEach(() => vi.unstubAllEnvs());

describe("shouldUseSecureCookies", () => {
  it("is off outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(shouldUseSecureCookies()).toBe(false);
  });
  it("is on in production by default", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_BASE_URL", "");
    expect(shouldUseSecureCookies()).toBe(true);
  });
  it("is on in production over https", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_BASE_URL", "https://portfolio.example.com");
    expect(shouldUseSecureCookies()).toBe(true);
  });
  it("is off in production over plain http (self-hosted Docker)", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_BASE_URL", "http://localhost:3010");
    expect(shouldUseSecureCookies()).toBe(false);
  });
});
