// Manual tasks default to demo; the company planner selects Anthropic when configured.
import { defaultProvider, type AgentProvider, type ProviderKind } from "./provider";
import { AnthropicProvider, anthropicConfig } from "./anthropic";
import { roleDef } from "./roles";

export function resolveProvider(kind: ProviderKind): AgentProvider {
  return kind === "anthropic" ? new AnthropicProvider() : defaultProvider;
}

/** Every registered role has a typed Anthropic output schema. */
export const anthropicEligible = (ventureKind: string, roleKey: string) =>
  (ventureKind === "video" || ventureKind === "roblox" || ventureKind === "shop") && !!roleDef(ventureKind, roleKey);

/** Safe-to-display status: never includes the key itself. */
export function anthropicStatus() {
  const c = anthropicConfig();
  return { configured: !!c.apiKey, model: c.model, timeoutMs: c.timeoutMs };
}
