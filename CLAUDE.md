# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**Snippet Runner** — a local, Windows-only shell snippet launcher in the style of Raycast/Spotlight: a frameless, always-on-top, global-hotkey-activated Electron window for storing, searching, and running one-liners or multi-step sequences across **seven shells** (PowerShell, CMD, Git Bash, WSL, Node.js, Python, SSH), with run history, tags, pinning, parameterized commands, reusable/environment/computed variables, output-capture into variables, saved snippet groups, branching visual pipelines (with delay/gate/sub-pipeline/group nodes, AND/OR joins, retries, concurrency caps, and their own schedule), background/long-running processes, scheduling, external HTTP/file-watch triggers, subscribed external snippet libraries, a Health panel, a Ctrl+K command palette, batch runs with live output, run-before/after chaining, assertions, themeable UI, and self-update from GitHub Releases.

**There is no destructive-command guard anywhere in this app.** An earlier version had one (pattern-matched confirm-click in the UI, re-enforced in the main process, hard-skipped by the scheduler); it was deliberately removed in full — no trace of it should reappear. A command runs exactly when the user triggers it — directly, scheduled, chained, or batched — full stop. If you're asked to add any kind of "is this command dangerous" check back, don't; point back to this file instead.

**TypeScript + React, built with electron-vite — no `.js` files in the source tree.** The app was originally plain CommonJS main/preload with a framework-free native-ES-module renderer and no build step; it has since been migrated to TypeScript throughout main/preload, and to TypeScript + React (with Zustand) for the renderer, via a strangler-fig migration (old modules ported one at a time behind temporary re-export shims) that has since been fully cut over — every shim was deleted and every consumer rewired to import the real module directly (see **Renderer architecture** below for what the renderer's file layout looks like as a result). The one deliberate exception is `build/*.js` (`afterPack.js`, `beforePack.js`, `generate-icon.js` — see its own note in **Renderer architecture**'s closing paragraph) — electron-builder `require()`s its `beforePack`/`afterPack` hooks directly at build time, outside the Vite/tsc pipeline, so they have to stay plain Node JS.

## Commands

- **Dev**: `npm start` runs `electron-vite dev` — a local Vite dev server for the renderer with HMR, main/preload rebuilt and the app relaunched on change.
- **Typecheck**: `npm run typecheck` (`tsc --build --noEmit`, project-referenced across `tsconfig.node.json` main/preload and `tsconfig.web.json` renderer+shared).
- **Unit tests**: `npm test` (`vitest run`, plain Node, `electron` aliased to `test/electron-stub.ts`). They cover both processes: shells and process handling, the data files and their formats, the scheduler, both pipeline runners, search, run records, the forms' rules, and the stylesheets (`lib/tokens.test.ts`: contrast of both themes, no literal color outside `tokens.css`). There are no component or snapshot tests. Add a test next to the logic you touch; if something can't be tested because it sits in a component, move the logic out of it first — most of `src/renderer/src/lib/` and files like `Modals/editorForm.ts` exist for that reason.
- `electron-builder` drives packaging: `build`/`build:portable` scripts (`electron-vite build && electron-builder --win` / `--win portable`).
- **Cutting a release** (for the in-app updater — see `src/main/updater.ts` below): `npm run release`. The version bump is automatic — `release`/`release:minor`/`release:major` each run `npm version <patch|minor|major> --no-git-tag-version` (bumps `package.json`+`package-lock.json`, no git commit/tag) before building and publishing, specifically so a forgotten manual version bump can't ship a release electron-updater won't recognize as newer. Default to plain `npm run release` (patch) unless you deliberately want a bigger jump. This needs a `GH_TOKEN`/`GITHUB_TOKEN` env var (a GitHub PAT with at least `public_repo`) set on *this* machine — it uploads the NSIS installer, the portable `.exe`, and `latest.yml` to a GitHub Release on this repo (`build.publish` in `package.json`). Installed copies elsewhere need no token to read a public repo's releases; they only ever check/download, never publish. Commit and push the resulting `package.json`/`package-lock.json` version bump afterward so the repo matches what shipped.
  - **`node build/create-github-release.js` runs between the version bump and the build, creating the GitHub release for the new tag up front — before electron-builder ever touches GitHub.** Without this, electron-builder's own "does a release exist yet for this tag?" check races itself: it fires once per artifact it's about to upload (the installer, its `.blockmap`, the portable `.exe` — even just the installer + its blockmap from ONE target is enough), each check runs concurrently, and more than one of them independently decides "no" and tries to create the release. This was confirmed twice in practice, two different ways: once as a hard 422 ("Published releases must have a valid tag") that killed the whole process outright, and once — no error at all — as two silently-created release objects for the identical tag, each ending up with only some of the artifacts (`latest.yml` and the installer in one, the portable `.exe` and the blockmap in the other). Splitting the two Windows targets (`nsis`, `portable`) into separate sequential `electron-builder` invocations (see the `release` scripts) does NOT fix this on its own — the race reproduced even inside a single nsis-only invocation, since it's an artifact-level race within electron-builder's own publish pipeline, not a target-level one. Pre-creating the release removes the ambiguity every one of those concurrent checks would otherwise race over: by the time electron-builder runs, "does a release exist" is unambiguously yes, so every artifact just uploads to the one that's already there. `create-github-release.js` is idempotent (a no-op if the release already exists, e.g. re-running a release attempt that failed after this step) and reads the same `GH_TOKEN`/`GITHUB_TOKEN` electron-builder itself uses.
- **`build.publish.releaseType` must stay `"release"`.** electron-builder's own default is `"draft"` — a `--publish always` run then creates the GitHub release as a *draft*, visible in the repo's own Releases tab (to the owner) but invisible to the public releases feed `electron-updater` actually reads. The exact symptom is the in-app "Check for updates" button failing with **"No published versions on GitHub"** even though the release is right there on GitHub — because it's a draft. If that ever happens again: check whether the newest release on GitHub is marked "Draft" and click Publish on it by hand (a draft doesn't retroactively become non-draft just by fixing this config for the *next* release).
- **`electron-updater` must stay a `dependencies` entry, never `devDependencies`.** `electron-builder` only packs production dependencies into the built app by default — if it's under `devDependencies`, `npm start` still works fine (local `node_modules` has everything either way) but the *installed* app silently ships without it and `require('electron-updater')` throws the moment Settings tries to check for updates. This exact mistake has happened once already; it's an easy one for a package-manager UI or a careless `npm install` to reintroduce. Re-verify this after any `package.json` edit. `react`/`react-dom`/`zustand` must stay `dependencies` too — they ship inside the renderer bundle at build time either way, but `dependencies` is the correct home for anything the shipped app's own code imports.
- There is **no CI**. Typecheck and tests run only when somebody runs them.
- To check a change beyond typecheck and tests, launch the app and use it — but **`npm start` opens the real profile** (`%APPDATA%\snippet-runner`), with the owner's snippets, schedules and triggers, and the app runs commands without asking. For anything but a quick look pass a separate `--user-data-dir`, with its own copy of the data and its own global hotkey. The single-instance lock is per data folder, so such a copy runs beside the installed app.

## Toolchain: electron-vite

