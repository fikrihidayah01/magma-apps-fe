import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { REPO_ROOT, resolve } from "./helpers/tsAliasRegister.mjs";

test("tsAliasRegister resolve() handles next mocks, @/ aliases, local relatives, and node_modules passthrough", async () => {
  const passthroughSentinel = { url: "file:///passthrough", shortCircuit: true };
  const nextResolve = async () => passthroughSentinel;

  const nextServer = await resolve("next/server", {}, nextResolve);
  assert.equal(nextServer.shortCircuit, true);
  assert.equal(nextServer.url.endsWith("/tests/helpers/mockNextServer.mjs"), true);

  const nextHeaders = await resolve("next/headers", {}, nextResolve);
  assert.equal(nextHeaders.shortCircuit, true);
  assert.equal(nextHeaders.url.endsWith("/tests/helpers/mockNextHeaders.mjs"), true);

  const aliasResolved = await resolve("@/lib/geo/wmsConfig", {}, nextResolve);
  assert.equal(aliasResolved.shortCircuit, true);
  assert.equal(aliasResolved.url, pathToFileURL(path.join(REPO_ROOT, "lib", "geo", "wmsConfig.ts")).href);

  const testParentUrl = pathToFileURL(path.join(REPO_ROOT, "tests", "sample.test.mjs")).href;
  const relResolved = await resolve("../lib/geo/wmsConfig", { parentURL: testParentUrl }, nextResolve);
  assert.equal(relResolved.shortCircuit, true);
  assert.equal(relResolved.url, aliasResolved.url);

  const nodeModulesParent = pathToFileURL(
    path.join(REPO_ROOT, "node_modules", "pkg", "index.js")
  ).href;
  const nmPassthrough = await resolve("./sub", { parentURL: nodeModulesParent }, nextResolve);
  assert.equal(nmPassthrough, passthroughSentinel);
});
