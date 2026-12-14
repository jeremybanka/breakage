import { execFileSync, spawnSync } from "node:child_process"
import { mkdirSync, symlinkSync } from "node:fs"
import path from "node:path"
import { afterEach, expect, it } from "bun:test"
import { discover } from "../src/npm/environment.ts"
import { npmCheck, npmTest } from "../src/npm/check.ts"
import { npmPlan, npmExecute, npmVerify } from "../src/npm/matrix.ts"
import { nodeEras, nodePin, nodeRetirements } from "../src/npm/node-engine.ts"
import { supportChanges } from "../src/npm/release.ts"
import { nodeReleaseSchedule } from "../src/node-schedule.ts"
import {
	git,
	npmFixture,
	type NpmFixture,
} from "../tests/public/npm-fixture.ts"

const project = new URL("./fixtures/npm/node-engine/", import.meta.url)
const installed = execFileSync("node", ["-p", "process.versions.node"], {
	encoding: "utf8",
}).trim()
const major = installed.split(".")[0]!
let f: NpmFixture
afterEach(() => f?.clean())

function pin(directory: string, version: string) {
	const runtime = { name: "node", version }
	f.update(`${directory}/package.json`, { devEngines: { runtime } })
	const filename = `${directory}/package-lock.json`
	const lock = JSON.parse(f.read(filename))
	lock.packages[""].devEngines = { runtime }
	f.write(filename, lock)
}

it("discovers authored environments under test and skips copies inside a representative stage", async () => {
	f = npmFixture(project)
	const directory = "test/compatibility/environments/node"
	const busy = "test/compatibility/environments/busy"
	f.copy(directory, busy)
	f.copy(
		`${busy}/package.json`,
		`${busy}/test/test/compatibility/environments/copy/package.json`,
	)
	f.config.representatives = ["**/environments/*"]
	const directories = await discover(f.config, f.directory)
	expect(directories).toEqual(
		[busy, directory].map((dir) => path.join(f.directory, dir)),
	)

	// A broad suite glob must also skip files in the other run's stage.
	symlinkSync(
		process.execPath,
		path.join(f.directory, busy, "test/unreadable-as-a-suite.ts"),
	)
	f.config.suites["engine:node"]!.files = ["test/**/*.ts"]
	pin(directory, installed)
	const report = await npmTest(
		f.config,
		{ representative: directory },
		{ baseDirectory: f.directory },
	)
	expect(report.exitCode, JSON.stringify(report)).toBe(0)
}, 30_000)

it("audits and executes a packed engine-only package, binding observed Node to the matrix plan", async () => {
	f = npmFixture(project, (fixture) =>
		fixture.update("package.json", { engines: { node: `^${major}` } }),
	)
	pin("test/compatibility/environments/node", installed)
	f.copy(
		"test/compatibility/environments/node",
		"test/compatibility/environments/retired",
	)
	pin("test/compatibility/environments/retired", "18.0.0")
	git(f.directory, "add", ".")
	git(f.directory, "commit", "-m", "Declare a Node environment")
	const location = { rootDirectory: f.directory }
	const plan = await npmPlan(
		{
			configs: "breakage.config.ts",
			prepare: () => {
				f.pack(".")
			},
		},
		location,
	)
	expect(plan.formatVersion).toBe(2)
	expect(plan.packages[0]!.audit.engineCoverage?.[0]?.representatives).toEqual([
		"test/compatibility/environments/node",
	])
	expect(plan.packages[0]!.audit.representatives[0]!.node).toEqual({
		pin: installed,
	})
	expect(plan.environments).toHaveLength(1)
	const env = plan.environments[0]!
	expect(env.suites).toEqual(["engine:node"])
	// A representative-local executable must not supersede the provisioned Node.
	const bin = path.join(f.directory, env.representative, "node_modules/.bin")
	mkdirSync(bin, { recursive: true })
	symlinkSync(process.execPath, path.join(bin, "node"))
	const receipt = await npmExecute(plan, env.id, location)
	expect(receipt.exitCode, JSON.stringify(receipt)).toBe(0)
	const result = receipt.report!.representatives[0]!
	expect(result.node).toEqual({ pin: installed, observed: installed })
	const verification = await npmVerify(plan, [receipt], location)
	expect(verification.exitCode).toBe(0)
	expect(verification.warnings?.join()).toContain(
		"Node 18.0.0 is outside declared support",
	)
	delete result.node!.observed
	expect((await npmVerify(plan, [receipt], location)).errors.join()).toContain(
		"Observed Node",
	)
}, 45_000)