One `electron.vite.config.ts` builds all three processes (main/preload/renderer), each its own Vite/Rollup sub-config. In dev it runs a local Vite dev server for the renderer (HMR) and rebuilds main/preload on change; in production it emits static output to `out/main`, `out/preload`, `out/renderer` (gitignored — separate from electron-builder's own `dist/` output dir, no collision) and the app loads it via `loadFile`, same as before the migration. `package.json`'s `"main"` points at `out/main/index.js`; `build.files` is `["out/**/*", "package.json"]`.

**Minification**: `electron-vite` hardcodes `minify: false` as its own internal default for all three sub-configs, overriding Vite's own normal production default (`'esbuild'`) — a project that never explicitly opts back in ships completely unminified JS from a real `electron-vite build`, not just in `npm start`'s dev server. The `renderer` sub-config here sets `build: { minify: 'esbuild' }` specifically to undo that (main/preload are deliberately left at electron-vite's own default — unminified `console.error` stack traces from a shipped app's own logs are worth more there than the download-size win, since neither process's code is ever parsed/painted by something a user perceives as "app load time" the way the renderer bundle is). If a build ever looks suspiciously large or you're checking whether this is still in effect, `out/renderer/assets/*.js` should read as one dense, minified line, not formatted multi-line source.

**CSP**: production `index.html` keeps its strict CSP (`default-src 'self'; script-src 'self'; ...`) byte-for-byte. A dev-only `transformIndexHtml` plugin (`devCspPlugin()` in `electron.vite.config.ts`) swaps in a relaxed CSP only when Vite's dev server is active — `@vitejs/plugin-react`'s Fast Refresh preamble and the Vite client's `ws://` HMR socket need it, but it must never ship in the packed app. If you touch this plugin, verify with a production build (`npm run build:portable`) that the shipped `index.html`'s CSP meta tag is unchanged.

`tsconfig.json` is a solution file referencing `tsconfig.node.json` (main+preload, Node types) and `tsconfig.web.json` (renderer+shared, DOM+React types) — `tsc --build` compiles both project references. **TypeScript 7's native compiler removed `baseUrl` support entirely** — path resolution here goes through Vite's `resolve.alias` (`@shared` → `src/shared`) at build time and each tsconfig's own `paths` at typecheck time, not `baseUrl`. If `tsc --build` starts failing after a tsconfig edit with a stale-looking error, delete the `.tsbuildinfo` incremental-build caches first (gitignored) before assuming the fix is wrong.

## Architecture

### Three-process split (standard Electron security model), each its own folder

- **`src/main/`** — the only side with Node/OS access, all TypeScript. `index.ts` is a thin entry point that does nothing but wire the pieces together (create the window/tray/icon, register the hotkey with fallback, register IPC handlers, start the scheduler, handle `app` lifecycle events) — no logic of its own lives there. Everything else in `src/main/` is one concern per file: `window.ts` (the BrowserWindow), `tray.ts`, `hotkey.ts`, `icon.ts` (the hand-rolled PNG encoder), `ipc.ts` (every `ipcMain` handler, delegating out), `scheduler.ts` (the background tick), `shell/exec.ts` (the multi-shell execution engine), `shell/terminal.ts` (opening a real terminal window), `storage/*.ts` (one file per persisted JSON concern), `json-file.ts` (safe reading and writing of all of them), `run-log.ts` (the only way into the run history), plus tiny shared leaves (`paths.ts`, `ps-quote.ts`, `env-utils.ts`, `window-push.ts`) — `newId()` used to be one of these (`id.ts`) but now lives in `@shared/id` (see below), since the zod schemas in `@shared/types` need it too. `electron-augment.d.ts` extends Electron's own `App` interface (`app.isQuitting?: boolean`) — note it must use `declare namespace Electron { interface App {...} }`, not `declare module 'electron' { interface App {...} }`, since Electron's real `App` type lives inside that namespace internally and only a matching namespace declaration merges with it.
- **`src/preload/index.ts`** — the *only* bridge between main and renderer. Runs with Node access but exposes nothing except a curated `window.electronAPI` object via `contextBridge.exposeInMainWorld`, written `satisfies ElectronAPI` against the shared contract (`src/shared/types/electron-api.ts`) so drift between preload's actual surface and what the renderer thinks it can call is a type error, not a silent runtime mismatch. `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` in `BrowserWindow` — the renderer never gets a raw `ipcRenderer` or `require`.
- **`src/renderer/`** — TypeScript + React, **no Node access**, everything it needs from the OS goes through `window.electronAPI.*`, which round-trips to an `ipcMain.handle`/`ipcMain.on` in `src/main/ipc.ts`. See **Renderer architecture** below.
- **`src/shared/types/`** — types imported by both main and renderer via the `@shared/types` alias (barrel `index.ts`). **The persisted-data shapes are zod schemas, not hand-written interfaces**: `Snippet`/`EnvVar`/`ExpectConfig`/`ScheduleConfig` (`snippet.ts`), `Variable` (`variable.ts`), `Group` (`group.ts`), `Pipeline`/`PipelineNode`/`PipelineEdge` (`pipeline.ts`) are all `z.infer`'d from a schema in that same file — the schema *is* the single source of truth (both the compile-time type and the runtime backfill/coercion logic `storage/*.ts`'s `sanitize*()` functions used to hand-roll separately), not a compile-time mirror of logic living elsewhere. Each is `z.unknown().transform(normalize).pipe(OutputSchema)` — see `snippet.ts`'s header comment for why the transform preserves the old sanitizers' exact coerce-and-default bodies rather than being rewritten with zod's native validators (which reject invalid input; this codebase's contract is to backfill it, never reject it), and why `.pipe(OutputSchema)` (not just an annotated return type) is what makes the type genuinely schema-derived. `AppSettings`, `HistoryEntry`, `RunResult`/`SequenceResult`/`DebugInfo` (`run.ts`), `ProcessStatusValue`/`ProcessSnapshot`/`ProcessOutputEvent`/`ProcessStatusEvent` (`process.ts`), small IPC result shapes (`misc.ts`: `ImportSnippetsResult` as a real discriminated union on `ok`, `UpdateStatusEvent`, …), and the full `ElectronAPI` interface (`electron-api.ts`) preload is typed against stay plain hand-written interfaces — no sanitizer ever backfills these from untrusted disk JSON the same way, so there's no matching "two definitions" problem to close. A couple of unions carry an `'idle'` member that main-process code never actually sends — it's the renderer's own default/sentinel value before any real event has arrived (e.g. `UpdateStatusValue`, `ProcessStatusValue`) — documented inline at each occurrence so it isn't mistaken for a missed case. **`storage/file-format.test.ts` pins the exact keys of every data file**: installed copies of older versions read the same files, so a new key is a decision, not a side effect.
- **`src/shared/*.ts`** — the few pieces of logic that must be the same on both sides: `placeholders.ts` (which `{{names}}` count, where in a snippet they are looked for, how they are filled in), `pipelineWalk.ts`, `captures.ts`, `hotkey.ts` (which shortcuts are allowed, how one is written), `snippetLimits.ts`, `duration.ts`, `id.ts`. Before writing a helper on one side, check whether the other one needs the same answer.

### Running a command (`src/main/shell/`)

`exec.ts`'s `runShellCommand(command, {cwd, shell, elevated, env, stdin, debug, ssh, timeLimitMs})` is the single engine for one-shot runs. Each shell gets an explicit argv array — **not** `exec()`'s shell-string convenience, which on Windows wraps everything as `cmd /d /s /c "…"`. `buildInvocation()` says how each shell is started, and `process-manager.ts` (background processes) uses the same function.

