import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { checkJsonTranslations, checkMarkdownTranslations } from "@/core/check"
import { LOCALE_FORMAT } from "@/interfaces"

describe("core/check", () => {
  let tmpDir: string

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "polyglot-check-"))
  })

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it("returns ok when JSON locales are synchronized", async () => {
    await fs.writeFile(
      path.join(tmpDir, "en.json"),
      JSON.stringify({ hello: "Hello", a: { b: "B" } })
    )
    await fs.writeFile(
      path.join(tmpDir, "ru.json"),
      JSON.stringify({ hello: "Привет", a: { b: "Б" } })
    )

    const result = await checkJsonTranslations({
      langDir: tmpDir,
      primaryLocaleFile: path.join(tmpDir, "en.json"),
      defaultLanguage: "en",
      localeFormat: LOCALE_FORMAT.SHORT,
      locales: ["en", "ru"]
    })

    expect(result.ok).toBe(true)
    expect(result.issues).toEqual([])
  })

  it("reports missing keys, extra keys, and missing files", async () => {
    await fs.writeFile(path.join(tmpDir, "en.json"), JSON.stringify({ keep: "1", miss: "2" }))
    await fs.writeFile(path.join(tmpDir, "ru.json"), JSON.stringify({ keep: "1", extra: "3" }))

    const result = await checkJsonTranslations({
      langDir: tmpDir,
      primaryLocaleFile: path.join(tmpDir, "en.json"),
      defaultLanguage: "en",
      localeFormat: LOCALE_FORMAT.SHORT,
      locales: ["en", "ru", "de"]
    })

    expect(result.ok).toBe(false)
    expect(result.issues).toEqual([
      { locale: "ru", fileMissing: false, missingKeys: ["miss"], extraKeys: ["extra"] },
      { locale: "de", fileMissing: true, missingKeys: ["keep", "miss"], extraKeys: [] }
    ])
  })

  it("checks markdown translations and respects exclude patterns", async () => {
    await fs.mkdir(path.join(tmpDir, "content/en/docs"), { recursive: true })
    await fs.mkdir(path.join(tmpDir, "content/ru"), { recursive: true })
    await fs.writeFile(path.join(tmpDir, "content/en/index.md"), "# Home")
    await fs.writeFile(path.join(tmpDir, "content/en/docs/guide.md"), "# Guide")
    await fs.writeFile(path.join(tmpDir, "content/en/draft.md"), "# Draft")
    await fs.writeFile(path.join(tmpDir, "content/ru/index.md"), "# Главная")

    const result = await checkMarkdownTranslations({
      rootDir: tmpDir,
      contentDir: "content",
      defaultLocale: "en",
      locales: ["en", "ru"],
      exclude: ["draft.md"]
    })

    expect(result.ok).toBe(false)
    expect(result.issues).toEqual([{ locale: "ru", missingFiles: ["docs/guide.md"] }])
  })
})
