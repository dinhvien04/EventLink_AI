import assert from "node:assert/strict";
import { test } from "node:test";
import * as client from "../../src/server/db/client.ts";

const oldUrl = "postgresql://owner:placeholder@old.example/neondb";
const runtimeUrl = "postgresql://runtime:placeholder@new.example/neondb";
test("restricted Neon runtime URL takes precedence over retained legacy credentials", () => {
  assert.equal(client.selectNeonUrl({ WORKSPACE_DB_PROVIDER:"neon", WORKSPACE_RUNTIME_DATABASE_URL:runtimeUrl, DATABASE_URL:oldUrl }),runtimeUrl);
  assert.equal(client.selectNeonUrl({ WORKSPACE_DB_PROVIDER:"neon", DATABASE_URL:oldUrl }),oldUrl);
  assert.equal(client.selectNeonUrl({}),undefined);
});
test("explicit empty runtime URL never falls back to legacy credentials", () => {
  for(const value of ["","   "]) assert.throws(() => client.selectNeonUrl({WORKSPACE_RUNTIME_DATABASE_URL:value,DATABASE_URL:oldUrl}),/runtime database/i);
});
test("D1 remains explicit; conflicting runtime database config fails closed", () => {
  assert.equal(client.selectNeonUrl({WORKSPACE_DB_PROVIDER:"d1",DATABASE_URL:oldUrl}),undefined);
  assert.throws(() => client.selectNeonUrl({WORKSPACE_DB_PROVIDER:"d1",WORKSPACE_RUNTIME_DATABASE_URL:runtimeUrl}),/runtime database/i);
});
