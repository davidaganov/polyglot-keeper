#!/usr/bin/env node
import { run } from "@/index"

/**
 * CLI entry point for polyglot-keeper.
 * Parses command line arguments and runs the application.
 */
const args = process.argv.slice(2)
const rootDir = process.cwd()

if (args.includes("serve")) {
  import("@/ui/serve")
    .then((m) => m.serve({ rootDir }))
    .catch((err) => {
      console.error("🚨 Fatal error:", err)
      process.exit(1)
    })
} else {
  const setup = args.includes("--setup") || args.includes("init")
  const force = args.includes("--force")
  const md = args.includes("--md")
  const check = args.includes("--check")
  run({ rootDir, setup, force, md, check }).catch((err) => {
    console.error("🚨 Fatal error:", err)
    process.exit(1)
  })
}
