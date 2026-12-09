import type { NpmConfig } from "breakage"

const config: NpmConfig = {
	artifact: "artifacts/node-engine-fixture-1.0.0.tgz",
	representatives: "environments/*",
	lockfile: "package-lock.json",
	prepareCommand: "npm ci --offline --no-audit --no-fund",
	installCommand:
		"npm install --offline --package-lock=false --no-audit --no-fund",
	suites: {
		"engine:node": {
			files: ["contracts/*.ts"],
			command: "node contracts/check.ts",
		},
	},
	baseline: {},
}
export default { npm: config }