it("audits Node pins without provisioning a Node-only environment and rejects the wrong executing runtime", async () => {
	f = npmFixture(project)
	f.config.nodeLauncher = () => {
		throw new Error("unexpected provisioning during audit")
	}
	f.update("package.json", { engines: { node: "^22.18 || ^24" } })
	pin("test/compatibility/environments/node", "22.23.5")
	const options = { baseDirectory: f.directory, coverageOnly: true }
	const report = await npmCheck(f.config, options)
	expect(report.exitCode).toBe(2)
	expect(report.errors).toContain("No representative covers node: ^24.")
	expect(report.engineCoverage?.[0]?.warning).toContain(
		"lowest version 22.18.0",
	)
	f.config.nodeLauncher = () => []
	f.config.prepareCommand = "node --version"
	f.config.artifact = f.pack(".")
	const mismatch = await npmCheck(f.config, { baseDirectory: f.directory })
	expect(mismatch.exitCode).toBe(2)
	expect(mismatch.representatives[0]!.suites[0]?.output).toContain(
		`Expected Node 22.23.5, observed ${installed}`,
	)
}, 30_000)

it("covers peer and Node eras independently with ordinary peer suites", async () => {
	f = npmFixture(undefined, (fixture) =>
		fixture.update("package.json", { engines: { node: "^22 || ^24" } }),
	)
	pin("environments/released-1", "22.0.0")
	pin("environments/released-2", "24.0.0")
	f.config.nodeLauncher = () => []
	// The test provisioner uses the installed Node for the frozen peer preparation.
	f.config.prepareCommand += " --force"
	const report = await npmCheck(f.config, {
		baseDirectory: f.directory,
		coverageOnly: true,
	})
	expect(report.exitCode, JSON.stringify(report)).toBe(0)
	expect(report.coverage).toHaveLength(2)
	expect(report.engineCoverage).toHaveLength(2)
	expect(
		report.representatives.map((r) => r.suites.map((s) => s.peer)),
	).toEqual([["host"], ["host"]])
}, 30_000)

it("excludes retired Node pins from peer checks and coverage while allowing focused tests", async () => {
	f = npmFixture(undefined, (fixture) =>
		fixture.update("package.json", { engines: { node: `^${major}` } }),
	)
	const retired = "environments/released-1"
	pin(retired, "18.0.0")
	pin("environments/released-2", installed)
	const options = { baseDirectory: f.directory }
	const launches: string[] = []
	f.config.nodeLauncher = (version) => {
		launches.push(version)
		return []
	}
	const audit = await npmCheck(f.config, { ...options, coverageOnly: true })
	expect(launches).toEqual([installed])
	expect(audit.exitCode).toBe(2)
	expect(audit.errors).toContain("No representative covers host: ^1.")
	expect(audit.coverage[0]?.representatives).toEqual([])

	const active = "environments/released-current"
	f.copy(retired, active)
	pin(active, installed)
	const report = await npmCheck(f.config, options)
	expect(report.exitCode, JSON.stringify(report)).toBe(0)
	expect(report.coverage[0]?.representatives).toEqual([active])
	expect(report.representatives[0]).toMatchObject({
		status: "skipped",
		node: { pin: "18.0.0" },
		suites: [],
		warnings: ["Node 18.0.0 is outside declared support."],
	})
	expect(launches).not.toContain("18.0.0")

	git(f.directory, "add", ".")
	git(f.directory, "commit", "-m", "Retire Node 18")
	const location = { rootDirectory: f.directory }
	const plan = await npmPlan(
		{
			configs: "breakage.config.ts",
			prepare: ({ archives }) => {
				for (const archive of archives) f.pack(archive.directory)
			},
		},
		location,
	)
	expect(plan.environments.map((env) => env.representative)).toEqual([
		"environments/released-2",
		active,
	])
	const receipts = await Promise.all(
		plan.environments.map((env) => npmExecute(plan, env.id, location)),
	)
	const verification = await npmVerify(plan, receipts, location)
	expect(verification.exitCode, JSON.stringify(verification)).toBe(0)
	expect(verification.warnings?.join()).toContain(
		`${retired}: Node 18.0.0 is outside declared support.`,
	)

	// An explicit request still provisions the retired pin and checks its identity.
	f.config.prepareCommand += " --force"
	const focused = await npmTest(f.config, { representative: retired }, options)
	expect(launches.at(-1)).toBe("18.0.0")
	expect(focused.representatives[0]?.suites[0]?.output).toContain(
		`Expected Node 18.0.0, observed ${installed}`,
	)
}, 30_000)