- **powershell** (default): `powershell.exe -NoProfile -NonInteractive -Command <UTF-8 preamble + command>`. The preamble (`powershell.ts`) is load-bearing. `withRealExitCode()` makes the exit code of a program started inside it (`cmd /c exit 5`) reach the app as 5, not 1.
- **cmd**: see `cmd-line.ts`. The text travels in an environment variable and is filled in by delayed expansion, so quotes, `&`, `|` and `%` arrive as typed; it runs in a second `cmd.exe`, because `chcp 65001` only affects programs started after it; several lines are joined, because `cmd /c` stops at the first line break. Arguments go verbatim. Don't "simplify" any of these three.
- **gitbash**: `bash.exe -lc`. `find-shell.ts` looks next to `git.exe`, then in the usual folders, then on PATH — and never takes the `bash.exe` of System32 or WindowsApps, which starts WSL.
- **wsl**: `wsl.exe -e bash -lc`, with `WSL_UTF8=1`.
- **node** / **python**: `-e` / `-c`; Python with UTF-8 forced through its environment.
- **ssh**: `ssh.exe -o BatchMode=yes -o StrictHostKeyChecking=accept-new -p <port> [-i <key>] user@host <command>`. `BatchMode` is what keeps a run from hanging on a password prompt nobody sees. `cwd` is a folder on the other computer, so it becomes part of the remote command.

Candidates are tried one after another **only while the program isn't found**; a shell that started and failed is never followed by another one. A missing shell, a missing folder and a missing SSH host each get their own message.

A snippet without a `cwd` runs in the user's home folder (`startFolder()`), never in the folder the app was started from. `RunResult.folder` says where it ran; the window shows it after a failure.

`run-process.ts` owns the two limits of a one-shot run: **10 minutes and 5 MB of output**. Reaching one kills the whole process tree (`kill-tree.ts`: `taskkill /T /F`, since the work is usually done by a grandchild) and is reported as `RunResult.stopReason`, so that a run that was cut short never looks like one that finished. `stopAllRuns()` ends what is still running when the app quits.

`elevated: true` works only for PowerShell. `elevated.ts` explains the two nested scripts: the elevated one redirects its own output to temp files, because `Start-Process -Verb RunAs` can't, and the outer one reads them back. The command is compiled from a string inside the script, so a trailing comment or an unbalanced brace can break only itself. Declining the UAC prompt is `stopReason: 'not-elevated'`. Scheduled, triggered and pipeline runs in the main process **never elevate**: nobody is there to answer the prompt.

`stdin` is written right after the start and the pipe is always closed, so a command that waits for input can't hang. `debug: true` attaches `{file, args}`, shown only in Developer mode.

Multi-step snippets use a separate `run-sequence` IPC handler that runs the steps, stops early if asked to, and writes one history entry. They have `env` but no `stdin`.

There is no "is this command dangerous" check anywhere in here — see below.

### Opening a real terminal (`src/main/shell/terminal.ts`)

`openTerminal({command, cwd, shell, ssh})` opens a visible console window that has already run the command, in the snippet's own shell, and stays open. **Do not replace it with a direct `spawn(shellExe, args, {detached: true, windowsHide: false})`**: from an Electron main process a console program doesn't reliably get a window of its own. `cmd.exe /c start "" …` asks for one explicitly. The command travels in an environment variable here too — on the command line, cmd would run everything after the first `&&` itself, hidden, and refuse more than 8,191 characters. `windowsVerbatimArguments: true` is required.

If you need to verify this works after touching it: `Get-Process powershell` alone is **not** a reliable check — a console app's actual on-screen window is owned by `conhost.exe`/`OpenConsole.exe`, not by the console app's own process, so checking `(Get-Process powershell).MainWindowHandle` will read `0` even for a perfectly visible window. Check for a *new* `conhost`/`OpenConsole` process (by `StartTime`) instead, or just take a screenshot.

### The dangerous-command guard was removed — don't re-add it

An earlier version of this app had `DANGEROUS_PATTERNS` duplicated in both the main and renderer processes, an "arm/confirm" Run button, a `confirmed`/`requiresConfirmation` IPC contract, and hard-skips in the scheduler/batch-run/run-all/run-after paths. **All of it is gone.** `runShellCommand`, `run-command`/`run-sequence` in `ipc.ts`, `scheduler.ts`, and every renderer run path execute unconditionally — there is nothing in this codebase that inspects a command's text to decide whether it's safe to run. This was an explicit, considered product decision (the user owns the consequences of what they run), not an oversight — see the note at the top of this file. The only thing still filtered out of *unattended* paths (scheduler, run-after chaining, "Run all" on a group, batch run, pipeline run) is a snippet with a `{{placeholder}}` that has no value from anywhere — that's a functional necessity (there's nowhere to prompt for a value in a background/batch context), not a safety gate, and should stay.

`ConfirmDialog.tsx` is not a way around this: it asks before something the user typed or saved is thrown away for good, never before a command runs.

### Snippet data model & storage (`src/main/storage/`)

