import assert from "node:assert/strict"
import { createRequire } from "node:module"

const packed = createRequire(import.meta.url)(`node-engine-fixture`)
assert.equal(packed.runtime, process.versions.node)
