import { buildTranslationPrompt, parseApiResponse, formatApiError } from "@/utils"
import { TranslationProvider, TranslationBatch } from "@/interfaces"
import { KeyRotator } from "@/core/rotator"

/** Default OpenAI model. */
export const openaiDefaultModel = "gpt-4o-mini"

/**
 * Available OpenAI model options for setup wizard.
 */
export const openaiModelOptions = [
  { value: "gpt-4o-mini", label: "GPT-4o mini", hint: "Fast & affordable" },
  { value: "gpt-4o", label: "GPT-4o", hint: "Balanced quality" },
  { value: "gpt-4.1", label: "GPT-4.1", hint: "Higher quality" }
] as const

const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1"

const resolveChatCompletionsUrl = (baseUrl?: string): string => {
  const raw = (baseUrl || DEFAULT_OPENAI_BASE_URL).trim().replace(/\/+$/, "")
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error(`Invalid OpenAI-compatible baseUrl: "${baseUrl}"`)
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported baseUrl protocol "${parsed.protocol}". Use http or https.`)
  }
  return raw.endsWith("/chat/completions") ? raw : `${raw}/chat/completions`
}

/**
 * OpenAI translation provider implementation.
 * Uses OpenAI (or any OpenAI-compatible) chat completions API for batch translations.
 * Supports multiple API keys with automatic failover on rate limits (429) and high load (503).
 */
export class OpenAIProvider implements TranslationProvider {
  /**
   * Provider name.
   */
  name: string

  private rotator: KeyRotator
  private endpointUrl: string

  /**
   * Creates a new instance of OpenAIProvider.
   * @param apiKey OpenAI API key or multiple keys.
   * @param model Model identifier to use for translations.
   * @param baseUrl Optional OpenAI-compatible API base URL (defaults to OpenAI).
   */
  constructor(
    apiKey: string | string[],
    private model: string,
    baseUrl?: string
  ) {
    this.rotator = new KeyRotator(apiKey)
    this.endpointUrl = resolveChatCompletionsUrl(baseUrl)
    this.name = baseUrl ? "OpenAI-compatible" : "OpenAI"
  }

  /**
   * Total number of configured API keys.
   */
  get keyCount(): number {
    return this.rotator.count
  }

  /**
   * Returns the currently active API key.
   */
  get apiKey(): string {
    return this.rotator.getKey()
  }

  async translateBatch(batch: TranslationBatch, targetLang: string): Promise<TranslationBatch> {
    const prompt = buildTranslationPrompt(batch, targetLang)

    return this.rotator.executeWithRetry(async (key) => {
      const response = await fetch(this.endpointUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            {
              role: "system",
              content:
                "You are a translation assistant. Output ONLY valid JSON, no markdown, no explanation."
            },
            { role: "user", content: prompt }
          ],
          temperature: 0.1
        })
      })

      if (!response.ok) {
        const errorText = await response.text()
        throw new Error(formatApiError(this.name, response.status, errorText))
      }

      const data = await response.json()
      const text = data.choices?.[0]?.message?.content
      return parseApiResponse(text)
    })
  }
}
