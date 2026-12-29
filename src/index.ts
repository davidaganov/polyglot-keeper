import path from "node:path"
import dotenv from "dotenv"
import { runSetupWizard } from "@/setup"
import {
  registerProvider,
  syncTranslations,
  syncMarkdownTranslations,
  checkJsonTranslations,
  checkMarkdownTranslations
} from "@/core"
import { loadConfig, mergeWithDefaults, findConfigFile } from "@/config-loader"
import {
  GeminiProvider,
  OpenAIProvider,
  AnthropicProvider,
  geminiDefaultModel,
  openaiDefaultModel,
  anthropicDefaultModel
} from "@/providers"
import {
  API_PROVIDER,
  TRACK_CHANGES,
  LOCALE_FORMAT,
  type UserConfig,
  type SyncConfig,
  type JsonConfig,
  type MarkdownConfig,
  type MarkdownSyncConfig
} from "@/interfaces"

// Register default providers
registerProvider(API_PROVIDER.GEMINI, GeminiProvider)
registerProvider(API_PROVIDER.OPENAI, OpenAIProvider)
registerProvider(API_PROVIDER.ANTHROPIC, AnthropicProvider)
registerProvider(API_PROVIDER.OPENAI_COMPATIBLE, OpenAIProvider)

export interface RunOptions {
  rootDir?: string
  setup?: boolean
  force?: boolean
  md?: boolean
  check?: boolean
}

export { API_PROVIDER, TRACK_CHANGES, LOCALE_FORMAT } from "@/interfaces"
export type {
  UserConfig,
  JsonConfig,
  MarkdownConfig,
  SyncConfig,
  MarkdownSyncConfig
} from "@/interfaces"

const getDefaultModel = (provider: API_PROVIDER): string => {
  switch (provider) {
    case API_PROVIDER.OPENAI:
    case API_PROVIDER.OPENAI_COMPATIBLE:
      return openaiDefaultModel
    case API_PROVIDER.ANTHROPIC:
      return anthropicDefaultModel
    case API_PROVIDER.GEMINI:
    default:
      return geminiDefaultModel
  }
}

const getLocaleFileName = (localeCode: string, format: LOCALE_FORMAT): string => {
  if (format === LOCALE_FORMAT.PAIR) {
    return `${localeCode}-${localeCode.toLowerCase()}.json`
  }
  return `${localeCode.toLowerCase()}.json`
}

const buildJsonSyncConfig = (
  rootDir: string,
  apiKey: string,
  jsonConfig: JsonConfig,
  forceRetranslate: boolean
): SyncConfig => {
  const langDir = path.resolve(rootDir, jsonConfig.localesDir)
  const defaultLanguage = jsonConfig.defaultLocale

  return {
    apiKey,
    rootDir,
    langDir,
    primaryLocaleFile: path.join(
      langDir,
      getLocaleFileName(defaultLanguage, jsonConfig.localeFormat)
    ),
    defaultLanguage,
    provider: jsonConfig.provider!,
    model: jsonConfig.model || getDefaultModel(jsonConfig.provider!),
    baseUrl: jsonConfig.baseUrl,
    localeFormat: jsonConfig.localeFormat,
    locales: jsonConfig.locales,
    defaultLocale: jsonConfig.defaultLocale,
    localesDir: jsonConfig.localesDir,
    trackChanges: jsonConfig.trackChanges ?? TRACK_CHANGES.OFF,
    forceRetranslate,
    batchSize: jsonConfig.batchSize ?? 200,
    batchDelay: jsonConfig.batchDelay ?? 2000,
    retryDelay: jsonConfig.retryDelay ?? 35000,
    maxRetries: jsonConfig.maxRetries ?? 3
  }
}

const buildMarkdownSyncConfig = (
  rootDir: string,
  apiKey: string,
  markdownConfig: MarkdownConfig,
  forceRetranslate: boolean
): MarkdownSyncConfig => {
  return {
    apiKey,
    rootDir,
    contentDir: markdownConfig.contentDir,
    defaultLocale: markdownConfig.defaultLocale,
    locales: markdownConfig.locales,
    provider: markdownConfig.provider!,
    model: markdownConfig.model || getDefaultModel(markdownConfig.provider!),
    baseUrl: markdownConfig.baseUrl,
    trackChanges: markdownConfig.trackChanges ?? TRACK_CHANGES.OFF,
    forceRetranslate,
    batchDelay: markdownConfig.batchDelay ?? 2000,
    retryDelay: markdownConfig.retryDelay ?? 35000,
    maxRetries: markdownConfig.maxRetries ?? 3,
    exclude: markdownConfig.exclude
  }
}

