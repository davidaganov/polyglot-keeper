import { API_PROVIDER } from "@/interfaces"
import {
  geminiDefaultModel,
  geminiModelOptions,
  openaiModelOptions,
  anthropicModelOptions
} from "@/providers"
import { selectOne, askText } from "@/setup/ui"

/**
 * Gets available model options for a provider.
 * @param provider - API provider.
 * @returns Array of model options.
 */
export const getModelOptions = (provider: API_PROVIDER) => {
  switch (provider) {
    case API_PROVIDER.GEMINI:
      return geminiModelOptions
    case API_PROVIDER.OPENAI:
      return openaiModelOptions
    case API_PROVIDER.ANTHROPIC:
      return anthropicModelOptions
    default:
      return [{ value: geminiDefaultModel, label: "Default", hint: "" }] as const
  }
}

/**
 * Prompts user to select an AI provider.
 * @returns Selected provider or null if cancelled.
 */
export const askProvider = async (): Promise<API_PROVIDER | null> => {
  return await selectOne<API_PROVIDER>(
    "Choose your translation provider",
    [
      {
        value: API_PROVIDER.GEMINI,
        label: "Google Gemini",
        hint: "Free tier available, generous limits"
      },
      {
        value: API_PROVIDER.OPENAI,
        label: "OpenAI",
        hint: "Fast, high quality translations"
      },
      {
        value: API_PROVIDER.ANTHROPIC,
        label: "Anthropic Claude",
        hint: "Excellent for nuanced translations"
      },
      {
        value: API_PROVIDER.OPENAI_COMPATIBLE,
        label: "OpenAI-compatible (custom URL)",
        hint: "OpenRouter, DeepSeek, Groq, Ollama, vLLM, or any proxy"
      }
    ] as const,
    0
  )
}

/**
 * Prompts user for an OpenAI-compatible API base URL.
 * @returns Normalized base URL string or null if cancelled.
 */
export const askBaseUrl = async (): Promise<string | null> => {
  return await askText(
    "API base URL (e.g. https://openrouter.ai/api/v1 or http://localhost:11434/v1)",
    "https://api.openai.com/v1"
  )
}

/**
 * Prompts user to select an AI model for the given provider.
 * @param provider - Selected API provider.
 * @returns Selected model or null if cancelled.
 */
export const askModel = async (provider: API_PROVIDER): Promise<string | null> => {
  if (provider === API_PROVIDER.OPENAI_COMPATIBLE) {
    return await askText("Model identifier", "gpt-4o-mini")
  }
  const modelOptions = getModelOptions(provider)
  return await selectOne<string>("Choose the AI model", modelOptions, 0)
}