it("reads the Node probe from stdout even when the launcher logs to stderr on exit", async () => {
	f = npmFixture(project)
	pin("test/compatibility/environments/node", installed)
	f.config.nodeLauncher = () => ["node", path.join(f.directory, "launcher.ts")]
	const report = await npmTest(
		f.config,
		{ representative: "test/compatibility/environments/node" },
		{ baseDirectory: f.directory },
	)
	expect(report.exitCode, JSON.stringify(report)).toBe(0)
	expect(report.representatives[0]?.node?.observed).toBe(installed)
	expect(report.representatives[0]?.suites[0]?.output).toContain(
		"Launcher cleanup complete",
	)
}, 30_000)

it("validates bounded alternatives, exact runtime pins, support changes and schedule dates", async () => {
	expect(() => nodeEras("^22 || >=24")).toThrow("Unbounded")
	expect(() => nodeEras("*")).toThrow("Unbounded")
	expect(nodeEras(">=22 <23 || 24.x")).toHaveLength(2)
	const pkg = { name: "example", version: "1.0.0" }
	expect(() => nodePin(pkg)).toThrow("exact Node")
	expect(() =>
		nodePin({
			...pkg,
			devEngines: { runtime: { name: "node", version: "^22" } },
		}),
	).toThrow("exact Node")
	const before = { ...pkg, engines: { node: ">=22" } }
	const after = { ...pkg, engines: { node: "^22 || ^24" } }
	expect(supportChanges(before, after)).toEqual([
		{
			engine: "node",
			previous: ">=22",
			current: "^22 || ^24",
			reason: "narrowed-range",
		},
	])
	expect(
		supportChanges(after, { ...pkg, engines: { node: "^22 || ^24 || ^26" } }),
	).toEqual([])
	const resolveEnd = nodeReleaseSchedule({
		v22: { end: "2000-01-01" },
		v24: { end: "2999-01-01" },
	})
	f = npmFixture(project)
	f.config.nodeRetirement = { leadDays: 30, resolveEnd }
	expect(await nodeRetirements(f.config, ["^22", "^24"])).toEqual([
		"Node ^22 end of support: 2000-01-01.",
	])
	f.copy("scheduled.config.ts", "breakage.config.ts")
	const scheduled = spawnSync(
		"node",
		[
			path.resolve(import.meta.dirname, "../dist/breakage.x.js"),
			"npm",
			"retirements",
			"--json",
		],
		{ cwd: f.directory, encoding: "utf8" },
	)
	expect(scheduled.status, scheduled.stderr + scheduled.stdout).toBe(1)
	expect(JSON.parse(scheduled.stdout).warnings).toEqual([
		"Node ^26 end of support: 2000-01-01.",
	])
})