export const run = async (options: RunOptions = {}): Promise<void> => {
  const rootDir = options.rootDir ?? process.cwd()
  const isMarkdownMode = options.md ?? false

  // Check for config
  const configPath = await findConfigFile(rootDir)
  let userConfig: UserConfig | null = null

  if (options.setup) {
    // Run setup wizard and exit - don't auto-sync after init
    await runSetupWizard(rootDir)
    return
  }

  if (!configPath) {
    console.error("❌ No configuration found. Run `npx polyglot-keeper init` first.")
    process.exit(1)
  }

  // Load existing config
  try {
    userConfig = await loadConfig(rootDir)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`❌ Error loading config: ${message}`)
    process.exit(1)
  }

  if (!userConfig) {
    console.error("❌ No configuration found. Run `npx polyglot-keeper init` first.")
    process.exit(1)
  }

  // Merge with defaults
  const config = mergeWithDefaults(userConfig)

  const modeConfig = isMarkdownMode ? config.markdown : config.json
  const modeName = isMarkdownMode ? "markdown" : "json"

  if (!modeConfig) {
    console.error(
      `❌ Invalid or deprecated config: missing "${modeName}" section in polyglot.config.json. Please run \`npx polyglot-keeper init\` again.`
    )
    process.exit(1)
  }

  if (options.check) {
    try {
      if (isMarkdownMode) {
        const mdConfig = modeConfig as MarkdownConfig
        const result = await checkMarkdownTranslations({
          rootDir,
          contentDir: mdConfig.contentDir,
          defaultLocale: mdConfig.defaultLocale,
          locales: mdConfig.locales,
          exclude: mdConfig.exclude
        })

        if (result.ok) {
          console.log("✅ All markdown translations are up to date.")
          return
        }

        for (const issue of result.issues) {
          console.error(
            `❌ [${issue.locale}] Missing ${issue.missingFiles.length} markdown file(s): ${issue.missingFiles.join(", ")}`
          )
        }
        process.exit(1)
      }

      const jsonConfig = modeConfig as JsonConfig
      const langDir = path.resolve(rootDir, jsonConfig.localesDir)
      const result = await checkJsonTranslations({
        langDir,
        primaryLocaleFile: path.join(
          langDir,
          getLocaleFileName(jsonConfig.defaultLocale, jsonConfig.localeFormat)
        ),
        defaultLanguage: jsonConfig.defaultLocale,
        localeFormat: jsonConfig.localeFormat,
        locales: jsonConfig.locales
      })

      if (result.ok) {
        console.log("✅ All JSON translations are synchronized.")
        return
      }

      for (const issue of result.issues) {
        if (issue.fileMissing) {
          console.error(
            `❌ [${issue.locale}] Locale file is missing (${issue.missingKeys.length} keys missing)`
          )
          continue
        }
        if (issue.missingKeys.length > 0) {
          console.error(
            `❌ [${issue.locale}] Missing ${issue.missingKeys.length} key(s): ${issue.missingKeys.join(", ")}`
          )
        }
        if (issue.extraKeys.length > 0) {
          console.error(
            `⚠️  [${issue.locale}] Extra ${issue.extraKeys.length} key(s): ${issue.extraKeys.join(", ")}`
          )
        }
      }
      process.exit(1)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error("🚨 Fatal error:", message)
      process.exit(1)
    }
  }

  if (!modeConfig.provider || !modeConfig.model || !modeConfig.envVarName) {
    console.error(
      `❌ Invalid or deprecated config: "${modeName}" section must include provider, model, and envVarName. Please run \`npx polyglot-keeper init\` again.`
    )
    process.exit(1)
  }

  const modeEnvVar = modeConfig.envVarName

  // Load environment variables
  const envPath = path.resolve(rootDir, config.envFile || ".env")
  dotenv.config({ path: envPath })

  // Get API key
  const apiKey = process.env[modeEnvVar]
  if (!apiKey) {
    console.error(
      `❌ Error: ${modeEnvVar} environment variable is not set in ${config.envFile || ".env"}`
    )
    process.exit(1)
  }

  // Run sync
  try {
    if (isMarkdownMode) {
      await syncMarkdownTranslations(
        buildMarkdownSyncConfig(
          rootDir,
          apiKey,
          modeConfig as MarkdownConfig,
          options.force ?? false
        )
      )
      return
    }

    await syncTranslations(
      buildJsonSyncConfig(rootDir, apiKey, modeConfig as JsonConfig, options.force ?? false)
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error("🚨 Fatal error:", message)
    process.exit(1)
  }
}
