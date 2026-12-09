import type { NpmConfig } from "breakage"

const config: NpmConfig = {
	artifact: "artifacts/node-engine-fixture-1.0.0.tgz",
	representatives: "test/compatibility/environments/*",
	lockfile: "package-lock.json",
	prepareCommand: "npm ci --offline --no-audit --no-fund",
	installCommand:
		"npm install --offline --package-lock=false --no-audit --no-fund",
	suites: {
		"engine:node": {
			files: ["test/compatibility/contracts/*.ts"],
			command: "node test/compatibility/contracts/check.ts",
		},
	},
	baseline: {},
}
export default { npm: config }
