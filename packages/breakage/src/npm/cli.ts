import path from "node:path"

import { type } from "arktype"
import type { OptionsGroup } from "comline"
import { options, parseBooleanOption } from "comline"

import { configOptions, defaultConfig, loadConfig } from "../config.ts"

import { formatNpmReport, npmCheck, npmTest } from "./check.ts"
import { errorMessage } from "../task.ts"
import { readManifest } from "./manifest.ts"
import { nodeEras, nodeRetirements } from "./node-engine.ts"
import { validateConfig } from "./config.ts"
import type { NpmTestSelection } from "./types.ts"

type CommonOptions = {
	config?: string | undefined
	json?: boolean | undefined
	release?: import("../release.ts").ReleaseConfig
	npm?: import("./types.ts").NpmConfig
	npmMatrix?: import("./matrix-model.ts").NpmMatrixConfig
}
type CheckOptions = CommonOptions & { coverageOnly?: boolean | undefined }
type TestOptions = CommonOptions & { representative?: string | undefined }

const common = {
	release: configOptions.optionConfigs.release,
	npm: configOptions.optionConfigs.npm,
	npmMatrix: configOptions.optionConfigs.npmMatrix,
	config: {
		schema: type(`string`),
		required: false,
		description: `Configuration file (defaults to breakage.config.ts).`,
		example: `--config ./breakage.config.ts`,
		completion: { fileSystem: `files` as const, repeatable: false },
	},
	json: {
		schema: type(`boolean`),
		required: false,
		description: `Emit the structured result.`,
		example: `--json`,
		parse: parseBooleanOption,
	},
}

const commonSchema = {
	"config?": `string`,
	"json?": `boolean`,
	"release?": configOptions.optionsSchema.get(`release`),
	"npm?": configOptions.optionsSchema.get(`npm`),
	"npmMatrix?": configOptions.optionsSchema.get(`npmMatrix`),
} as const

export const npmCheckManual: OptionsGroup<CheckOptions> = options(
	`Check npm peer compatibility and changes in declared support.`,
	type({ ...commonSchema, "coverageOnly?": `boolean` }),
	{
		...common,
		coverageOnly: {
			schema: type(`boolean`),
			aliases: [`coverage-only`],
			required: false,
			description: `Audit coverage and support changes without executing assertions.`,
			example: `--coverage-only`,
			parse: parseBooleanOption,
		},
	},
)

export const npmRetirementManual: OptionsGroup<CommonOptions> = options(
	`Check declared Node eras against the configured end-of-support schedule.`,
	type(commonSchema),
	common,
)

export const npmTestManual: OptionsGroup<TestOptions> = options(
	`Run current contracts in matching complete peer environments.`,
	type({ ...commonSchema, "representative?": `string` }),
	{
		...common,
		representative: {
			schema: type(`string`),
			required: false,
			description: `Select an exact configured representative path relative to the package.`,
			example: `--representative test/compatibility/environments/react-19`,
			completion: { fileSystem: `directories`, repeatable: false },
		},
	},
)

export async function runNpmCli(
	action: `check` | `test` | `retirements`,
	opts: CheckOptions & TestOptions,
	peerSelection?: { peer: string; range: string },
): Promise<number> {
	try {
		const filename = path.resolve(opts.config ?? defaultConfig(process.cwd()))
		const config = (await loadConfig(filename)).npm
		validateConfig(config)
		if (action === `retirements`) {
			if (!config.nodeRetirement)
				throw new Error(
					`Configure npm.nodeRetirement for scheduled retirement checks.`,
				)
			const manifest = await readManifest(
				path.resolve(
					path.dirname(filename),
					config.packageDirectory ?? `.`,
					`package.json`,
				),
			)
			const warnings = await nodeRetirements(
				config,
				nodeEras(manifest.engines?.node),
			)
			const exitCode = warnings.length ? 1 : 0
			process.stdout.write(
				opts.json
					? `${JSON.stringify({ exitCode, warnings })}\n`
					: `${warnings.join(`\n`) || `No Node eras due for retirement.`}\n`,
			)
			return exitCode
		}
		let selection: NpmTestSelection | undefined
		if (action === `test`) {
			if (peerSelection && opts.representative)
				throw new Error(`Choose a peer range or a representative, not both.`)
			selection =
				peerSelection ??
				(opts.representative
					? { representative: opts.representative }
					: undefined)
			if (!selection)
				throw new Error(
					`Use npm test <peer> <range> or npm test --representative <path>.`,
				)
		}
		const options = {
			baseDirectory: path.dirname(filename),
			coverageOnly: opts.coverageOnly ?? false,
		}
		const report = selection
			? await npmTest(config, selection, options)
			: await npmCheck(config, options)
		process.stdout.write(
			opts.json
				? `${JSON.stringify(report, null, 2)}\n`
				: formatNpmReport(report),
		)
		return report.exitCode
	} catch (error) {
		const message = errorMessage(error)
		process.stdout.write(
			opts.json
				? `${JSON.stringify({ exitCode: 2, errors: [message] })}\n`
				: `npm setup error: ${message}\n`,
		)
		return 2
	}
}
