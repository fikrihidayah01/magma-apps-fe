import fs from "node:fs";
import module from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isMainThread } from "node:worker_threads";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "../..");
const REPO_ROOT_URL = `${pathToFileURL(REPO_ROOT).href.replace(/\/$/, "")}/`;

const CANDIDATE_EXTS = [
  "",
  ".ts",
  ".tsx",
  ".mts",
  ".mjs",
  ".js",
  "/index.ts",
  "/index.tsx",
  "/index.js",
];

function resolveFileCandidate(absBase) {
  for (const ext of CANDIDATE_EXTS) {
    const candidate = `${absBase}${ext}`;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

function resolveWithAliases(specifier, context, nextResolve) {
  if (specifier === "next/server") {
    return {
      shortCircuit: true,
      url: new URL("./mockNextServer.mjs", import.meta.url).href,
    };
  }
  if (specifier === "next/headers") {
    return {
      shortCircuit: true,
      url: new URL("./mockNextHeaders.mjs", import.meta.url).href,
    };
  }
  if (specifier.startsWith("@/")) {
    const targetUrl = resolveFileCandidate(path.join(REPO_ROOT, specifier.slice(2)));
    if (targetUrl) {
      return { shortCircuit: true, url: targetUrl };
    }
  }
  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    context.parentURL &&
    context.parentURL.startsWith(REPO_ROOT_URL) &&
    !context.parentURL.includes("/node_modules/") &&
    !context.parentURL.includes("\\node_modules\\")
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const targetUrl = resolveFileCandidate(path.resolve(parentDir, specifier));
    if (targetUrl) {
      return { shortCircuit: true, url: targetUrl };
    }
  }
  return nextResolve(specifier, context);
}

export async function resolve(specifier, context, nextResolve) {
  return resolveWithAliases(specifier, context, nextResolve);
}

if (isMainThread && !globalThis.__APIMAGMA_TS_ALIAS_REGISTERED__) {
  globalThis.__APIMAGMA_TS_ALIAS_REGISTERED__ = true;
  if (typeof module.registerHooks === "function") {
    module.registerHooks({
      resolve(specifier, context, nextResolve) {
        return resolveWithAliases(specifier, context, nextResolve);
      },
    });
  } else if (typeof module.register === "function") {
    module.register(import.meta.url);
  }
}
