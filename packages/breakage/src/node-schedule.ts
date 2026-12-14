import semver from "semver"

/** Adapt a repository-supplied nodejs/Release schedule.json snapshot. */
export function nodeReleaseSchedule(
	schedule: Record<string, { end: string }>,
): (era: string) => string | undefined {
	return (era) =>
		Object.entries(schedule)
			.filter(
				([line]) =>
					/^v\d+(?:\.\d+)?$/.test(line) &&
					semver.intersects(era, line.slice(1)),
			)
			.map(([, release]) => release.end)
			.sort()[0]
}
