# kd_clients — Deno → Node.js Migration Plan

**Repo:** `KinsonDigital/kd_clients` (TypeScript HTTP client library, ~9,400 LOC across ~100 TS files)
**Date:** 2026-12-03
**Deliverable of this document:** a decision-complete, ordered conversion spec. An implementer unfamiliar with the original discussion can execute top-to-bottom without making design decisions.

> Note: on approval this document is saved as `node-migration-plan.md` in the repo root, per request.

---

## 1. Context (literal ask)

Convert the entire project from the Deno platform to Node.js: the application (library) code, the dev scripts, and the CI/CD scripts and CI/CD workflows. Produce an ordered, comprehensive conversion plan. This document is that plan plus the verified current-state assessment it is based on.

## 2. Current-state assessment (all facts verified this session)

### 2.1 What Deno provides today (everything that must be replaced)

| Concern | Today | Location |
|---|---|---|
| Manifest + version + exports | `deno.json` (`name`, `version: 1.0.0-preview.16`, `exports` map) | repo root |
| Dependency resolution + lockfile | `deno.json` `imports` (import map: `jsr:` packages + 9 internal aliases) + `deno.lock` | repo root |
| Internal import aliases | `@core/`, `@gh-clients/`, `@gh-errors/`, `@gh-rest-models/` (= `core/Models/`), `@gh-ql-models/`, `@pkg-clients/`, `@pkg-errors/`, `@other-clients/`, `@other-errors/`, `@cicd/core/` | ~200 import lines |
| Tasks | `deno task check|test|lint|format|format-check|reload-cache|check-all|create-pr|prep-prev-release` | `deno.json` |
| Type check / lint / format | `deno check` / `deno lint` / `deno fmt` (tabs, indent 4, width 130, semicolons, double quotes; fmt excludes `*.md|*.json|*.js|*.yml|*.yaml`) | `deno.json` |
| Test runner + assertions + mocking | `Deno.test`, `@std/assert` (`assertEquals`, `assertRejects`), `@std/testing/mock` (`stub`, `assertSpyCalls`) | `tests/*.ts` (6 files) |
| Runtime APIs in library | `Deno.removeSync` (`ReleaseClient.ts:544`), `Deno.writeFileSync` (`:580`), `Deno.readFileSync` (`:752`); `@std/fs` (`ensureDirSync`, `existsSync`), `@std/path` (`basename`, `extname`, `isAbsolute`), `@std/encoding/base64` (`decodeBase64`, `encodeBase64`) | 3 library files |
| Runtime APIs in scripts | `Deno.env.get`, `Deno.exit`, `Deno.cwd`, `Deno.readTextFileSync`, `Deno.writeTextFileSync` | `.github/cicd/**`, `dev-tools/**` |
| Publishing | `deno publish` → JSR (`id-token: write` OIDC in release workflow) | `release.yml` |
| CI runtime | `denoland/setup-deno@v2` + `vars.DENO_VERSION` in all 4 workflows | `.github/workflows/` |
| Dev task runner | `jsr:@kinsondigital/sprocket@3.0.0` (deno-only CLI) runs `dev-tools/sprocket-config.ts` jobs (`Create-PR`, `Prep-Prev-Release`) | `deno.json` tasks |
| Editor integration | `deno.enable`, `denoland.vscode-deno`, deno-based launch configs | `.vscode/*` |
| Remote org scripts | `deno run <https-url>` of `close-milestone.ts` and `send-release-tweet.ts` hosted by org infra (`SCRIPT_BASE_URL` vars) | `release.yml` (last 2 steps) |

### 2.2 Verified facts that shape the conversion

