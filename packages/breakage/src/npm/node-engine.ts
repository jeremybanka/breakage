import semver from "semver"
import type { Manifest } from "./manifest.ts"
import { eras, isExactVersion, record } from "./manifest.ts"
import type { NpmConfig } from "./types.ts"

export function nodeEras(range: string | undefined): string[] {
	if (range === undefined) return []
	const alternatives = eras(range)
	for (const era of alternatives) {
		const [comparators] = new semver.Range(era).set
		if (
			!comparators?.some(
				({ operator, value }) =>
					operator === `<` ||
					operator === `<=` ||
					(operator === `` && value !== ``),
			)
		)
			throw new Error(
				`Unbounded engines.node era: ${era}. Declare supported Node majors explicitly.`,
			)
	}
	return alternatives
}

export function nodePin(manifest: Manifest): string {
	const runtime = manifest.devEngines?.runtime
	const entries = Array.isArray(runtime) ? runtime : [runtime]
	const pins = entries.filter((entry) => record(entry) && entry.name === `node`)
	const version: unknown = pins[0]?.version
	if (pins.length !== 1 || !isExactVersion(version))
		throw new Error(
			`${manifest.name} must pin one exact Node version in devEngines.runtime.`,
		)
	return version
}

export async function nodeRetirements(
	config: NpmConfig,
	ranges: string[],
): Promise<string[]> {
	const schedule = config.nodeRetirement
	if (!schedule) return []
	const deadline = Date.now() + schedule.leadDays * 86_400_000
	const warnings: string[] = []
	for (const era of ranges) {
		const end = await schedule.resolveEnd(era)
		if (end === undefined) continue
		const date = Date.parse(end)
		if (
			!/^\d{4}-\d{2}-\d{2}$/.test(end) ||
			!Number.isFinite(date) ||
			new Date(date).toISOString().slice(0, 10) !== end
		)
			throw new Error(`Invalid Node end-of-support date for ${era}: ${end}.`)
		if (date <= deadline) warnings.push(`Node ${era} end of support: ${end}.`)
	}
	return warnings
}
