import { describe, it, expect, vi, beforeEach } from "vitest"
import { OpenAIProvider } from "@/providers/openai"

global.fetch = vi.fn()

describe("OpenAIProvider", () => {
  const apiKey = "test-key"
  const model = "gpt-4o-mini"
  const provider = new OpenAIProvider(apiKey, model)

  beforeEach(() => {
    vi.resetAllMocks()
  })

  it("should make correct API request", async () => {
    const mockResponse = {
      choices: [
        {
          message: { content: JSON.stringify({ key: "value" }) }
        }
      ]
    }

    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify(mockResponse),
      json: async () => mockResponse
    } as Response)

    const batch = { key: "value" }
    await provider.translateBatch(batch, "es")

    expect(fetch).toHaveBeenCalledWith(
      "https://api.openai.com/v1/chat/completions",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: `Bearer ${apiKey}`
        }),
        body: expect.stringContaining(model)
      })
    )
  })

  it("should support custom OpenAI-compatible baseUrl", async () => {
    const customProvider = new OpenAIProvider(
      apiKey,
      "deepseek-chat",
      "https://api.deepseek.com/v1/"
    )
    const mockResponse = {
      choices: [{ message: { content: JSON.stringify({ hello: "hola" }) } }]
    }

    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify(mockResponse),
      json: async () => mockResponse
    } as Response)

    expect(customProvider.name).toBe("OpenAI-compatible")
    await customProvider.translateBatch({ hello: "hello" }, "es")

    expect(fetch).toHaveBeenCalledWith(
      "https://api.deepseek.com/v1/chat/completions",
      expect.objectContaining({ method: "POST" })
    )
  })

  it("should keep explicit /chat/completions endpoint and reject invalid URLs", () => {
    const explicit = new OpenAIProvider(
      apiKey,
      "local-model",
      "http://localhost:11434/v1/chat/completions"
    )
    expect(explicit.name).toBe("OpenAI-compatible")
    expect(() => new OpenAIProvider(apiKey, "m", "not-a-url")).toThrow(/Invalid OpenAI-compatible/)
    expect(() => new OpenAIProvider(apiKey, "m", "ftp://example.com/v1")).toThrow(
      /Unsupported baseUrl protocol/
    )
  })
})