1. **Node runs TS natively**: type stripping is stable since Node v24.12 (no flag, no warning). The `--experimental-transform-types` flag was **removed** in Node 26 — strip-only mode is the permanent model. It supports only *erasable* TypeScript syntax.
2. **`core/Enums.ts` is the only non-erasable syntax in the library** (14 enums). No parameter properties, no namespaces, no `import.meta` in library code. Reverse enum mapping (`Enum[value]`) and `Object.values/keys` over enums are **never used** anywhere (verified) — enums convert safely.
3. **JSR npm-compatibility tarballs contain transpiled JS + generated `.d.ts`** (verified against jsr.io/docs/npm-compatibility). A pnpm-installed JSR package runs on plain Node — no TS-in-node_modules problem, no bootstrap npm publish needed.
4. **JSR packages cannot be published via `npm publish`** — only `jsr publish` or `deno publish`. The release job already needs Deno for the two remote org scripts, so `deno publish` is kept at zero extra cost.
5. **All relative imports already use explicit `.ts` extensions** (deno style) — exactly what Node ESM + `rewriteRelativeImportExtensions` requires. No extension fixes needed.
6. `dev-tools/create-pr.ts` and `prep-prev-release.ts` import via **full `jsr:` URLs** (no import-map aliases), so deleting `deno.json` does not break them. `prep-prev-release.ts` reads/writes the **version** in `deno.json` (`import denoConfig from "../deno.json"`; `denoConfig.version = releaseVersion`; `Deno.writeTextFileSync("./deno.json", ...)`), and `prepare-release-settings.json` points `versionFilePath` at `./deno.json` — all must move to `package.json`.
7. `.github/cicd/scripts/get-version.ts` imports `../../../deno.json` to emit `version=` to `GITHUB_OUTPUT` — must read `package.json`.
8. Tests construct plain-object models and stub instance methods (`stub(sut, "requestGET", fn)`) — maps 1:1 onto `node:test`'s `t.mock.method`.
9. `console.log("%c…", "color: …")` styling is used in `GitHubClient.showRateLimitWarning` and `jsr-pkg-version-does-not-exist.ts` — Node prints `%c` literally; must be flattened to plain text.
10. Library runtime globals used: `fetch`, `Response`, `Headers`, `Blob` — all built into Node ≥ 18. No polyfills needed.
11. Renovate config extends the org-level config; no repo-local deno manager settings exist. pnpm lockfiles are autodetected by Renovate.

## 3. Locked decisions (user-confirmed)

| Decision | Choice |
|---|---|
| Publishing | **Both** — npm package (tsc → `dist/` + types) **and** JSR (TS sources) via the existing `deno publish` |
| TS execution | **Native Node** (Node ≥ 24.12): enums → erasable `const` objects, relative imports, `erasableSyntaxOnly` |
| Package manager | **pnpm** (pinned via `packageManager` field) |
| Org-shared tooling | **Hybrid** — `dev-tools` keep sprocket/Deno; the 2 remote `deno run <url>` release steps stay; everything else is Node |

Consequences already baked into the plan: keep `deno publish` for JSR (Deno is in the release job anyway per the hybrid decision); do **not** introduce tsx; do **not** keep `deno.json` as a second version source; do **not** reimplement sprocket/release-notes generation; do **not** touch `dev-tools/create-pr.ts` or `sprocket-config.ts`.

## 4. Approach — ordered phases (repo is verifiably green at each phase end)

### Phase 0 — Baseline (read-only)

Run `deno task check-all` and `deno task test`. Record results. Everything later is diffed against this green state.

### Phase 1 — Package foundation (additive only; Deno still fully works)

