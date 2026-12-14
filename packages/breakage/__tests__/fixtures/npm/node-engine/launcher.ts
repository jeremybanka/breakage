import { spawnSync } from "node:child_process"

const [shell, ...args] = process.argv.slice(2)
const result = spawnSync(shell!, args, { stdio: "inherit" })
console.error("Launcher cleanup complete")
process.exitCode = result.status ?? 2
