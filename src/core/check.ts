import fs from "node:fs/promises"
import path from "node:path"
import {
  LOCALE_FORMAT,
  type JSONObject,
  type MarkdownSyncConfig,
  type SyncConfig
} from "@/interfaces"
import { extractKeys, fileExists } from "@/utils"

export interface JsonLocaleIssue {
  locale: string
  fileMissing: boolean
  missingKeys: string[]
  extraKeys: string[]
}

export interface JsonCheckResult {
  ok: boolean
  issues: JsonLocaleIssue[]
  totalMissing: number
  totalExtra: number
}

export interface MarkdownLocaleIssue {
  locale: string
  missingFiles: string[]
}

export interface MarkdownCheckResult {
  ok: boolean
  issues: MarkdownLocaleIssue[]
  totalMissing: number
}

const getLocaleFileName = (localeCode: string, format: LOCALE_FORMAT): string => {
  if (format === LOCALE_FORMAT.PAIR) {
    return `${localeCode}-${localeCode.toLowerCase()}.json`
  }
  return `${localeCode.toLowerCase()}.json`
}

const toPosix = (value: string): string => value.replace(/\\/g, "/")

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const globToRegex = (pattern: string): RegExp => {
  const escaped = escapeRegex(toPosix(pattern))
  const regexBody = escaped.replace(/\\\*\\\*/g, "::DOUBLE_STAR::").replace(/\\\*/g, "[^/]*")
  return new RegExp(`^${regexBody.replace(/::DOUBLE_STAR::/g, ".*")}$`, "i")
}

const collectMarkdownFiles = async (dir: string, baseDir = dir): Promise<string[]> => {
  const entries = await fs.readdir(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await collectMarkdownFiles(full, baseDir)))
    } else if (entry.name.endsWith(".md") || entry.name.endsWith(".mdx")) {
      files.push(toPosix(path.relative(baseDir, full)))
    }
  }
  return files
}

export const checkJsonTranslations = async (
  config: Pick<
    SyncConfig,
    "langDir" | "primaryLocaleFile" | "defaultLanguage" | "localeFormat" | "locales"
  >
): Promise<JsonCheckResult> => {
  if (!(await fileExists(config.primaryLocaleFile))) {
    throw new Error(`Primary locale file not found: ${config.primaryLocaleFile}`)
  }

  const primaryData = JSON.parse(await fs.readFile(config.primaryLocaleFile, "utf-8")) as JSONObject
  const sourceKeys = extractKeys(primaryData)
  const sourceKeySet = new Set(sourceKeys)
  const targetLocales = config.locales.filter(
    (l) => l.toLowerCase() !== config.defaultLanguage.toLowerCase()
  )

  const issues: JsonLocaleIssue[] = []
  let totalMissing = 0
  let totalExtra = 0

  for (const locale of targetLocales) {
    const fileName = getLocaleFileName(locale, config.localeFormat)
    const targetPath = path.join(config.langDir, fileName)

    if (!(await fileExists(targetPath))) {
      issues.push({
        locale,
        fileMissing: true,
        missingKeys: [...sourceKeys],
        extraKeys: []
      })
      totalMissing += sourceKeys.length
      continue
    }

    const targetData = JSON.parse(await fs.readFile(targetPath, "utf-8")) as JSONObject
    const targetKeys = extractKeys(targetData)
    const targetKeySet = new Set(targetKeys)

    const missingKeys = sourceKeys.filter((k) => !targetKeySet.has(k))
    const extraKeys = targetKeys.filter((k) => !sourceKeySet.has(k))

    if (missingKeys.length > 0 || extraKeys.length > 0) {
      issues.push({ locale, fileMissing: false, missingKeys, extraKeys })
      totalMissing += missingKeys.length
      totalExtra += extraKeys.length
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    totalMissing,
    totalExtra
  }
}

export const checkMarkdownTranslations = async (
  config: Pick<
    MarkdownSyncConfig,
    "rootDir" | "contentDir" | "defaultLocale" | "locales" | "exclude"
  >
): Promise<MarkdownCheckResult> => {
  const contentRoot = path.resolve(config.rootDir, config.contentDir)
  const sourceDir = path.join(contentRoot, config.defaultLocale)
  if (!(await fileExists(sourceDir))) {
    throw new Error(`Source markdown directory not found: ${sourceDir}`)
  }

  const excludeRegexes = (config.exclude ?? []).map(globToRegex)
  const isExcluded = (rel: string) =>
    excludeRegexes.some((rx) => rx.test(rel) || rx.test(path.basename(rel)))

  const sourceFiles = (await collectMarkdownFiles(sourceDir)).filter((f) => !isExcluded(f))
  const targetLocales = config.locales.filter(
    (l) => l.toLowerCase() !== config.defaultLocale.toLowerCase()
  )

  const issues: MarkdownLocaleIssue[] = []
  let totalMissing = 0

  for (const locale of targetLocales) {
    const missingFiles: string[] = []
    for (const rel of sourceFiles) {
      const targetPath = path.join(contentRoot, locale, rel)
      if (!(await fileExists(targetPath))) {
        missingFiles.push(rel)
      }
    }
    if (missingFiles.length > 0) {
      issues.push({ locale, missingFiles })
      totalMissing += missingFiles.length
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    totalMissing
  }
}