1. Create **`package.json`**:
   ```jsonc
   {
     "name": "@kinsondigital/kd-clients",
     "version": "1.0.0-preview.16",
     "type": "module",
     "engines": { "node": ">=24.12.0" },
     "packageManager": "pnpm@<pin current latest 10.x>",
     "exports": {
       ".": "./dist/mod.js",
       "./packaging": "./dist/PackageClients/mod.js",
       "./social": "./dist/OtherClients/mod.js",
       "./github": "./dist/GitHubClients/mod.js",
       "./core": "./dist/core/mod.js",
       "./github/errors": "./dist/GitHubClients/Errors/mod.js",
       "./github/models": "./dist/core/Models/mod.js"
     },
     "files": ["dist"],
     "scripts": {
       "check": "tsc --noEmit",
       "build": "tsc -p tsconfig.build.json",
       "test": "node --test \"tests/*Tests.ts\"",
       "lint": "eslint .",
       "format": "prettier --write .",
       "format-check": "prettier --check .",
       "check-all": "pnpm run check && pnpm run lint && pnpm run format-check",
       "create-pr": "deno run -A jsr:@kinsondigital/sprocket@3.0.0 run-job ./dev-tools/sprocket-config.ts --job-name Create-PR",
       "prep-prev-release": "deno run -A jsr:@kinsondigital/sprocket@3.0.0 run-job ./dev-tools/sprocket-config.ts --job-name Prep-Prev-Release"
     },
     "dependencies": {
       "@kinsondigital/kd-clients": "npm:@jsr/kinsondigital__kd-clients@^1.0.0-preview.15",
       "@nexterias/twitter-api-fetch": "npm:@jsr/nexterias__twitter-api-fetch@^3.0.1"
     },
     "devDependencies": {
       "@types/node": "<latest 24.x>",
       "eslint": "^9",
       "prettier": "^3",
       "typescript": "^5.9",
       "typescript-eslint": "^8"
     }
   }
   ```
   - The two runtime deps are the only ones the code actually uses (`@kd/clients` self-dep is consumed by `.github/cicd/scripts/*`; `oauth1a` by `OtherClients/XClient.ts`). The `npm:@jsr/...` alias works today (JSR npm layer serves transpiled JS) and needs no bootstrap npm publish.
   - 4-space indent in `package.json` (matches the release-prep script's `JSON.stringify(x, null, 4)` output and existing repo JSON style).
   - The two `deno run` scripts preserve the old `deno task create-pr` / `prep-prev-release` DX under pnpm.
2. Create **`.npmrc`**: `@jsr:registry=https://npm.jsr.io` (commit it).
3. Create **`tsconfig.json`** (check scope = all TS):
   ```jsonc
   {
     "compilerOptions": {
       "target": "es2023",
       "module": "nodenext",
       "moduleResolution": "nodenext",
       "lib": ["es2023"],
       "types": ["node"],
       "strict": true,
       "verbatimModuleSyntax": true,
       "erasableSyntaxOnly": true,
       "allowImportingTsExtensions": true,
       "rewriteRelativeImportExtensions": true,
       "skipLibCheck": true
     },
     "include": ["mod.ts", "core/**/*", "GitHubClients/**/*", "PackageClients/**/*",
                 "OtherClients/**/*", "tests/**/*", ".github/cicd/**/*"],
     "exclude": ["dev-tools", "dist", "node_modules"]
   }
   ```
4. Create **`tsconfig.build.json`** (emit scope = library only, so `dist/` never contains tests or cicd scripts):
   ```jsonc
   {
     "extends": "./tsconfig.json",
     "compilerOptions": { "declaration": true, "outDir": "dist", "rootDir": "." },
     "include": ["mod.ts", "core/**/*", "GitHubClients/**/*", "PackageClients/**/*", "OtherClients/**/*"],
     "exclude": ["dev-tools", "tests", ".github", "dist", "node_modules"]
   }
   ```
5. Create **`eslint.config.mjs`**: typescript-eslint flat config, `recommended` preset (no type-aware rules), global ignores: `dist/`, `node_modules/`, `pnpm-lock.yaml`.
6. Create **`.prettierrc.json`**: `{ "useTabs": true, "tabWidth": 4, "printWidth": 130, "semi": true, "singleQuote": false }` — mirrors `deno.json` `fmt` settings.
7. Create **`.prettierignore`**: `dist`, `node_modules`, `pnpm-lock.yaml`, `**/*.md`, `**/*.json`, `**/*.yml`, `**/*.yaml`, `ReleaseNotes`, `Images` — makes prettier touch exactly what `deno fmt` touched (only `.ts`), zero churn on other formats.
8. Append `dist/` to `.gitignore` (`node_modules/` is already there).
9. Run `pnpm install` → generates `pnpm-lock.yaml`.
10. Verify: `pnpm -v` resolves via the `packageManager` pin; `pnpm check` fails only on the not-yet-migrated imports (expected at this point — do not "fix" by editing code yet).

### Phase 2 — Library + tests to Node (the core phase)

Sub-steps are ordered so `pnpm test` is green at the end of the phase.

1. **Rewrite internal alias imports → relative imports** across `core/`, `GitHubClients/`, `PackageClients/`, `OtherClients/`, `tests/` (~196 import lines). Mapping (from `deno.json` `imports`):

   | Old alias | Target directory |
   |---|---|
   | `@core/` | `core/` |
   | `@gh-clients/` | `GitHubClients/` |
   | `@gh-errors/` | `GitHubClients/Errors/` |
   | `@gh-rest-models/` | `core/Models/` |
   | `@gh-ql-models/` | `core/Models/GraphQlModels/` |
   | `@pkg-clients/` | `PackageClients/` |
   | `@pkg-errors/` | `PackageClients/Errors/` |
   | `@other-clients/` | `OtherClients/` |
   | `@other-errors/` | `OtherClients/Errors/` |

   Relativize per importing file's depth (e.g. `GitHubClients/X.ts`: `@core/Utils.ts` → `../core/Utils.ts`; `core/Models/X.ts`: `@gh-rest-models/IssueModel.ts` → `./IssueModel.ts`; `tests/X.ts`: `@gh-errors/RepoError.ts` → `../GitHubClients/Errors/RepoError.ts`). Keep `.ts` extensions. This is a depth-aware mechanical transform — implement it as a one-off throwaway codemod script (per-file alias→absolute→relative), not hand edits. Relative imports are used instead of `#`-subpath imports because they are the only mechanism that works identically for tsc emit, Node native execution, and JSR source publishing.
   Root `mod.ts` and all `mod.ts` barrel files already use relative specifiers — untouched.

2. **Replace `@std/*` with Node builtins** (exact call sites):

   | Current | Replacement | Files |
   |---|---|---|
   | `Deno.removeSync(p)` | `fs.rmSync(p)` | `GitHubClients/ReleaseClient.ts:544` |
   | `Deno.writeFileSync(p, data)` | `fs.writeFileSync(p, data)` | `ReleaseClient.ts:580` |
   | `Deno.readFileSync(p)` | `fs.readFileSync(p)` | `ReleaseClient.ts:752` |
   | `ensureDirSync(dir)` (`@std/fs`) | `fs.mkdirSync(dir, { recursive: true })` | `ReleaseClient.ts` (~582) |
   | `existsSync(p, { isFile: true })` (`@std/fs`) | `fs.existsSync(p) && fs.statSync(p).isFile()` | `ReleaseClient.ts` (~541), `.github/cicd/scripts/check-release-notes.ts` |
   | `basename`, `extname`, `isAbsolute` (`@std/path`) | `import … from "node:path/posix"` (same names) | `ReleaseClient.ts`, `RepoClient.ts`, `core/Utils.ts` |
   | `decodeBase64`/`encodeBase64` (`@std/encoding/base64`) | `Buffer.from(s).toString("base64")` / `Buffer.from(b64, "base64").toString("utf8")`, imported from `node:buffer` | `GitHubClients/RepoClient.ts` |

   Use `node:path/posix` deliberately: repo paths are normalized to `/` (`Utils.normalizePath`), and posix semantics make behavior OS-independent. This intentionally diverges from deno's OS-dependent path behavior on Windows dev machines (accepted deviation).
   Explicit `import … from "node:fs" | "node:path/posix" | "node:buffer"` — never bare `Buffer`/`process` globals — so the same source keeps working under Deno for JSR consumers.

3. **Convert `core/Enums.ts`** from 14 `enum` declarations to erasable `const` objects. Pattern:
   ```ts
   export const GitHubHttpStatusCodes = { OK: 200, Created: 201, … } as const;
   export type GitHubHttpStatusCodes = (typeof GitHubHttpStatusCodes)[keyof typeof GitHubHttpStatusCodes];
   ```
   Requirements: preserve every member name and value **verbatim** (including numeric enums `MergeState` 0/1/2, `GitHubLogType` 0–3, `IssueOrPullRequest` 1/2/3); keep all existing JSDoc blocks (JSR docs depend on them); the value+type merged declaration keeps every existing type position (`: ReleaseType`, etc.) and every value usage (`GitHubHttpStatusCodes.OK`) working with **zero import-site changes**. Verified safe: no reverse mapping, no `Object.keys/values/entries` over enums anywhere.

4. **Flatten `%c` console styling**: `GitHubClient.showRateLimitWarning` — drop the `%c` prefix and `"color: yellow"` argument (plain `console.warn(warning)`).

5. **Rewrite the 6 test files to `node:test`** (`tests/NuGetClientTests.ts`, `PullRequestClientTests.ts`, `ReleaseClientTests.ts`, `RepoClientTests.ts`, `UtilsTests.ts`; `TestTypes.ts` is types-only, unchanged):
   - `import { test } from "node:test"; import assert from "node:assert/strict";`
   - `Deno.test(name, fn)` → `test(name, fn)` — **keep the exact test-name strings** (e.g. `"getRepo |> when-invoked |> gets-repository"`); async fns pass through.
   - `assertEquals(a, b)` → `assert.deepStrictEqual(a, b)`. Test data is plain JSON-shaped literals on both sides, so prototype/undefined-key mismatches are not expected; if one appears, normalize the expected literal (remove `undefined` keys) rather than loosening the assertion.
   - `assertRejects(act, ErrClass, msgIncludes)` → `await assert.rejects(act, (error: unknown) => { assert.ok(error instanceof ErrClass); assert.ok(error.message.includes(msgIncludes)); return true; })` — preserves deno's *substring* message semantics exactly.
   - `stub(sut, "methodName", impl)` → `t.mock.method(sut, "methodName", impl)` where `t` is the `node:test` context (first arg of the test fn); `assertSpyCalls(spy, n)` → `assert.strictEqual(spy.mock.callCount(), n)`. `t.mock` auto-restores per test, matching current behavior. `new Response(...)` works as-is (Node global).
   - Do not rename test files; `node --test "tests/*Tests.ts"` passes them explicitly.

6. **Delete `deno.json` and `deno.lock`**; create **`jsr.json`** with the identical `name`/`version`/`exports` map but `.ts` targets (`"./mod.ts"`, `"./PackageClients/mod.ts"`, …) so `deno publish` keeps shipping TS sources. `version` is maintained in both `package.json` and `jsr.json` (single writer: Phase 5's prep script). Safe to delete now: dev-tools import full `jsr:` URLs, and `.github/cicd` scripts are migrated in Phase 3.

7. Run one-time `pnpm format` — expect a repo-wide one-time formatting diff (deno fmt = dprint, prettier differ on edge cases). Land it in this phase's commit; it never happens again.

**Phase 2 verification:** `pnpm check` (tsc, incl. `erasableSyntaxOnly`), `pnpm test` (all 6 files green), `pnpm lint`, `pnpm format-check`, `pnpm build`, then:
```sh
node --input-type=module -e "const m = await import('./dist/GitHubClients/mod.js'); console.log(typeof m.RepoClient);"   # → "function"
node --input-type=module -e "const { GitHubHttpStatusCodes } = await import('./dist/core/Enums.js'); console.log(GitHubHttpStatusCodes.OK);"  # → 200
deno check dev-tools/*.ts   # proves the deno-side dev tools are untouched and still type-check without deno.json
```

### Phase 3 — CI/CD scripts to Node (`.github/cicd/`)

1. **`.github/cicd/core/GetEnvVar.ts`**: `Deno.env.get(name)` → `(process.env[name] ?? "")`; `Deno.exit(1)` → `process.exit(1)`; import `@core/Utils.ts` → `../../../core/Utils.ts`.
2. **`.github/cicd/core/Validators.ts`**: import rewrites only (`@gh-clients/*` → `../../../GitHubClients/*`, `@core/Utils.ts` → `../../../core/Utils.ts`, `@cicd/core/GetEnvVar.ts` → `../GetEnvVar.ts`). No runtime API changes.
3. **`.github/cicd/core/get-jsr-pkg-meta-data.ts`**: `Deno.exit()` → `process.exit(1)`; drop the `%c`/style formatting on the error log (plain `console.error`).
4. **`.github/cicd/scripts/*.ts`** (6 scripts): rewrite imports (`@cicd/core/…` → `../core/…`, `@core/…` → `../../../core/…`, `@gh-clients/…` → `../../../GitHubClients/…`, `@std/fs/exists` → `node:fs`), `Deno.exit` → `process.exit`. `@kd/clients` imports stay as the bare package name `@kinsondigital/kd-clients` (resolved via the `npm:@jsr/...` dependency from Phase 1). **`get-version.ts`**: change `import DenoConfig from "../../../deno.json" with { type: "json" }` → `import pkg from "../../../package.json" with { type: "json" }` and emit `version=${pkg.version}`; everything else identical.
5. **`.github/cicd/playground.ts`**: `Deno.env.get` → `process.env` (dev scratch file, 3 lines).

Scripts are run in workflows as plain `node .github/cicd/scripts/<name>.ts` — all deno permission flags (`-EN`, `-ER`, `-ERW`) disappear with deno.

**Phase 3 verification** (local, no network needed except where noted):
```sh
VERSION_TYPE=preview VERSION=v1.0.0-preview.16 node .github/cicd/scripts/validate-version.ts          # exit 0, no output
VERSION_TYPE=bogus  VERSION=v1.0.0-preview.16 node .github/cicd/scripts/validate-version.ts; echo $?  # exit 1 + error text
GITHUB_OUTPUT=$(mktemp) node .github/cicd/scripts/get-version.ts && cat "$GITHUB_OUTPUT"              # contains "version=1.0.0-preview.16"
pnpm check    # tsconfig includes .github/cicd/**/* — type-covers all scripts
```
Network-touching scripts (`validate-tag`, `milestone-exists`, `github-release-does-not-exist`, `jsr-pkg-version-does-not-exist`, `check-release-notes`) get real coverage in the Phase 4 dry-run release.

### Phase 4 — CI/CD workflows

1. **`build-status-check.yml`**, **`test-status-check.yml`**, **`lint-status-check.yml`** — identical structural change in each; keep `pull_request_target` + head-repo checkout exactly as-is:
   ```yaml
   - name: Setup pnpm
     uses: pnpm/action-setup@v4           # reads version from packageManager field
   - name: Setup Node
     uses: actions/setup-node@v6
     with:
       node-version: ${{ vars.NODE_VERSION }}
       cache: pnpm
   - name: Install dependencies
     run: pnpm install --frozen-lockfile
   - name: Run Build      # or: Run Tests → pnpm test / Run Lint → pnpm lint
     run: pnpm check
   ```
   (`denoland/setup-deno` + `vars.DENO_VERSION` removed from all three.)
2. **`release.yml`**:
   - `get_version` job: remove setup-deno; keep checkout; run `node .github/cicd/scripts/get-version.ts` (no `pnpm install` needed — the script only touches local files and env).
   - `validate_release` job: pnpm + node setup + `pnpm install --frozen-lockfile`; the 5 validation steps become `node .github/cicd/scripts/<script>.ts` (drop `-E`/`-R` flags; env blocks and `continue-on-error` + the pwsh "Process Step Results" aggregation stay exactly as-is).
   - `release` job: pnpm + node setup + install; the four check steps become `pnpm lint` / `pnpm format-check` / `pnpm check` / `pnpm test` (rename step ids, update the pwsh "Validate Checks" block references accordingly, keep the dry-run bypass logic).
   - **Publish to npm** (new step, after checks): `pnpm build && npm publish --provenance --access public` with `env: NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}`; add `registry-url: "https://registry.npmjs.org"` to `actions/setup-node` in this job. `id-token: write` (already present) covers npm provenance.
   - **Publish to JSR**: keep `deno publish` unchanged — this job already retains `denoland/setup-deno` + `vars.DENO_VERSION` because of the two remaining deno steps below.
   - **Close Milestone** and **Send X Announcement** steps: byte-identical, untouched (hybrid decision; they run org-hosted remote scripts that only deno can execute).
3. **Prerequisites (user actions, before first converted CI run):**
   - Create repo **variable** `NODE_VERSION` (value `24`).
   - Create repo **secret** `NPM_TOKEN` (npm token with publish rights to the `@kinsondigital` scope; ensure the npm org exists).
   - `DENO_VERSION`, `ORGANIZATION_NAME`, `SCRIPT_BASE_URL`, `SCRIPT_RELATIVE_DIR_PATH`, `CICD_SCRIPTS_VERSION`, `JSR_*`, `PREV/PROD_RELEASE_BRANCH` variables stay as-is.

**Phase 4 verification:** open a PR → Build/Test/Lint status checks green. Then dispatch `release.yml` with `release-type: Preview`, `dry-run: true` from the preview branch → `get_version` outputs `1.0.0-preview.16`, all five validation steps pass, all four checks pass, and **no** publish/release/milestone/tweet actions run (dry-run). Real publish stays user-gated.

### Phase 5 — Dev scripts (hybrid) + editor integration

1. **`dev-tools/prep-prev-release.ts` — version-source switch only** (script stays Deno/sprocket-run):
   - `import denoConfig from "../deno.json" with { type: "json" }` → `import pkgConfig from "../package.json" with { type: "json" }` and add `import jsrConfig from "../jsr.json" with { type: "json" }`.
   - Version validation reads `pkgConfig.version`; the "Updating the version…" block assigns `pkgConfig.version = releaseVersion; jsrConfig.version = releaseVersion;` and writes **both** files via `Deno.writeTextFileSync(path, JSON.stringify(x, null, 4))`.
   - `stageFiles(["deno.json"])` → `stageFiles(["package.json", "jsr.json"])`.
   - Everything else (sprocket git helpers, `ReleaseNotesGenerator`, clients) is untouched.
2. **`dev-tools/prepare-release-settings.json`**: `"versionFilePath": "./deno.json"` → `"./package.json"`.
3. **`.vscode/settings.json`**: remove `"deno.enable": true` and `"deno.lint": true` (leave everything else).
4. **`.vscode/extensions.json`**: remove `"denoland.vscode-deno"` from recommendations.
5. **`.vscode/launch.json`**: rewrite all 9 configurations to the Node runtime: `"type": "node"`, `"runtimeExecutable": "node"` (drop the `npm`/deno-path overrides and `runtimeArgs` permission flags), keep each config's `program`, `cwd`, and `env` blocks; test config becomes `runtimeArgs: ["--test", "${fileBasename}"]` with `cwd` `tests/`; drop `"outputCapture": "std"` (node-debug irrelevant).

**Phase 5 verification:** `deno check dev-tools/*.ts` green; `pnpm create-pr` starts the sprocket job (interactive — abort after the first prompt confirms wiring); launch configs load in VS Code without errors.

### Phase 6 — Final end-to-end proof

```sh
pnpm check-all && pnpm test && pnpm build
```
Then re-dispatch the release workflow dry-run once more after merging to `preview`. The first real preview release after migration is run manually by the maintainer (out of scope for the implementer).

---

## 5. Critical files & anchors

| File | Anchor | Why it matters |
|---|---|---|
| `deno.json` | whole file | The source of truth being decomposed: alias map (Phase 2.1), fmt/lint settings (Phase 1.6/1.7), exports (Phase 1.1/2.6), tasks (Phase 1.1), version (Phase 1.1). Read before any phase. |
| `core/Enums.ts` | all 14 enums | The only non-erasable TS; conversion pattern template; member name/value preservation is a hard requirement. |
| `GitHubClients/ReleaseClient.ts` | lines ~530–760 | Only library file with runtime `Deno.*` calls + `@std/fs` usage — the pattern for every Node-builtin swap. |
| `.github/workflows/release.yml` | `get_version`, `validate_release`, `release` jobs; last 2 steps | Most complex workflow: dual publish, check aggregation, and the two intentionally-untouched deno remote-script steps. |
| `dev-tools/prep-prev-release.ts` | version read/validate/write block (~lines 20–130) | Version source moves to `package.json` (+ `jsr.json` sync) while the script itself stays Deno-run. |

## 6. Assumptions & contingencies (pre-decided fallbacks)

- **`@nexterias/twitter-api-fetch` (JSR-only pkg) under Node** — `unverified: confirm first`. It is fetch + WebCrypto based and very likely works; verify with a smoke import in Phase 2. **If it fails at runtime:** replace `oauth1a` in `OtherClients/XClient.ts` with the `oauth-1.0a` npm package + `node:crypto` HMAC signing (single call site, ~15 lines); do not block the rest of the migration on it.
- **`jsr.json` version sync** — `package.json` is the human/renovate source; `jsr.json` is written by the prep script. If `deno publish` ever rejects a version mismatch, the prep-script sync (Phase 5.1) is the fix; get-version.ts never reads `jsr.json`.
- **`assertEquals` → `deepStrictEqual` strictness** — if a test fails on undefined-vs-missing keys, normalize the expected literal; do not loosen assertions.
- **Renovate** — no repo change required (pnpm lockfile autodetected). The **org-level** renovate config may still carry deno-manager rules; updating it is out of this repo's scope — flag it to the maintainer at Phase 6.
- **README/docs** — the About section's "deno platform" phrasing and any install snippets get a wording update as part of the merge (mechanical, happens with Phase 6; no separate planning).
- **Node version floor** — `engines.node: ">=24.12.0"` (stable type stripping). If the maintainer needs to support older Node, the fallback is the rejected tsx option; that would be a new decision, not a silent one.
