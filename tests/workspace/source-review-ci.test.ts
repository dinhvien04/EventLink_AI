import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The existing CI glob discovers .test.ts. Keep the actual offline review
// validator and adversarial tests dependency-free and runnable with Node alone.
test("source review manifest offline tests", () => {
  const result = spawnSync(process.execPath, [
    "--test",
    fileURLToPath(new URL("./source-review.test.mjs", import.meta.url)),
  ], { encoding: "utf8", timeout: 15_000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, [result.stdout, result.stderr].join("\n"));
});
