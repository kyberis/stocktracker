/**
 * LLM integration point (chat completions, transcription, speech).
 *
 * Default backend is Vercel AI Gateway. Self-hosters can point every AI flow at
 * any OpenAI-compatible server instead (OpenAI, OpenRouter, Ollama, LM Studio,
 * vLLM) with `AI_PROVIDER=openai-compatible`, `AI_BASE_URL`, optional
 * `AI_API_KEY` and optional `AI_MODEL` (one model for every flow). The choice is
 * made in `@kyberis/agent-os/runtime` so Clara and Will behave the same.
 * @see https://vercel.com/docs/ai-gateway
 *
 * Gateway
 * Auth priority:
 * 1. `AI_GATEWAY_API_KEY` (explicit dashboard key)
 * 2. `x-vercel-oidc-token` on the incoming request (Functions runtime — see Vercel OIDC docs)
 * 3. `VERCEL_OIDC_TOKEN` (builds / `vercel env pull` for local dev)
 * 4. `STOCKTRACKER_OPENAI_API_KEY` (legacy env name)
 * 5. `platform_settings.openai_api_key` (admin-stored bearer)
 *
 * The resolution itself lives in `@kyberis/agent-os/runtime`, shared with Clara
 * and Will. This file supplies the two things that are Warren's alone: the
 * legacy env name and the admin-stored key.
 */

import {
  fetchGatewayChatCompletions as sharedFetchGatewayChatCompletions,
  hasLlmConfigInEnv,
  resolveLlmEndpoint,
  toGatewayModelId,
  toProviderModelId,
  type LlmEndpoint,
  VERCEL_AI_GATEWAY_BASE,
  VERCEL_OIDC_REQUEST_HEADER,
  type GatewayChatCompletionsBody,
} from "@kyberis/agent-os/runtime";

import { getPlatformSetting } from "@/lib/db/settings";
import { trackExternalProvider } from "@/lib/traffic/provider-track";

export {
  toGatewayModelId,
  toProviderModelId,
  type LlmEndpoint,
  VERCEL_AI_GATEWAY_BASE,
  VERCEL_OIDC_REQUEST_HEADER,
  type GatewayChatCompletionsBody,
};

const PLATFORM_LLM_KEY = "openai_api_key";

/**
 * Warren's chain, which is the shared default plus one legacy name. The
 * ordering is data rather than code so Will and Clara can keep their own tail
 * without any of us re-deriving the priority rules.
 */
const WARREN_GATEWAY_ENV_KEYS = [
  "AI_GATEWAY_API_KEY",
  "VERCEL_OIDC_TOKEN",
  "STOCKTRACKER_OPENAI_API_KEY",
] as const;

const platformKeyFallback = async () => (await getPlatformSetting(PLATFORM_LLM_KEY)) || null;

/** Where LLM requests go (Gateway or an OpenAI-compatible server) and with which key. */
export async function resolveAppLlmEndpoint(incomingHeaders?: Headers): Promise<LlmEndpoint> {
  return resolveLlmEndpoint({
    envKeys: WARREN_GATEWAY_ENV_KEYS,
    headers: incomingHeaders,
    fallback: platformKeyFallback,
  });
}

/** Placeholder returned when a keyless local server (e.g. Ollama) is configured. */
const KEYLESS_LOCAL_PROVIDER = "keyless-local-provider";

/**
 * Truthy when AI calls can be made. Most callers only use it as a "configured?"
 * check. On a keyless OpenAI-compatible server it returns a placeholder, so
 * callers that build an Authorization header must use {@link resolveAppLlmEndpoint}.
 *
 * @param incomingHeaders Optional request headers from a Vercel Function (pass `request.headers` in API routes).
 */
export async function resolveGatewayApiKey(incomingHeaders?: Headers): Promise<string | null> {
  const endpoint = await resolveAppLlmEndpoint(incomingHeaders);
  if (endpoint.provider === "openai-compatible") return endpoint.apiKey ?? KEYLESS_LOCAL_PROVIDER;
  return endpoint.apiKey;
}

/** Fast sync check for env vars only (excludes admin-stored platform key and OIDC headers). */
export function hasAiGatewayKeyInEnv(): boolean {
  return hasLlmConfigInEnv({ envKeys: WARREN_GATEWAY_ENV_KEYS });
}

/** Authorization headers for a resolved endpoint (none for keyless local servers). */
export function llmAuthHeaders(endpoint: LlmEndpoint): Record<string, string> {
  return endpoint.apiKey ? { Authorization: `Bearer ${endpoint.apiKey}` } : {};
}

export async function fetchGatewayChatCompletions(
  body: GatewayChatCompletionsBody,
  options?: { headers?: Headers },
): Promise<Response> {
  trackExternalProvider("ai_gateway");
  return sharedFetchGatewayChatCompletions(body, {
    envKeys: WARREN_GATEWAY_ENV_KEYS,
    headers: options?.headers,
    fallback: platformKeyFallback,
  });
}