Snippets and run history are plain JSON files in `app.getPath('userData')` (paths centralized in `paths.ts`: `SNIPPETS_FILE`, `HISTORY_FILE`, `APP_SETTINGS_FILE`, `VARIABLES_FILE`, `GROUPS_FILE`, `PIPELINES_FILE`, `LIBRARIES_FILE`), not a database. `SnippetSchema` (`@shared/types/snippet.ts`, a zod schema — see that file's own header comment and the **`src/shared/types/`** bullet above) is the schema's single source of truth, both compile-time (the `Snippet` type is `z.infer`'d from it) and runtime (its own backfill/coercion transform, applied on both read and write). Current fields: `id, name, tag, command, pinned, runCount, lastRunAt, cwd, shell, elevated, steps, stdin, icon, notes, env, expect, runAfterThis, runBefore, stopOnStepError, schedule, background, autoRestart, externalSource, captures, ssh`. `background`/`autoRestart` are the Start/Stop-instead-of-Run toggle and its crash-restart option — see the background-process section below; the sanitizer forces `background` back to `false` whenever `steps` is non-empty, since it's single-command-only. `externalSource` is non-null only for a snippet pulled in via a subscribed library (`storage/libraries.ts`, below) — holds that library's URL. `ssh` (`SshConfig|null`) is only meaningful when `shell === 'ssh'` — see the exec.ts section above. `captures` (`Capture[]|null`, `{variable, pattern}`, capped at 10) extracts a value out of a run's combined stdout+stderr straight into a global variable — group 1 of the regex if there is one, else the whole match. Patterns are the user's own and are always matched in the main process through `safe-captures.ts`, which stops a runaway one after a second; called directly, `^(a+)+$` froze the hotkey, the tray and the window with it. `command` is always kept populated (joined from `steps` for multi-step snippets) so free-text search has something to match against even for sequences. `env` is `EnvVar[]|null` (sanitized by `EnvVarListSchema`, capped at 20 entries) — laid over `process.env` by `env-utils.ts`'s `layerEnv()`, which ignores the case of names, as Windows does. `expect` is `{exitCode:number|null, outputContains:string|null}|null` (sanitized by `ExpectSchema`) — checked in the window by `lib/runRecord.ts`, and **only for a run of the snippet itself** (its row, the palette, Schedule's Run now). A batch, a group, a pipeline, a schedule and a trigger go by the exit code alone; the history and Health also know the expected exit code. That is how it has always worked, not an oversight of one screen — changing it changes which way people's pipelines go. `schedule` is `{enabled,type,intervalMinutes,dailyTime,cronExpr,lastRunAt,paramValues}|null` (sanitized by `ScheduleSchema`) — see the scheduler section below; `paramValues` is `@shared/types/paramValues.ts`'s shape, covered in the unattended-runs section further down.

Values longer than the schema's limits are **cut on read** (a hand-edited file must not break the app) but **refused on save and import** (`@shared/snippetLimits.ts`'s `findOverlongField()`): half a script is a different script.

`DEFAULT_SNIPPETS` in `storage/snippets.ts` seeds a fresh install, together with one small pipeline (`addFirstPipeline()`). They begin with what works on any computer and end with what closes or deletes something. The list must be kept passing through the same field set the sanitizer expects (see the trailing `.map()` on that array).

**Reading and writing** goes through `json-file.ts`, and three of its rules protect the user's data:
- A file that doesn't parse is copied once per distinct content as `<name>.corrupt-<timestamp>`, and defaults are used.
- A file that exists but **can't be opened** (antivirus, a backup tool) throws `StorageError` and is not written until a read succeeds. It must never turn into defaults: the next save would replace the library with them.
- Writes are atomic (`write-file-atomic`), with a few short retries for locks.

**Every change is read-modify-write**: `updateSnippets(mutate)`, `updateGroups()`, `updatePipelines()`, `updateVariables()`, `updateAppSettings()` read the file right then, change only what they own and write it back, synchronously. Never keep a list across an `await` and write it back — that is how a snippet created during a scheduled run used to disappear.

**The window has its own copy of every list and saves all of it.** Four things keep that safe:
- `save…FromWindow()` merges run statistics with what is on disk (`run-stats.ts`): `lastRunAt`, `runCount` and `schedule.lastRunAt` only move forward. A rolled-back `schedule.lastRunAt` would run the job again.
- When main changes a list by itself (a scheduled run, a library sync), it pushes it to the window (`window-push.ts`; `lib/mainSync.ts` on the other side), which takes it over **in place** (`lib/adoptList.ts`), because open forms and running commands hold references to the array and its objects.
- `window-copy.ts` remembers which lists the window could not load and refuses to save those.
- Forms write through `components/shared/saveSnippets.ts`'s `changeSnippets()`, which applies the change to the list as it is now, not as it was when the form opened.

A run's counters are written by `recordSnippetRun()`/`recordGroupRun()`; for a run started in the window, by the window (`countRun()`).

The modules:
- **`storage/app-settings.ts`** (`readAppSettings`/`updateAppSettings`) — `{ hotkey, hasShownTrayHint, windowSize, trigger }`. `trigger` (`{enabled, port, token}`) configures the external HTTP trigger server (`triggerServer.ts`, below) — a missing/blank token is generated on first read via `crypto.randomBytes`, so it backfills the same way a missing field does everywhere else in this app.
  `hasShownTrayHint` is set the first time the window hides: that is when the notification says how to get it back.
- **`storage/variables.ts`** — reusable `{id, name, value, secret, computed}` placeholder values.
  - A `secret` value is encrypted on disk with Electron's `safeStorage` (DPAPI, tied to the Windows account), stored as an `'enc:'`-prefixed string. The 2000-character limit applies to the plain text; the encrypted form is allowed 4000. A value that can't be decrypted here (another machine, another account) reads as empty but **stays in the file as it was**, so saving the list doesn't erase it. If Windows offers no encryption, the value is written as plain text.
  - `computed` (`{snippetId, refreshMode, intervalMinutes, lastRefreshedAt}`) makes the output of a snippet the value. `main/computedVariables.ts` refreshes it by hand or on its own 30-second tick, one run per variable at a time. If the source fails or needs a value nobody set, the last good value stays. A run in the window refreshes the computed variables it uses first (`lib/variables.ts`'s `refreshComputedVariablesFor()`).
  - When a placeholder is filled in by hand, an existing variable of that name takes the new value; a missing one is not created.
- **`storage/groups.ts`** — named sets of snippet ids (`{id, name, description, snippetIds, runCount, lastRunAt, schedule}`). Ids, not copies; an id with nothing behind it is skipped. `GroupsModal.tsx` is the list, `GroupEditorModal.tsx` the form, `GroupDetailsModal.tsx` a read-only panel with the ids the HTTP trigger needs. Groups and Schedule run one through `Modals/runGroup.ts`.
- **`storage/pipelines.ts`** — see **Visual pipelines**.
- **`storage/libraries.ts`** — subscribed snippet feeds. The download (`fetch-text.ts`: redirects, 2 MB, 15 seconds) happens in the main process, because the window's CSP blocks it there on purpose. An entry keeps the same local id on every sync, together with its pin, counters and schedule. A snippet duplicated from a library is the user's own and is never touched by a sync. `foreign-snippets.ts` gives entries from outside (a feed, an imported file) new ids and moves the run-before/after links along with them.
- **`storage/watchTriggers.ts`** — `{id, path, snippetId, debounceMs, enabled, paramValues}`, see `fileWatcher.ts` below.
- **`storage/history.ts`** — the last 100 runs. What started a run is part of `snippetName`: "Backup (scheduled)" from main, "Build (in pipeline Release)" from `executeSnippet.ts`; `historyRows.ts` takes it apart again. **Write to it only through `run-log.ts`'s `logRun()`**: the file is plain text, and `logRun()` is what replaces the values of secret variables (by `{{name}}` in the command, by dots in the output).

### Background/long-running-process snippets (`src/main/shell/process-manager.ts`)

A snippet with `background: true` (editor toggle, single-command only — enforced both client-side, hiding the toggle while multi-step is on, and server-side in `sanitizeSnippet`) doesn't run-to-completion like everything else in this app; it gets **Start/Stop/Restart** controls instead of Run, for dev servers, `docker compose up`, `tail -f`, watchers, etc. This is a genuinely different execution model from `shell/exec.ts`'s `runShellCommand` (`execFile`, waits, hands back the full result) — `process-manager.ts` uses `spawn()` and keeps the child alive, streaming stdout/stderr to the renderer chunk-by-chunk as it happens over one `process-output` channel, with lifecycle changes (`starting`/`running`/`stopped`/`exited`/`crashed`/`restarting`/`restart-limit`/`error`) over `process-status`. It reuses `exec.ts`'s `buildInvocation()` for the same per-shell argv rules rather than re-deriving them.

The registry is a `Map` keyed by **snippetId**: a background snippet has at most one live process. **Stop** kills the whole tree and always wins — over a restart in progress and over the pause before an automatic one. `autoRestart: true` brings a crashed process back up to 5 times; a minute of staying up restores the budget. A start that failed can be tried again.

Nothing here survives the app: `before-quit` stops every process and every one-shot run, and only then lets the app exit (`quitConfirmed` guards against re-entering).

In the window, `lib/processEngine.ts` keeps `state.runningProcesses[snippetId]`: status, and the last 200,000 characters of output. The status redraws the list like anything else. **The text does not go through React**: `ProcessOutput.tsx` hands its empty box to `attachOutput()`, and new text is appended to it at most once per frame, without touching the reader's scroll position or selection unless they are at the end. Never render children into that box. `bootstrapRunningProcesses()` picks up processes that outlived a reload of the window. A snippet keeps its Stop button for as long as its process lives, even if "Run in the background" was switched off meanwhile.

### Visual pipelines (`src/shared/types/pipeline.ts`, `src/shared/pipelineWalk.ts`, `src/main/pipelineRunner.ts`, `src/renderer/src/components/Modals/pipeline/`, `src/renderer/src/lib/pipeline*.ts`)

A saved, named graph of existing snippets (`{id, name, description, nodes, edges, schedule, maxConcurrency}`) you build on a canvas instead of chaining one-at-a-time via a snippet's own `runBefore`/`runAfterThis` fields. A **node** (`{id, kind, snippetId, subPipelineId, groupId, delaySeconds, label, retries, retryDelaySeconds, joinMode, x, y}`) has one of five `kind`s:
- **`step`** (the original, default kind): a positioned pointer at a snippet (`snippetId`), never a copy — same "dangling id is just skipped" rule as groups. `retries`/`retryDelaySeconds` (0 by default) retry a failed attempt in place before the node counts as failed for its outgoing edges.
- **`delay`**: a pure wait (`delaySeconds`), no snippet involved — a plain orchestration primitive.
- **`gate`**: pauses an *interactive* run for a manual Continue/Abort (see **Running** below); auto-treated as "not satisfied" on a scheduled run, since there's nowhere to ask — same "no prompting outside an attended context" rule as an unresolved placeholder.
- **`pipeline`**: runs another saved pipeline inline (`subPipelineId`), treated as one node whose result reflects that sub-run as a whole (success iff every node that ran inside it succeeded).
- **`group`**: runs every member of a saved Group inline (`groupId`), each member getting its own visible row/step rather than being collapsed the way a sub-pipeline is — a Group is a flat list, not a graph, so there's nothing more granular for a member to recurse into. Members run sequentially (same as every other "run a group unattended" path in this app — `triggerServer.ts`'s `/run-group`, `main/groupRunner.ts`), and the whole node reports one aggregate outcome for its own outgoing edges: success iff every member that actually ran (i.e. wasn't itself skipped for a missing `{{placeholder}}`) exited 0; skipped outright if every member was. Unlike `pipeline`, a `group` node can never create a reference cycle — a Group only ever points at snippets, never at another Group or a Pipeline — so it needs none of `pipelineReferenceCreatesCycle()`'s guards.

`label` is a short caption used by `delay`/`gate`/`pipeline`/`group` nodes (irrelevant for `step`, which displays its snippet's own name). `joinMode` (`'any'` default | `'all'`) controls how a node with more than one incoming edge decides whether to fire — see the shared walker below. An **edge** (`{id, from, to, condition, value}`) decides whether a run continues down that branch: `condition` is `'success'` (exit 0) | `'failure'` (non-zero exit) | `'always'` | `'exitCode'` (exit code equals `value`, a number) | `'outputContains'` (stdout+stderr includes `value`, a string) — the sanitizer forces `value` to `null` for the three conditions that don't use it. `pipeline.schedule` (same `ScheduleConfig` shape a snippet's own schedule uses) and `maxConcurrency` (0 = unlimited) are pipeline-level, not per-node.

**The screen.** `PipelinesModal.tsx` shows either `PipelineList.tsx` or `PipelineEditor.tsx`. The editor covers the nav bar as well, because it can hold unsaved work. Every way out of it goes through `leaveEditor()` in `usePipelinesStore.ts`, which asks before unsaved changes are lost; only a save or a delete leaves with `backFromPipelineEditorNow()`. It owns `nodes` and `edges` in this app's own shape as a working copy; only Save writes them back.

**The canvas** (`PipelineCanvas.tsx`) is [`@xyflow/react`](https://reactflow.dev), fully controlled: `lib/pipelineFlow.ts` derives React Flow's nodes and edges from ours on every render, and there is no second copy. All five kinds are drawn by one component, `PipelineNode.tsx`, and the whole saved step travels as the node's `data`, so nothing is lost on the way back. Three things to know before touching it:
- Every node needs `width`, `height` **and** `measured` up front (`pipelineFlow.ts`). Without `measured`, React Flow's first measurement comes back as a change, makes a new node, which is measured again — and connections never learn where their ends are and are not drawn.
- What is passed to `<ReactFlow>` (`fitViewOptions`, `nodeTypes`, delete keys, …) must keep its identity between renders, so it lives in constants outside the component. A new object on every render ends in "Maximum update depth exceeded".
- React Flow listens for Delete on the whole document. `handleBeforeDelete` ignores it while something lies over the canvas; without that, Delete in the results window removed a step behind it.

Two steps can be connected by dragging or with **Connect to…** in the inspector. Both go through `tryCreatePipelineEdge()` (itself, duplicate, loop). Keep the button: at a small zoom the handles are a few pixels wide. **Arrange** is `dagre` (`lib/pipelineLayout.ts`), which also finds a free place for a new step. The words for steps and connections come from `lib/pipelineText.ts` alone, so that a step is called the same on the canvas, in the inspector and in the results.

**Running.** What runs next is decided in one place, for a person watching and for nobody:
- **`@shared/pipelineWalk.ts`'s `walkPipeline(nodes, edges, {runNode, maxConcurrency, …})`** is pure. It starts every step nothing leads to, then follows each finished step's connections whose condition holds. `joinMode: 'any'` fires the first time a satisfied connection arrives; `'all'` waits for every incoming step and needs every connection satisfied. A skipped step is a dead end: nothing after it runs, on any condition. That includes a step whose snippet was deleted — dropping it from the graph would make the steps after it start at once.
- **`lib/pipelineEngine.ts`** runs it in the window: a row per step in the results (`store/useBatchStore.ts`), all listed up front in running order, and a state per step on the canvas (`lib/pipelineRunState.ts`). A gate waits for Continue or Abort in the results.
- **`main/pipelineRunner.ts`** runs a scheduled one: no window, a gate is never approved, one history entry for the whole run. It looks up snippets and variables when a step's turn comes, not at the start, so a value captured by one step reaches the next.

A sub-pipeline or a group in which nothing ran is skipped, **not** successful: otherwise an "on success" deploy would follow it.

**Values.** `useValuesForRun.tsx` asks once, before the start, for every placeholder of the pipeline's own steps (`collectPipelinePlaceholders()`; steps inside a sub-pipeline or a group are not asked about) and passes the answers all the way down. A step that still lacks a value is skipped and says which one.

**Loops between pipelines** are refused when saving (`pipelineReferenceCreatesCycle()`), such targets aren't offered in the picker, and at run time a pipeline that is already running further up is skipped, for files edited by hand.

### The scheduler (`src/main/scheduler.ts`)

`startScheduler()` calls `tickScheduler()` every 30 seconds. Each tick reads snippets, pipelines and groups from disk and starts what `isScheduleDue()` says is due:
- `interval`: `intervalMinutes` have passed since the last run, or it never ran.
- `daily`: today's time has passed and the last run was before it. A run missed because the app was closed is made up for the same day. Switched on, or moved, after today's time, it waits for tomorrow: saving marks today's slot as done (`run-stats.ts`'s `skipPassedSlot()`), in `lastRunAt`, without a field of its own.
- `cron`: `cronMatches()` asks [`croner`](https://github.com/hexagon/croner) for the slot in the current **minute**. Not its `.match()`: that compares seconds too, and with a tick every 30 seconds it practically never matched.

Rules that came from real bugs:
- The start is saved **before** running. A run longer than its interval is not started on top of itself (`running`), and a start that could not be saved is remembered in memory (`unsavedStarts`), or a read-only file would start the job every tick.
- Runs are not awaited by the tick: one slow job must not hold up the others.

### Unattended runs & external triggers (`src/main/unattendedRun.ts`, `groupRunner.ts`, `triggerServer.ts`, `fileWatcher.ts`)

`runUnattended(snippet, label, notify?, paramValues?)` is "run this with no one watching", for schedules, triggers and members of a group: it runs the snippet, writes `"<name> (<label>)"` to the history, saves captured values, **counts the run itself** (callers must not do it again) and shows a Windows notification whose click opens the history. `executeSnippetOnce()` is the part without any of that, for pipeline steps and computed variables.

**A `{{placeholder}}` is resolved, not just checked for.** `resolveSnippetForUnattended()` takes each value from the caller's own fixed ones first (`paramValues` of a schedule or trigger, values in a request) and then from the global variable of that name — in the command, the steps, the environment, the working directory and the input alike. A name with neither means the run is skipped and says so. The literal `{{name}}` never reaches a shell.

`triggerServer.ts` is a plain `node:http` server on `127.0.0.1` only, off by default. Every request is checked against the token as it is saved right now (`X-Trigger-Token` or `?token=`).
- `POST /run/:snippetId` — values from the query and from a JSON body (`values`, or the whole body); the body wins. 422 names a missing value.
- `POST /run-group/:groupId` — query values go to every member, body values are per snippet id. 200 if all succeeded, 207 if any failed or was skipped.

These addresses, the token and the answers are used by people's scripts: don't change them. Settings shows whether the server really listens, and why not if the port is taken.

`fileWatcher.ts` keeps one recursive `fs.watch` per enabled trigger. Changes made during the trigger's own run, and for a second after it, don't start it again (a build that writes next to its sources used to loop). A folder that is deleted and comes back is picked up by a check every two seconds, since its old watcher stays silent for good. `syncFileWatchers()` runs at startup and after every save.

## Renderer architecture

React components for everything that is drawn, plain TypeScript for everything that decides. The app grew out of framework-free modules, and two of them are still here on purpose: `modules/state.ts`, one shared mutable object (`state.snippets`, `state.filtered`, `state.runs`, `state.runningProcesses`, …), and `modules/dom.ts`, the elements `index.html` itself contains. Code that changes `state` calls `bumpSnippetsVersion()` (`store/useSnippetsVersion.ts`) to redraw, or emits an event (`lib/events.ts`).

### Entry point and mounting

`index.html` holds the launcher's skeleton: the search bar, the containers for pinned snippets, categories, sorting, the list and the nav bar. It loads two scripts: `app.ts` (wires the static controls, applies the appearance, starts `lib/mainSync.ts`) and `src/main.tsx`, which renders `App.tsx` into `#reactRoot` — every screen, dialog and toast — and calls `legacyMounts.tsx`, which mounts `SnippetList`, `TagFilters`, `FavoritesBar`, `SortModeSelect` and `NavBar` as React roots of their own into those containers. A component mounted that way sets `hidden` on its container in an effect (`FavoritesBar.tsx`).

### State: Zustand stores + `@shared/types`

Each screen or dialog has a store in `src/store/` with its open/closed state and `open…()`/`close…()` functions. `useUiStore.ts` keeps the appearance and behavior settings under the **individual `localStorage` keys the app has always used** (`snippetRunner.theme`, `.accent`, `.density`, `.blur`, `.scale`, `.sound`, `.notifications`, `.devMode`) through its own `PersistStorage`; `sortMode` and `groupView` are kept by `state.ts`. Don't rename a key: it would reset a setting of every installed copy. The hotkey belongs to the main process (`app-settings.json`).

Data shapes come from `@shared/types`, never redeclared.

### Running a snippet in the window

`lib/cardActions.ts`'s `runFromCard()` is what the Run button, Enter, the digits, a pinned snippet and the right-click menu all do; `lib/quickRun.ts` does the same for the palette and Schedule. `lib/runEngine.ts` runs the snippet with its before/after chain (a `visited` set stops loops), checks the expectation, saves captured values and counts the run. Everything a run produces is **data** in `state.runs[snippetId]` (`lib/runRecord.ts`), drawn by `Card/RunOutput.tsx`: the row can be filtered out of the list while the command runs, and the result is there when it comes back. `runRecord.ts`'s `verdict()` is the only place that decides whether such a run succeeded and how that is worded, for the list, the palette and notifications.

`lib/executeSnippet.ts` is the only place that turns a snippet into a request to the main process. Batch, group, pipeline and palette runs used to build their own and each forgot something (the SSH host, stdin).

`store/useBatchStore.ts` runs several: `runBatchList()` for a batch or a group, rows for a pipeline. `BatchModal.tsx` is the question before it, `RunResults.tsx` the window with the results. It can't be closed while something runs — it is the only place to answer a gate, and nothing can open it again.

### The list (`components/Card/`)

`SnippetList.tsx` draws the first 60 rows and an empty space of the right height for the rest, and adds more as they are scrolled to; drawing all rows of a library of 1000 made the window take half a second to appear. Consequences: a row may not be in the page, so never look one up to find out something about its snippet, and `state.selectedIndex`/`state.filtered` are the truth about selection.

Dragging is `@dnd-kit`, with its own idea of "nearest row" (`lib/rowDrag.ts`), because rows have very different heights. The other rows don't move; a line shows where the row will land. The offset is divided by the interface scale. The keyboard works too (Space, arrows, Enter or Escape on the handle).

There is one right-click menu for the whole list (`CardContextMenu.tsx`), not one per row. The pipeline canvas has one of its own (`CanvasMenu.tsx`); a right click never deletes anything by itself.

### Keyboard, focus, Escape

- `lib/keyboard.ts` is the one global listener. It acts only on what nobody closer to the focus wanted: not on a key already handled, not while a menu is open, not on Enter over a button. Shortcuts are read by the physical key (`lib/shortcuts.ts`), so they work on a Ukrainian layout.
- `lib/surfaces.ts` is the ordered stack of everything that can be open, topmost first: Escape closes the first open one. **Its order must match the order in `App.tsx`**, which decides what is painted on top. A dialog that lives in a component's own state joins with `hooks/useEscapeLayer.ts`.
- `components/shared/Dialog.tsx` is the base of every dialog: role, focus kept inside and given back, and closing only on a click that started **and** ended outside (selecting text past the edge used to close the form).
- A form with something typed, the pipeline editor included, asks before closing: `store/closeGuard.ts`. Save buttons go through `useSaveOnce.ts`, so a double click saves once.
- `hooks/useFocusReturn.ts` gives the focus back to the search box when the last surface closes.

### Module map

| Path | Owns |
|---|---|
| `src/lib/listView.ts` | redrawing the list, `showSnippet()`: bringing a new snippet into view whatever is filtered |
| `modules/state.ts`, `modules/dom.ts`, `modules/batch.ts` | the shared object, the static elements, select mode |
| `src/lib/snippetsStore.ts`, `selection.ts`, `search.ts` | the library in the window: load, save, sort, filter, pin, duplicate, delete; which row stays selected (another tag starts at the top); matching |
| `src/lib/mainSync.ts`, `adoptList.ts`, `lastRuns.ts`, `latestResult.ts` | staying in step with the main process; how each snippet's last run ended |
| `src/lib/runEngine.ts`, `runRecord.ts`, `executeSnippet.ts`, `processEngine.ts` | see above |
| `src/lib/variables.ts`, `paramForms.ts` | variables used and changed by runs; half-filled value forms, kept outside the row; one nobody began to fill in closes when the user goes on to another snippet |
| `src/lib/pipeline*.ts` | see **Visual pipelines** |
| `src/lib/scheduleOverview.ts` | when something runs next, for the Schedule screen; must agree with `main/scheduler.ts` |
| `src/lib/appearance.ts`, `accent.ts`, `tooltip.ts`, `toast.ts` | theme, scale and accent on the page, sound and notifications; the one tooltip; toasts (`sonner`) |
| `src/components/Card/` | a row: `Card`, its actions, value form, output |
| `src/components/Modals/` | one file per screen or dialog, logic beside it in plain `.ts` files (`editorForm.ts`, `healthIssues.ts`, `historyRows.ts`, `templateVariants.ts`, …) |
| `src/components/Modals/settings/` | one file per page of Settings; `helpTopics.ts` holds the help texts — a renamed button has to be renamed there too |
| `src/components/shared/` | what several of them use: `Dialog`, `ConfirmDialog`, `IconButton`, `StateIcon`, `EmptyState`, `CopyButton`, `SnippetPicker`, `ThemedSelect`, `ThemedCombobox`, `FieldError`, `scheduleForm.ts` |

### Cross-file import style in the renderer

Sibling `.ts`/`.tsx` files import each other **without** a file extension (`import { x } from './snippetsStore'`), the standard bundler-resolution style and the dominant convention across this codebase — match it for new code. The two exceptions, both load-bearing, not stylistic: type-only imports from the shared barrel always go through the `@shared/types` alias, never a relative path; and a handful of files still import `state`/`dom` from `modules/` with a relative path several directories up (e.g. `'../../../modules/state'`) since those two live outside `src/renderer/src/` — same extensionless style, just a longer path.

### UI-scale rendering (`applyAppearance()` in `lib/appearance.ts` + `.app-shell`)

Do **not** use CSS `zoom` on `#appShell` for the UI-scale feature — that was an earlier implementation and it left a visible gap at scale < 100% that exposed the transparent window's own black base paint on Windows (the same class of compositing quirk as the `hasShadow`/`thickFrame` issue below), because `zoom` shrinks the element's rendered box without anything filling the freed space. The fix: lay the element out *larger* than the viewport by the inverse of the scale factor, then transform-scale it back down to exactly 100%:
```js
const s = uiScale / 100;
dom.appShell.style.width = `${100 / s}%`;
dom.appShell.style.height = `${100 / s}vh`;
dom.appShell.style.transform = `scale(${s})`;
```

`.app-shell` has `transform-origin: top left` for this to anchor correctly. The transform is on `#appShell` only. Screens, dialogs and toasts are its siblings (inside `#reactRoot`) and are always drawn at 1:1, which is intentional; they end where the scaled nav bar begins, which is why `--nav` is multiplied by the scale.

### The look (`src/renderer/styles/`)

`style.css` only imports: `tokens.css`, `base.css` and `controls.css` first, then one file per area (`launcher`, `palette`, `editor`, `flows`, `screens`).

- **Every color, size and duration is a token in `tokens.css`.** A literal color anywhere else fails `lib/tokens.test.ts`, and so does a text color with less than 4.5:1 on any background of either theme. The light theme is written twice (chosen, and "System" through a media query), because CSS can't share a block between the two; the test compares them.
- **The accent is one color the user picks**; `lib/accent.ts` derives a shade readable as text and the color of text on top of it. Use `--accent-text` for text and lines, `--accent` with `--on-accent` for filled buttons.
- **The rail** is the one idea of the layout: a line on the left with a state icon per row (`StateIcon.tsx`). The list, results, history, schedule and the sections of the editor all use the same `.rail-row`/`.rail-node`/`.rail-main`. A state is always a shape as well as a color.
- **One accent button per view**, the thing the view is for. Everything else is a plain button with its name; an icon alone always goes through `IconButton.tsx`, which gives it a name and a tooltip.
- `[hidden]` is `display: none !important` in `base.css`, so it works on an element whose class sets `display`.
- Menus, screens and dialogs are `-webkit-app-region: no-drag` (`controls.css`). The search bar moves the window, and to Windows it does so even where something covers it: a click on Back there only grabbed the window.
- The smallest window is 520×440 and the largest interface scale 125 %. Check both together: the list has container queries for its row buttons.

**Fields.** No native `<select>` or `<datalist>`: `ThemedSelect.tsx` for a fixed short list, `ThemedCombobox.tsx` for text with suggestions, `SnippetPicker.tsx` for choosing a snippet, a pipeline or a step — as a form field, as a menu, or as a list of checkboxes.

**The snippet editor** is a sheet over the whole window: `EditorModal.tsx` with `react-hook-form` and zod, its sections in `editorFormSections.tsx`, and everything that can be tested without a UI in `editorForm.ts`. The form's shape is deliberately not the saved one: numbers stay text while they are typed, and steps are objects, because `useFieldArray` needs them to be. Sections that are rarely used are folded and say in their heading what is set in them (`editorFormSummary.ts`). An error of a whole `useFieldArray` lands at `errors.steps.root.message`, not `errors.steps.message`.

### Full-window screens (`lib/screens.ts`, `screenAnimation.ts`, `screenReturn.ts`)

Groups, Pipelines, Schedule, Health, History, Import and Settings are `.screen`s: they cover the list but not the nav bar. They share one z-index, so of two open ones the later in `App.tsx` is on top, whichever was opened last. Dialogs (`.modal-overlay`) are always above screens.

- **`closeAllScreens()`** comes before opening a screen from another place than its own button. The one exception is History, the last screen in `App.tsx`: a clicked notification opens it over anything, a half-made pipeline included.
- **`useScreenOpenAnimation(open)`** leaves out the fade-in when one screen replaces another; otherwise the list shows through for a moment.
- **`ScreenReturnTarget`** is where Back leads from a pipeline editor that was opened from Details or Schedule. Only that editor needs it. If you think a dialog does, it almost certainly doesn't: whatever it was opened from is still there under it.

### Windows-specific window setup (`src/main/window.ts`)

The launcher window is `frame: false` + `transparent: true` with CSS-drawn rounding/shadow (`.app-shell` in `style.css`), created `show: false` and only ever shown via `showWindow()`/`toggleWindow()` (hotkey, tray, or IPC) — don't flip `show: true` in committed code, that's a manual-testing-only knob. `hasShadow: false` and `thickFrame: false` are required on `BrowserWindow` — the default native shadow/thick-frame style paints a black rectangular artifact behind a transparent frameless window on Windows because it doesn't composite the alpha channel correctly. Don't re-enable them without re-verifying the corners. Neither disables edge-drag resizing, though — Chromium's own frameless-window resize hit-testing near the borders is independent of the native thick-frame style, so plain `resizable: true` is enough on top of `frame: false`.

**The window is resizable**, at least 520×440. The chosen size is saved (`windowSize`, debounced) and used on every show, centered on the primary display; `window-bounds.ts` has the arithmetic. The size is kept in `window.ts`, not asked from the window: at a display scale like 130 % Windows reports it rounded to physical pixels, and setting that again made the window grow by 2 px on every show.

**One copy per data folder** (`requestSingleInstanceLock()` in `index.ts`): a second start shows the running window. Two copies would run every schedule twice and overwrite each other's files.

**Hiding.** The window hides on blur, close and Escape; only the tray's Quit and installing an update (`app.isQuitting`) end the app. Before anything that takes the focus on the app's behalf — a terminal, a UAC prompt, a file dialog — `ipc.ts` calls `suppressNextBlurHide()`. A click on the tray icon takes the focus first, so `toggleFromTray()` doesn't bring back a window that this very click has just hidden.

**Icons.** `icon.ts` draws the tray and window icon at runtime; `build/generate-icon.js` draws the same mark into `build/icon.ico` before every pack (`beforePack.js`). They are two copies because electron-builder's hooks are plain Node JS outside the build; `icon.test.ts` compares them. `build/icon.ico` is ignored by git, `build/*.js` is not.

### Starting, hiding, quitting (`src/main/index.ts`, `loginItem.ts`, `tray.ts`)

Someone who starts the app is waiting for its window, so it opens as soon as it is drawn. Only a start by Windows stays hidden: the start-up entry carries `--hidden`. An entry made by 1.1.0 or earlier has no flag; the first start gives it one and stays hidden that once. Always go through `loginItem.ts` — Windows compares the entry by its arguments, so a plain `getLoginItemSettings()` says "off" for ours.

The window has no close button because it only hides. The first time it does, a notification says where it went. Quitting is in Settings → Behavior and in the tray menu.

### Global hotkey (`src/main/hotkey.ts`)

`registerHotkey(accelerator)` is the only place that calls `globalShortcut` — it tries the new shortcut and goes back to the previous one on failure, and tells the tray, whose menu shows the one that works. At startup `index.ts` tries the saved one, then `Control+Shift+Space`, then `Alt+Space`; a fallback does not overwrite the saved preference. `@shared/hotkey.ts`'s `hotkeyProblem()` refuses a shortcut without Ctrl, Alt or the Windows key: it is taken from every program, and a plain "A" made that letter impossible to type anywhere.

### Self-update (`src/main/updater.ts`)

Wraps `electron-updater`'s `autoUpdater` with `autoDownload`/`autoInstallOnAppQuit` both **off** — check, download, and install/relaunch are three separate, user-triggered actions (Settings → Updates), never something that happens on its own in the background. Same "nothing runs unless you click it" stance as the rest of this app, just applied to the app updating itself instead of a command running.

Update feed is **GitHub Releases on this repo**, configured via `build.publish` in `package.json` (`provider: "github"`, `owner`/`repo` pointing at `whosm1ke/snippetRunner`; it was called `ElectronBasics` before, and copies up to 1.0.9 still look there and are redirected, so never create a new repository with the old name. `build/create-github-release.js` does not follow redirects: `repo` has to be the current name) — `electron-builder` writes `latest.yml` (version + installer hash) into the release alongside the NSIS installer whenever a release is published (see the `npm run release` note under **Commands**), and `electron-updater` reads that file to decide whether a newer version exists. Since the repo is public, an installed copy needs no auth to check/download.

`checkForUpdates()` guards on `app.isPackaged` first — running via `npm start` has no `app-update.yml` (that file only exists inside a packaged app's resources, generated from the `publish` config), so calling into `electron-updater` from source throws a confusing low-level error instead of the friendly "updates only work in the installed app" message this checks for up front.

Every `autoUpdater` event (`checking-for-update`, `update-available`, `update-not-available`, `download-progress`, `update-downloaded`, `error`) is forwarded to the renderer over one `update-status` IPC channel rather than being the return value of the `check-for-updates`/`download-update` IPC calls — those calls just kick off the corresponding `electron-updater` call and resolve almost immediately; the actual result arrives later via the event. `useSettingsStore.ts` keeps the last-received status so reopening Settings mid-download shows where things actually are instead of resetting to "Check for updates."

`quitAndInstall()` explicitly sets `app.isQuitting = true` before calling `autoUpdater.quitAndInstall()` — same defensive pattern as the tray's Quit item (`tray.ts`) — because `window.ts`'s `close` handler intercepts and just hides the window unless that flag is already set, which would otherwise silently swallow the quit the installer needs.

## Clean code in this project

- **One concern per file, named for it**, and one sentence at the top that says what it owns. If you can't write that sentence, split the file. Keep it true when you change the file. Past a couple of hundred lines, look for the second concern.
- **Imports go one way — no cycles.** When two modules need each other, the shared part goes into a third, lower one (`useBatchStore.ts` for the list and the pipeline engine, `window-push.ts` for storage and the window).
- **One place per fact.** Wording, limits, what counts as success, what a placeholder is: if two screens say the same thing, they take it from the same function. Several of the bugs fixed in the 2026 redesign were two copies that had come to differ.
- **Decisions in plain `.ts`, drawing in `.tsx`.** Rules that can be tested don't belong in a component.
- **Something changed** goes through the event bus or a store, not a direct call chain.
- **Main-process storage modules share one shape**: `read…()`, `update…(mutate)`, a zod schema that backfills missing fields, all through `json-file.ts`. Copy `storage/groups.ts`.
- **React draws everything.** The one exception is the live text of a background process (`processEngine.ts`). Elements of `index.html` are looked up in `modules/dom.ts` only.
- **Comments explain why, not what** — above all where the obvious implementation is wrong.
- **Prefer the latest stable version of a dependency, and avoid deprecated APIs**, consistent with how this migration was done (TypeScript 7's native compiler, Vite 7, React 19, current `electron`/`electron-builder`/`electron-updater`). When a peer-dependency range forces an older minor (e.g. `@vitejs/plugin-react` pinned to the last 5.x release that supports Vite 7, since 6.x requires Vite 8), leave a comment on the pin explaining the constraint so a routine bump doesn't get silently reverted.

## Project structure

```
package.json              "main": "out/main/index.js"
electron.vite.config.ts    one config, three processes
vitest.config.ts            tests run in plain Node, with test/electron-stub.ts for 'electron'
tsconfig.json               solution file → tsconfig.node.json (main+preload) / tsconfig.web.json (renderer+shared)
docs/guide.md               everything the app can do, for its users; docs/images: pictures of README
src/
  main/
    index.ts                entry point — wiring, single-instance lock, quitting
    window.ts, window-bounds.ts, window-push.ts, tray.ts, hotkey.ts, icon.ts, loginItem.ts
    ipc.ts                   every ipcMain handler — delegates, no logic
    json-file.ts, paths.ts    reading and writing the data files, and where they are
    run-log.ts                the way into the run history; hides secret values
    safe-captures.ts          capture patterns with a time limit
    scheduler.ts              the 30-second tick: snippets, pipelines, groups
    unattendedRun.ts, groupRunner.ts, pipelineRunner.ts   runs with no one watching
    triggerServer.ts, fileWatcher.ts   what starts them besides a schedule
    computedVariables.ts, fetch-text.ts, updater.ts, env-utils.ts, ps-quote.ts
    shell/                    exec.ts, run-process.ts, find-shell.ts, cmd-line.ts, powershell.ts, elevated.ts,
                              process-manager.ts, kill-tree.ts, terminal.ts, history-import.ts
    storage/                  one file per data file, plus run-stats.ts, window-copy.ts, foreign-snippets.ts, ids.ts
  preload/index.ts            contextBridge — the only surface the window can reach, `satisfies ElectronAPI`
  shared/                     logic both sides need, and types/ (zod schemas and interfaces)
  renderer/
    index.html, style.css, styles/, app.ts, modules/
    src/                      main.tsx, App.tsx, legacyMounts.tsx, components/, store/, lib/, hooks/
test/electron-stub.ts
out/     build output (gitignored)
dist/    electron-builder's packages (gitignored)
build/
  afterPack.js               strips LICENSES.chromium.html
  beforePack.js, generate-icon.js   draw icon.ico before every pack
  create-github-release.js   run by the release scripts between the version bump and the build — see Commands
```

Tests sit next to what they test, as `*.test.ts`. The `build/*.js` files are the repo's only intentional non-TS files.

## Development

```bash
npm install
npm start
```

`npm run typecheck` and `npm test` before committing anything nontrivial — there's no pre-commit hook and no CI. After editing, `npm start` hot-reloads the renderer; a main/preload change makes electron-vite rebuild and relaunch the app. Read the note about the real profile under **Commands** first.
