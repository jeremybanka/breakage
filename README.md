# Breakage

Run yesterday’s tests against tomorrow’s release.

Breakage runs the public tests from your latest release against your current implementation to detect breaking changes before you ship them. A shared TypeScript release model acknowledges intentional breaks by comparing intended versions with the released baseline, including before and after Changesets versioning. Configuration is TypeScript-only, with function release hooks and string test commands.

```sh
npx breakage \
  --tagPattern="refs/tags/my-library@" \
  --testPattern="tests/public/**/*" \
  --testCommand="npm run test:public"
```

See the [package documentation](packages/breakage/README.md) for configuration, consumer contracts, shell completion, and migration from break-check.

For independently released npm packages, the optional [`breakage npm` commands](packages/breakage/npm.md) run consumer contracts against packed packages in pinned peer and Node environments. The [Vitest example](packages/breakage/npm.md#start-with-released-peers) shows how a regular test can also serve as a compatibility contract. The optional [matrix protocol](packages/breakage/npm.md#ci-and-caching) audits packages, prepares one portable archive bundle, executes each environment, and verifies complete matching receipts across runners. The [accepted specification](docs/npm-compatibility-spec.md) records the design and release-intent contract.

## Development

```sh
mise trust
mise install
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm build
```

The publishable package lives in `packages/breakage`. The private root contains workspace infrastructure. Vite Plus handles task orchestration and static checks, dprint formats the workspace, and Bun runs the package's integration tests. Dependency installation configures Git hooks. See [repository commands](docs/commands.md).

## Checking breakage with breakage

`pnpm test:public` uses Vite Plus prerequisites to build `breakage` and `@breakage/changesets`, then runs current consumer contracts against their public package exports and the built CLI. It does not prepare private fixtures. The released assertions do not depend on internal source paths. The suite covers compatible and incompatible changes, release intent, CLI exit statuses and configuration, baseline replay, and restoration of tests while preserving unrelated files, the Git index, and stashes. Each scenario uses a disposable repository with a local bare origin.

`pnpm test:breakage` uses the exact published `breakage@0.8.2` installed as `breakage-supervisor` to resolve the newest `breakage@` release on origin, pin its commit in `.breakage/baseline.json`, and replay its public contracts against current source. The restore pattern includes the entire `packages/breakage/tests/public/` directory, including fixture and observation code. The candidate runs only inside the contracts' disposable repositories; the public command never invokes the outer compatibility command. Run this from a clean checkout. CI runs all current public and private tests together in the Tests job and released contracts independently in the Breakage job, without caching the compatibility result.

**Baseline bootstrap:** releases 0.8.1, 0.8.2, and 0.8.3 predate these contracts. Only their exact recorded tag/commit pairs may finish with a `BOOTSTRAP ONLY` notice and CI job summary saying historical compatibility was not established. The patch changeset accompanying this suite creates the first release baseline when published. From that release onward, a missing suite fails; missing tags, discovery errors, dirty checkouts, and other inconclusive results also fail. The bootstrap exception is never a compatibility claim. Remove the three-entry allowlist after the first contract-bearing release is published. The pinned supervisor's legacy hook stays disabled in its adapter. Before replay, the gate resolves the candidate's Changesets version (or versioned manifest) and compares it with the exact baseline manifest using `beforeV1: "minor"`. A breaking delta permits released contract failures with an explicit notice that compatibility was not established; it cannot turn missing baselines, missing tests, or inconclusive checks into success.

The supervisor dependency is deliberately pinned independently of the candidate and excluded from automatic Renovate updates. Review supervisor upgrades separately, retaining the bootstrap policy and validating historical replay and restoration.

`pnpm test:breakage:npm` builds and packs `breakage` and [`@breakage/changesets`](packages/changesets/README.md), then installs them into two locked Changesets environments. `changesets-3.0.0` pins CLI 3.0.0 and each direct integration library at the minimum of its supported major: assemble-release-plan 7.0.0, config 4.0.0, pre 3.0.0, read 1.0.0, and get-packages 3.0.0. Renovate preserves those pins. `changesets-3.x` tracks current releases within those majors, including CLI 3; its manifest uses exact versions and its lockfile makes preparation reproducible. Contracts verify the integration resolves those pinned libraries and exercise dependency propagation, prerelease state, real versioning, TypeScript configuration, and malformed configuration. A fresh consumer first verifies release planning without the CLI or explicit internal dependencies, then adds the CLI for versioning checks, and a separate core consumer verifies imports, CLI help, and configuration without the integration or its libraries. These are ordinary dependency compatibility checks, not peer-range coverage checks. CI requires them in the Package job; there is no workflow matrix generation.

## Releases

The first release as `breakage` is **0.8.1**, continuing the version of the last `break-check` release. Its rename and migration notes are recorded directly in the [0.8.1 changelog entry](packages/breakage/CHANGELOG.md#081); there is no pending version bump for this first publication. Subsequent consumer-visible changes use `pnpm change`. Before 1.0.0, use patch changesets for features and fixes and minor changesets for breaking changes.

The release workflow activates when `CHANGESETS_APP_CLIENT_ID` is set. Configure the matching `CHANGESETS_APP_PK_QXHA` secret, grant the app contents and pull request write permissions, and configure npm trusted publishing for `breakage` from this repository. `pnpm release:publish` builds only the publishable `breakage` package before Changesets publishes it.

The optional Renovate workflow uses `RENOVATE_APP_CLIENT_ID` and `RENOVATE_APP_PK_K6TH`. Vite Plus upgrades follow the official migration path.

## History

Breakage was developed as `break-check` in [Wayforge](https://github.com/jeremybanka/wayforge). This repository includes 722 package-history commits dating back to March 2024 and all 52 `break-check@` release tags, followed by the package's move and rename. The original scaffold remains in the ancestry. See the [history guide](docs/history/README.md) for commit mappings and commands to inspect earlier releases.

## License

[MPL-2.0](LICENSE).
