import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/settings", () => ({ getPlatformSetting: vi.fn(async () => null) }));
vi.mock("@/lib/traffic/provider-track", () => ({ trackExternalProvider: vi.fn() }));

import { hasAiGatewayKeyInEnv, llmAuthHeaders, resolveAppLlmEndpoint, resolveGatewayApiKey } from "./gateway";

const KEYS = ["AI_PROVIDER", "AI_BASE_URL", "AI_API_KEY", "AI_MODEL", "AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN", "STOCKTRACKER_OPENAI_API_KEY", "OPENAI_API_KEY"];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function clear() {
  for (const k of KEYS) delete process.env[k];
}

describe("AI provider selection", () => {
  it("is unconfigured with no gateway key and no custom endpoint", async () => {
    clear();
    expect(await resolveGatewayApiKey()).toBeNull();
    expect(hasAiGatewayKeyInEnv()).toBe(false);
  });

  it("treats a keyless local server (Ollama) as configured", async () => {
    clear();
    process.env.AI_BASE_URL = "http://localhost:11434/v1";
    process.env.AI_MODEL = "llama3.1";
    const endpoint = await resolveAppLlmEndpoint();
    expect(endpoint.provider).toBe("openai-compatible");
    expect(endpoint.forcedModel).toBe("llama3.1");
    expect(llmAuthHeaders(endpoint)).toEqual({});
    expect(await resolveGatewayApiKey()).toBeTruthy();
    expect(hasAiGatewayKeyInEnv()).toBe(true);
  });

  it("sends the custom API key as a bearer token", async () => {
    clear();
    process.env.AI_PROVIDER = "openai-compatible";
    process.env.AI_API_KEY = "sk-test";
    const endpoint = await resolveAppLlmEndpoint();
    expect(endpoint.baseUrl).toBe("https://api.openai.com/v1");
    expect(llmAuthHeaders(endpoint)).toEqual({ Authorization: "Bearer sk-test" });
  });

  it("keeps the gateway as default when a gateway key exists", async () => {
    clear();
    process.env.AI_GATEWAY_API_KEY = "ag";
    const endpoint = await resolveAppLlmEndpoint();
    expect(endpoint.provider).toBe("gateway");
    expect(endpoint.apiKey).toBe("ag");
  });
});
