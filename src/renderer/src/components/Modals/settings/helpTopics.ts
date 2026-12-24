// helpTopics.ts — the texts of Settings → Help: what each feature does and
// how to turn it on, in the words the buttons and menus use.

export interface HelpTopic {
  id: string;
  title: string;
  summary: string;
  steps: string[];
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'groups',
    title: 'Groups',
    summary: 'Save a set of snippets once, then run them all together on demand — no reselecting every time.',
    steps: [
      'Open Groups from the header icon (or "Open Groups" in the command palette, Ctrl+K).',
      'Click "+ New group", give it a name and an optional description.',
      'Check every snippet that belongs in the group — use the filter box above the list if you have more than a handful.',
      'Save. The card now shows which snippets are in it and a Run/Edit/Duplicate row.',
      'Click "Run" — pick sequential or parallel and hit go, same run-configuration screen a manual batch run uses.',
    ],
  },
  {
    id: 'pipelines',
    title: 'Pipelines',
    summary: 'A branching graph of existing snippets — run different steps depending on whether the previous one succeeded.',
    steps: [
      'Open Pipelines from the header icon, "+ New pipeline".',
      'Use the toolbar\'s left group (Snippet / Delay / Gate / Sub-pipeline) to place steps on the canvas.',
      'Drag from a step\'s right-hand dot onto another step\'s left-hand dot to connect them — or select a step and use "Connect to…" in the inspector if a precise drag is fiddly.',
      'Click a connection\'s pill label to choose its condition (success / failure / always / exit code / output contains).',
      'Click a step to open the inspector: "Change step…" swaps its snippet, "Edit snippet…" opens that snippet\'s own settings directly, "Duplicate" copies it.',
      'Use "Auto-arrange" to lay everything out neatly, then Run — the canvas stays open and paints each step\'s live status as it runs.',
      'Optional: the toolbar\'s "Settings" button lets the whole pipeline run on its own schedule, and caps how many branches run at once.',
    ],
  },
  {
    id: 'variables',
    title: 'Global variables',
    summary: 'Give a value a name once, and it pre-fills any {{name}} placeholder that matches, across every snippet.',
    steps: [
      'Open Settings → Data → "Manage variables…".',
      'Click "+ Add variable", type a name (matching the {{name}} used inside a snippet) and its value.',
      'Toggle the eye icon to mark it secret — its value is then encrypted at rest and hidden in the UI.',
      'Toggle the link icon to compute the value by running a snippet instead of typing it by hand — pick a source snippet and whether it refreshes manually or on an interval.',
      'From now on, running any snippet with a matching {{name}} pre-fills it automatically — including unattended runs (scheduled, triggered, file-watch, pipeline steps), which resolve against these same saved variables instead of failing.',
    ],
  },
  {
    id: 'schedule',
    title: 'Scheduling a snippet, pipeline, or group',
    summary: 'Run a snippet, a whole pipeline, or a whole group automatically on an interval, daily at a set time, or on a cron expression.',
    steps: [
      'Snippet: open its editor, turn on "Run on a schedule". Pipeline: open it, click the toolbar\'s "Settings" button, turn on "Run this whole pipeline on a schedule". Group: open it, click the header\'s "Schedule" button, turn on "Run every snippet in this group on a schedule".',
      'Pick Interval / Daily / Cron and fill in its one field, same control everywhere.',
      'Save — the Schedule screen (header icon) now lists it under its own tab (Snippets / Pipelines / Groups), soonest-due first, with an Edit action (and, for snippets and groups, a "Run now" action too).',
      'An unresolved {{placeholder}} anywhere in a scheduled run — a snippet\'s own, a pipeline step\'s, or a group member\'s — pulls its value from a matching saved global variable instead of failing — see "Global variables" above. A snippet\'s own schedule can also have fixed values, set right under the schedule.',
      'A pipeline\'s "gate" node always auto-skips on a scheduled run — there\'s nowhere to ask for manual approval unattended.',
    ],
  },
  {
    id: 'triggers',
    title: 'HTTP triggers',
    summary: 'Run a snippet from outside the launcher — a scheduled task, a CI job, another script — with a local HTTP call.',
    steps: [
      'Settings → Automation → enable the trigger server.',
      'Copy the token (and the example URL, prefilled with the port and token).',
      'POST that URL with a real snippet id in place of <snippetId> — copy the id from the snippet\'s Details panel.',
      'To fill in {{placeholder}}s for that one call specifically (without saving a global variable): add them as extra query params, e.g. ...&target=prod — anything besides token is treated as a placeholder value.',
      'Or send a JSON body instead: POST with Content-Type: application/json and a body of {"values": {"target": "prod"}} (a plain {"target": "prod"} body works too).',
      'Query params and a JSON body can be combined — the JSON body wins if the same name appears in both. Still falls back to a saved global variable for any name neither one sets.',
      'To run a whole Group instead of one snippet: POST to .../run-group/<groupId> (copy the id from the group\'s editor) — every member snippet runs, one aggregate notification and JSON response covers the whole group.',
      'A group run\'s JSON body values are nested one level deeper, keyed by snippet id: {"values": {"<snippetId>": {"target": "prod"}, "<otherSnippetId>": {"count": "3"}}} — query params still apply to every snippet in the group that has a matching placeholder name.',
      'The response lists a per-snippet result (ok/exitCode, or skipped with the missing names) — status 200 if every member ran cleanly, 207 if any one was skipped or failed.',
      'Loopback-only by design (127.0.0.1) — never reachable from another machine.',
    ],
  },
  {
    id: 'file-watch',
    title: 'File-watch triggers',
    summary: 'Run a snippet automatically whenever a chosen file or folder changes — a rebuild-on-save, for example.',
    steps: [
      'Settings → Automation → "+ Add file-watch trigger", choose a file or a folder (a folder is watched with everything in it).',
      'Pick which snippet to run when that path changes, using the same snippet picker every other "pick a snippet" field uses.',
      'Several changes in quick succession (a build tool writing many files at once, for example) cause one run, not one each.',
      'Like every other unattended path, an unresolved {{placeholder}} is filled from a saved global variable rather than failing the run.',
    ],
  },
  {
    id: 'background',
    title: 'Background / long-running processes',
    summary: 'Start/Stop/Restart controls instead of Run — for dev servers, `docker compose up`, `tail -f`, watchers.',
    steps: [
      'In a snippet\'s editor (single-command only), turn on "Run as a background process".',
      'Its card now shows Start/Stop instead of Run, streaming live output as it happens.',
      'Turn on "Restart automatically if it crashes" if the process should recover itself (capped at 5 restarts before giving up).',
      'Stopping — or quitting the app — always kills the whole process tree, not just the top-level shell, so nothing keeps running invisibly.',
    ],
  },
  {
    id: 'templates',
    title: 'Generate variants (templates)',
    summary: 'Turn one parameterized snippet into several concrete copies at once, instead of running it once per value by hand.',
    steps: [
      'Right-click a snippet that has at least one {{placeholder}} → "Generate variants…".',
      'If it has more than one, pick the placeholder to vary, then enter one value per line.',
      'Check the count, then click "Generate" — each value becomes its own real snippet. Other placeholders stay, to be filled in when you run it.',
    ],
  },
  {
    id: 'libraries',
    title: 'Libraries',
    summary: 'Subscribe to a snippet feed hosted elsewhere and keep a local copy in sync.',
    steps: [
      'Settings → Libraries → paste the feed URL, subscribe.',
      'Its snippets appear in your list with a small badge marking where they came from.',
      'Re-sync anytime to pull in changes — pins/run counts/last-run on existing rows are kept, only the content updates.',
      'Removing a subscription deletes every snippet that still traces back to it.',
    ],
  },
  {
    id: 'batch',
    title: 'Batch runs & select mode',
    summary: 'Run several snippets together without saving them as a Group first.',
    steps: [
      'Click the checkmark icon in the header to enter select mode, then check the snippets you want.',
      'Click "Configure & run…" in the bar that appears — same order/mode screen a Group\'s "Run" uses.',
      'A parameterized snippet with nothing to fill it in is skipped and marked as such, not run with broken text.',
    ],
  },
  {
    id: 'health',
    title: 'Health',
    summary: 'A read-only scan for problems that only show up once you actually run something: broken working directories, dangling run-before/run-after links, and snippets whose last run failed.',
    steps: [
      'Open Health from the header icon (or the command palette).',
      'Each flagged snippet lists what\'s wrong, with "Details" and "Fix…" (opens its editor) actions right on the row.',
      'Click "Rescan" any time — Health never changes anything on its own, it only surfaces what\'s worth a look.',
    ],
  },
  {
    id: 'command-palette',
    title: 'Command palette',
    summary: 'Ctrl+K from anywhere in the launcher — fuzzy-run any snippet by name/tag/command, or jump straight to any other screen.',
    steps: [
      'Press Ctrl+K.',
      'Type part of a snippet\'s name, tag, or command (typos included), or type a screen\'s name ("groups", "pipelines", "health", "schedule", "settings", "help", …) to jump straight to it.',
      'Enter (or a click) runs the selected snippet immediately, same as its card\'s Run button — a parameterized one opens the editor instead, since there\'s no card here to show the inline form on.',
    ],
  },
  {
    id: 'terminal-history',
    title: 'Import from terminal history',
    summary: 'Turn commands you already typed into PowerShell or Git Bash into a saved snippet, instead of retyping them.',
    steps: [
      'Open "Import from terminal history" from the header icon.',
      'Check off one or more lines — several become an ordered multi-step sequence, in the order you originally typed them.',
      '"Create snippet" saves it as-is; "Create & edit…" drops you into the full editor first to add a tag, working directory, and so on.',
    ],
  },
  {
    id: 'captures',
    title: 'Capture output into a variable',
    summary: 'Pull a value straight out of a run\'s output into a global variable — the next snippet using {{that name}} gets it automatically.',
    steps: [
      'In a snippet\'s editor, under "Capture from output", click "+ Add capture".',
      'Name the variable to write, and a regex to extract the value — group 1 if the pattern has one, the whole match otherwise.',
      'Every run (manual or unattended) re-extracts and updates that global variable — a capture never touches an existing variable\'s "secret" flag either way.',
    ],
  },
  {
    id: 'assertions',
    title: 'Assertions (expect exit code / output contains)',
    summary: 'Mark a run as failed even when the shell itself exited 0 — useful for a health-check-style command where "ran without error" isn\'t the same as "passed".',
    steps: [
      'In a snippet\'s editor, fill in "Expect exit code" and/or "Expect output contains".',
      'After the run, the result is checked against both — a mismatch shows as a failure, called out separately from the shell\'s own exit code.',
      'Leave both blank for the plain default (exit code 0 = success).',
    ],
  },
  {
    id: 'env-vars',
    title: 'Per-snippet environment variables',
    summary: 'Set environment variables for just one snippet\'s own run, without touching your system-wide environment.',
    steps: [
      'In a snippet\'s editor, under "Environment variables", click "+ Add variable".',
      'Fill in KEY and value — up to 20 pairs, merged on top of the normal environment for that run only.',
    ],
  },
  {
    id: 'run-chaining',
    title: 'Run-before / run-after chaining',
    summary: 'Chain two snippets directly, without building a whole Pipeline for something this simple.',
    steps: [
      '"Run after this one" (in a snippet\'s editor) picks a snippet to auto-run once this one succeeds.',
      '"Run before this one" picks a snippet that always runs first, skipped if it fails.',
      'A chain that would loop back on itself is refused at save time. For branching on success vs. failure specifically, reach for a Pipeline instead — see "Pipelines" above.',
    ],
  },
  {
    id: 'ssh',
    title: 'Running a command over SSH',
    summary: 'Run a snippet on a remote host instead of this machine, using Windows\' own built-in OpenSSH client.',
    steps: [
      'In a snippet\'s editor, set Shell to "SSH".',
      'Fill in Host, Port (default 22), Username, and optionally an identity file — leave the identity file blank to fall back to ssh\'s own default/agent.',
      'The snippet\'s "Working directory" still applies — it\'s folded into the remote command as a `cd`, since a local working directory has no meaning for a process that isn\'t running on this machine.',
    ],
  },
  {
    id: 'run-history',
    title: 'Run history & search',
    summary: 'Every run — single, sequence, scheduled, batch, pipeline, or triggered — is logged, up to the last 100, searchable by name, command text, or captured output.',
    steps: [
      'Open run history from the header icon (or Ctrl+H).',
      'Search matches name, command text, AND output — not just what\'s visible in the list.',
      'Expand a row to see its full output.',
    ],
  },
  {
    id: 'details',
    title: 'A snippet\'s Details panel',
    summary: 'The small "i" icon on a card — dependencies, schedule, which groups/pipelines it\'s used in, run stats, and its id.',
    steps: [
      'Click the small info icon on a card.',
      'Copy its Snippet ID from the Stats section — that\'s what an external HTTP trigger URL needs (see "HTTP triggers" above).',
      'Every run-before/run-after/group/pipeline link shown here is clickable, straight into that other snippet/group/pipeline.',
    ],
  },
  {
    id: 'copy-as',
    title: '"Copy as…" (Markdown / one-liner)',
    summary: 'Copy a snippet in a different shape than its own command text — for pasting into a chat or docs, or a script that needs it as a single line.',
    steps: [
      'Click the small caret next to a card\'s Copy button.',
      '"Copy as Markdown" wraps it in a fenced code block, language-tagged by its shell.',
      '"Copy as one-liner" joins every step of a multi-step snippet with `;` into a single line.',
    ],
  },
  {
    id: 'card-actions',
    title: 'Pin, duplicate & manual reorder',
    summary: 'Quick per-card actions beyond Run, for keeping your most-used snippets fastest to reach.',
    steps: [
      'The star icon (or Ctrl+P on the selected card) pins a snippet to the top and the Favorites bar.',
      'Ctrl+D duplicates the selected card.',
      'Set sort order to "Pinned first" (the dropdown next to the tag filters) to drag cards into your own order via the small handle on the left of each card — only available with no active search, tag filter, or grouping.',
    ],
  },
  {
    id: 'undo-delete',
    title: 'Undoing a delete',
    summary: 'Deleting a snippet isn\'t final for as long as its toast is still on screen.',
    steps: [
      'Click Delete on a card (or its context menu).',
      'Click "Undo" on the toast that appears — it restores the exact same snippet at the exact same position.',
    ],
  },
  {
    id: 'hotkey',
    title: 'Custom global hotkey',
    summary: 'Change the keyboard shortcut that shows/hides the launcher from anywhere in Windows.',
    steps: [
      'Settings → Behavior → click the "Global hotkey" field, press the combination you want, click Save.',
      'If it\'s already claimed by another app, you\'re told and the previous one stays active — you\'re never left without a working hotkey.',
    ],
  },
  {
    id: 'dev-mode',
    title: 'Developer mode',
    summary: 'Shows exactly what this app actually handed to Windows for a run — the real executable and arguments, not just the command you typed.',
    steps: [
      'Settings → Behavior → turn on "Developer mode".',
      'Run any snippet, then look right under its output — a new line shows the literal file (e.g. powershell.exe) and argv this app invoked for that run.',
      'Useful for the rare case where a command behaves differently here than when you type it yourself into a terminal — this shows exactly how it was quoted/wrapped for that shell, which is often the actual difference.',
      'Off by default since most runs don\'t need it — it adds a line to every single output panel.',
    ],
  },
  {
    id: 'updates',
    title: 'Checking for updates',
    summary: 'Nothing updates itself in the background — checking, downloading, and installing are three separate, explicit clicks.',
    steps: [
      'Settings → Updates → "Check for updates".',
      'If a newer version is published, download it, then restart to install — this only works in the installed app, not when running from source.',
    ],
  },
  {
    id: 'backup',
    title: 'Export & import your library',
    summary: 'Back up your whole snippet library to a file, or move it to another machine.',
    steps: [
      'Settings → Data → "Export snippets…" saves everything to a JSON file you choose.',
      '"Import snippets…" adds a previously exported file\'s snippets to your existing library with fresh ids — it never overwrites or duplicates anything by accident.',
    ],
  },
];
