import path from "node:path"
import { type } from "arktype"

import { releaseSchema, rejectCertificationOptions } from "../release.ts"

import { eras, packageName, record } from "./manifest.ts"
import type { NpmConfig } from "./types.ts"

export const npmSuiteSchema = type({
	"+": `reject`,
	files: `string[]`,
	command: `string`,
})
export const npmConfigSchema = type({
	"+": `reject`,
	"release?": releaseSchema,
	"packageDirectory?": `string`,
	artifact: `string`,
	representatives: `string | string[]`,
	lockfile: `string`,
	prepareCommand: `string`,
	"installCommand?": `string`,
	"nodeLauncher?":
		type(`Function`).as<(version: string) => readonly string[]>(),
	"nodeRetirement?": {
		"+": `reject`,
		leadDays: `number.integer >= 0`,
		resolveEnd:
			type(`Function`).as<
				(era: string) => string | undefined | Promise<string | undefined>
			>(),
	},
	suites: { "[string]": npmSuiteSchema },
	"localPeers?": {
		"[string]": { "+": `reject`, directory: `string`, artifact: `string` },
	},
	baseline: {
		"+": `reject`,
		"tagPattern?": `string`,
		"baselineFile?": `string`,
	},
})

function nonempty(value: unknown): value is string {
	return typeof value === `string` && value.trim().length > 0
}

export function validateConfig(value: unknown): asserts value is NpmConfig {
	if (!record(value)) throw new Error(`Configuration must have an npm object.`)
	rejectCertificationOptions(value)
	if (record(value.baseline) && `firstRelease` in value.baseline)
		throw new Error(
			`npm.baseline.firstRelease has been removed. Configure tagPattern or {} to discover first-release status from release history on origin.`,
		)
	npmConfigSchema.assert(value)
	for (const key of [`artifact`, `lockfile`] as const) {
		if (!nonempty(value[key]))
			throw new Error(`npm.${key} must be a nonempty string.`)
	}
	if (
		path.isAbsolute(value.lockfile as string) ||
		(value.lockfile as string).split(/[\\/]/).includes(`..`)
	) {
		throw new Error(`npm.lockfile must stay inside each representative.`)
	}
	if (!nonempty(value.prepareCommand))
		throw new Error(
			`npm.prepareCommand must be a nonempty shell command string.`,
		)
	if (value.installCommand !== undefined && !nonempty(value.installCommand))
		throw new Error(`Invalid npm.installCommand.`)
	for (const key of [`packageDirectory`] as const) {
		if (value[key] !== undefined && !nonempty(value[key]))
			throw new Error(`Invalid npm.${key}.`)
	}
	const globs =
		typeof value.representatives === `string`
			? [value.representatives]
			: value.representatives
	if (
		!Array.isArray(globs) ||
		!globs.length ||
		globs.some((glob: unknown) => !nonempty(glob))
	) {
		throw new Error(`npm.representatives must contain directory globs.`)
	}
	if (!record(value.suites) || !Object.keys(value.suites).length)
		throw new Error(
			`Configure at least one npm suite using a peer name or engine:node.`,
		)
	for (const [peer, suite] of Object.entries(value.suites)) {
		if (
			(peer !== `engine:node` && !packageName(peer)) ||
			!record(suite) ||
			!nonempty(suite.command) ||
			!Array.isArray(suite.files) ||
			!suite.files.length ||
			suite.files.some((file: unknown) => !nonempty(file))
		) {
			throw new Error(`Invalid npm suite for ${peer}.`)
		}
	}
	if (
		!record(value.baseline) ||
		Object.entries(value.baseline).some(
			([key, item]) =>
				![`tagPattern`, `baselineFile`].includes(key) || !nonempty(item),
		)
	) {
		throw new Error(
			`Configure npm.baseline with tagPattern/baselineFile or {} for default release history.`,
		)
	}
	if (value.localPeers !== undefined) {
		if (!record(value.localPeers)) throw new Error(`Invalid npm.localPeers.`)
		for (const [peer, local] of Object.entries(value.localPeers)) {
			if (
				!packageName(peer) ||
				!record(local) ||
				!nonempty(local.directory) ||
				!nonempty(local.artifact)
			) {
				throw new Error(`Invalid local peer ${peer}.`)
			}
		}
	}
}

export function validatePeerRanges(peers: Record<string, string>): void {
	for (const range of Object.values(peers)) eras(range)
}
