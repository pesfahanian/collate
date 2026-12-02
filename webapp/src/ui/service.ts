/**
 * What the Start screen tells the user about WHO reads the pages and under which terms.
 * These texts summarise provider documentation read on 2026-12-02; they are not legal advice and must be re-checked
 * before real client files are ever used (see HANDOVER.md). Demo use is synthetic files only.
 */
import { parseSpec } from "../extract/providers";

export interface ServiceInfo { name: string; tone: "ok" | "warn"; lines: string[] }

export function describeService(spec: string): ServiceInfo {
  const { provider, model } = parseSpec(spec.trim());
  if (provider === "gemini") {
    return {
      name: `Google Gemini API, called straight from your browser (${model || "no model"})`,
      tone: "warn",
      lines: [
        "Pages go to Google with the API key you paste. Nothing passes through any server of ours.",
        "A free-tier key: Google may use the content to improve its products and people may review it. Synthetic files only.",
        "A paid (billing-enabled) project: Google's terms say it does not use the content to improve its products, but it may keep prompts for abuse monitoring. Check Google's current terms before using real files.",
      ],
    };
  }
  if (provider === "openrouter") {
    return {
      name: `OpenRouter with zero data retention (ZDR) on (${model || "no model"})`,
      tone: "ok",
      lines: [
        "Every request is routed only to endpoints that do not retain prompts. If none exists for the chosen model, the run stops and nothing is sent without ZDR.",
        "The model provider's own terms still apply, and some providers may keep flagged content for safety or legal reasons. Read the provider's terms for the model you pick.",
        "Pages go to OpenRouter with the key you paste. Nothing passes through any server of ours.",
      ],
    };
  }
  if (provider === "anthropic") {
    return { name: `Anthropic API, called straight from your browser (${model || "no model"})`, tone: "warn",
      lines: ["Pages go to Anthropic with the key you paste. Check Anthropic's commercial terms for retention and training before using real files."] };
  }
  return { name: "Unknown reader", tone: "warn", lines: ["Use the form  gemini:<model>  or  openrouter:<model>."] };
}
