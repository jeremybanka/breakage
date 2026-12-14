import { spawn } from "node:child_process"
import path from "node:path"

export type CommandLauncher = {
	argv: readonly string[]
	env?: NodeJS.ProcessEnv
}
export type CommandResult = { code: number; output: string }

/** Capture output per environment so parallel runs cannot interleave their reports. */
export async function command(
	commandLine: string,
	cwd: string,
	launcher?: CommandLauncher,
): Promise<CommandResult & { stdout: string }> {
	if (typeof commandLine !== `string` || !commandLine.trim())
		throw new Error(`Commands must be nonempty shell strings.`)
	return await new Promise((resolve, reject) => {
		const argv = launcher?.argv ?? []
		const shell =
			process.platform === `win32`
				? (process.env.ComSpec ?? `cmd.exe`)
				: `/bin/sh`
		const shellArgs = process.platform === `win32` ? [`/d`, `/s`, `/c`] : [`-c`]
		const child = spawn(
			argv[0] ?? commandLine,
			argv.length ? [...argv.slice(1), shell, ...shellArgs, commandLine] : [],
			{
				cwd,
				shell: !argv.length,
				env: {
					...process.env,
					...launcher?.env,
					NODE_PATH: ``,
					PATH: [
						path.join(cwd, `node_modules/.bin`),
						path.join(cwd, `../node_modules/.bin`),
						process.env.PATH,
					].join(path.delimiter),
				},
				stdio: [`ignore`, `pipe`, `pipe`],
			},
		)
		// Keep machine-readable stdout separate from the combined diagnostics.
		let output = ``
		let stdout = ``
		const append = (previous: string, chunk: string) =>
			(previous + chunk).slice(-1_000_000)
		child.stdout.on(`data`, (chunk: Buffer) => {
			const text = chunk.toString()
			stdout = append(stdout, text)
			output = append(output, text)
		})
		child.stderr.on(`data`, (chunk: Buffer) => {
			output = append(output, chunk.toString())
		})
		child.on(`error`, reject)
		child.on(`close`, (code, signal) =>
			resolve({ code: signal ? 2 : (code ?? 2), output, stdout }),
		)
	})
}

export async function prepare(
	commandLine: string,
	cwd: string,
	launcher?: CommandLauncher,
): Promise<void> {
	const result = await command(commandLine, cwd, launcher)
	if (result.code !== 0)
		throw new Error(
			`Command failed (${result.code}) in ${cwd}: ${commandLine}\n${result.output}`,
		)
}

export function errorMessage(error: unknown): string {
	return error instanceof Error
		? `${error.message}${error.cause ? `\n${errorMessage(error.cause)}` : ``}`
		: String(error)
}
