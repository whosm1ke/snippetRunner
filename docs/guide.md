# Snippet Runner: the guide

[← Back to the main page](../README.md)

Most of this is also inside the app, in **Settings → Help**.

**The basics:** [When a command fails](#when-a-command-fails) · [The window](#the-window) · [The list](#the-list-of-snippets) · [The editor](#the-editor) · [Shells](#shells) · [Placeholders and variables](#placeholders-and-variables)
**Running:** [Background processes](#background-processes) · [Several steps](#several-steps) · [One before or after another](#one-before-or-after-another) · [Checking the result](#checking-the-result) · [Several at once and groups](#several-at-once-and-groups) · [Pipelines](#pipelines)
**By itself:** [Schedules](#schedules) · [HTTP trigger](#http-trigger) · [File-watch triggers](#file-watch-triggers)
**The rest:** [History](#history) · [Problems](#problems) · [From terminal](#from-terminal) · [Shared snippets](#shared-snippets) · [Settings](#settings) · [Limits](#limits) · [Your data](#your-data) · [Security](#security)

---

## When a command fails

Read the red text first: it comes from the command itself. Then look at the folder it ran in, next to the exit code. A snippet without a folder of its own runs in your home folder, while `git`, `npm` and `docker compose` need the folder of a project. Click **Choose folder…** under the result, or set it in **Edit**.

If the command works in a terminal but not here, turn on **Developer mode** in **Settings → Behavior**: it shows the exact call.

## The window

The hotkey, <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Space</kbd> unless you changed it, shows and hides the window from any program. A click on its icon next to the clock does the same. The window hides when you click outside it, press <kbd>Esc</kbd> or close it. The app itself keeps running, so that schedules work and the hotkey answers at once. To quit it, use **Settings → Behavior → Quit Snippet Runner**, or right-click the icon.

Drag the top of the window to move it and its edges to resize it. The size is remembered.

The bar at the bottom leads to the other screens. While background processes run, it says how many; a click on that shows them one by one.

## The list of snippets

Click a row to open it: you see the whole command, everything you can do with it, and its last output. Point at any other row, and the same actions appear as icons at its end. The icon at the start of a row says how its last run ended.

| To do this | Do that |
|---|---|
| Find a snippet | Type. Search looks at names, tags, commands, steps, folders and notes for every word you type. If nothing has them, it looks for something close, in case of a typo |
| Show one tag | Click it under the search box |
| Sort | Choose *Pinned first*, *A–Z*, *Most used* or *Recently run* |
| Split the list by tag | Click the button next to the sorting. Each tag then has its own **Run all** |
| Run one of the first nine rows | Press its number while you are not typing in the search box |
| Keep a snippet at hand | Pin it with the star or <kbd>Ctrl</kbd> <kbd>P</kbd>. It goes to the top and into the bar under the search box, where one click runs it |
| Put the rows in your own order | Sort by *Pinned first* and drag a row by its left edge. This works while nothing is searched, filtered or grouped |
| Continue by hand | Click **Open in terminal**: a terminal window opens, runs the command and stays open |
| Copy | **Copy** takes the command. The arrow next to it also offers a Markdown code block and one line with the steps joined by a semicolon |
| Delete | Delete doesn't ask first. The message that appears has an **Undo** for 12 seconds |

A right-click on a row offers the same and **Generate variants…**.

**Details**, the *i* icon, shows what runs before and after the snippet, which groups and pipelines it is in, its schedule and how often it ran. The snippet ID for the HTTP trigger is here too.

### Output

Output that is JSON is shown with indents. After the second run, **What changed** compares the output with the previous one. Text in the output can be selected, and the button above it copies all of it.

### Find anything by name

**Find** at the bottom of the window, or <kbd>Ctrl</kbd> <kbd>K</kbd> on any screen, finds a snippet or a screen by name, typos included. <kbd>Enter</kbd> runs the snippet or opens the screen. A snippet that asks for a value opens in the editor instead.

## The editor

**New**, or <kbd>Ctrl</kbd> <kbd>N</kbd> on any screen, opens an empty form, **Edit** an existing snippet. Only the name and the command are required. Sections you need less often are folded, and each says in one line what is set in it.

- **Name, icon, tag.** Any tag you type appears under the search box. A new snippet starts with the one that is open there.
- **Command.** What the shell gets.
- **Folder it runs in.** Your home folder if you leave it empty. A folder icon in the row opens the one you chose.
- **Run as administrator.** PowerShell only. Windows asks for your permission at every run.
- **Environment variables.** Set for the runs of this snippet only, on top of those Windows already has. A value may contain a `{{placeholder}}`.
- **Send text to the command's input.** For commands that read from standard input.
- **Notes.** Shown when you open the row.

A form with unsaved changes asks before it closes, a pipeline too.

## Shells

| Shell | How the command runs | Good to know |
|---|---|---|
| PowerShell | `powershell.exe -Command` | The default, and the only one that can run as administrator |
| CMD | `cmd.exe /c` | |
| Git Bash | `bash.exe -lc` | Found in PATH or where Git for Windows installs it |
| WSL | `wsl.exe -e bash -lc` | Your default distribution |
| Node.js | `node -e` | The command is JavaScript |
| Python | `python -c` | The command is Python |
| SSH | `ssh.exe user@host` | Runs on another computer |

Text is UTF-8 everywhere, so letters of any language come out right. If a shell is not installed, the run says which one was not found.

**SSH.** Fill in the host, the port and the user. The app uses the SSH client built into Windows and can't ask for a password, so you need a key: your default one, or the one in *Key file*. The folder it runs in is one over there.

## Placeholders and variables

Write `{{name}}` anywhere in a command, and you are asked for that value at every run:

```powershell
Test-Connection {{host}} -Count 4
```

**A variable** is a value saved once. It fills every placeholder with the same name, in all snippets. Click **Variables…** beside the command in the editor, or **Settings → Data → Manage variables…**, to see them all. If you type another value at a run, the variable takes it.

- **Secret** hides the value on the screen and encrypts it on disk. Only your Windows account on this computer can read it.
- **Take from a snippet** makes the output of a snippet the value. Refresh it by hand or every few minutes. For example, `{{branch}}` can always be what `git branch --show-current` prints.

**Save a piece of the output.** In the editor, under **Check the result, save a value from it**, click **Save a value from the output**, name the variable and write a regular expression. Its first group in brackets is saved, or the whole match if it has none. For `id: (\w+)` and the output `id: a81f`, the variable becomes `a81f`.

**Generate variants.** To turn one snippet with a placeholder into several ready ones, right-click it, choose **Generate variants…** and enter one value per line.

## Background processes

For commands that don't end by themselves: a dev server, `docker compose up`, `tail -f`. Turn on **Run in the background**, and the snippet gets **Start**, **Stop** and **Restart** instead of **Run**, and its output appears as it comes.

- **Restart if it crashes** brings it back up to 5 times. A process that stayed up for a minute gets all 5 again.
- Hiding the window doesn't stop it. **Stop**, or quitting the app, ends it with everything it started.

## Several steps

Turn on **Several steps** to run a list of commands one after another. The result shows how each of them ended. **Stop if a step fails** skips the rest after a failure; otherwise they still run. Placeholders are asked for once, before the first step.

## One before or after another

In the editor, under **Run another snippet first or next**:

- **Run first** starts another snippet before this one. If it fails, this one doesn't run.
- **Run next** starts another one after this one has succeeded.

For anything that branches, use a [pipeline](#pipelines).

## Checking the result

A command can end with exit code 0 and still not have done its job. Under **Check the result, save a value from it**, say which exit code you expect, or what the output must contain. A run that doesn't match is shown as failed. This counts when you run the snippet itself; groups, pipelines, schedules and triggers go by the exit code alone.

## Several at once and groups

**Once:** click **Run several** at the top, check the snippets, then **Set order and run…**. They run one after another or all at once, and the results take the whole window.

**Often:** save them as a group. Open **Groups**, click **New group**, name it and check the snippets. A group keeps links to snippets, not copies, so a changed snippet is changed in the group too. It can have a schedule of its own. **Run** starts them in the saved order; the arrow beside it lets you change the order for once, or run them all at once.

If any of the snippets needs a value, you are asked before the start.

## Pipelines

A pipeline is like a group, but each step decides what comes next: go on if it succeeds, do something else if it fails. A new installation has a small one to look at, *Check my connection*. Open **Pipelines**, click **New pipeline** and add steps from the bar above the canvas:

| Step | What it does |
|---|---|
| Snippet | Runs a snippet. It can try again several times before it counts as failed |
| Delay | Waits |
| Gate | Stops and waits for your approval |
| Sub-pipeline | Runs another pipeline as one step |
| Group | Runs all snippets of a group as one step |

1. Drag from the dot on the right of a step to the dot on the left of the next one, or select a step and use **Connect to…**.
2. Click a connection to choose when it is followed: the step *succeeds*, *fails*, *either way*, *exits with* a code, or its output *contains* a text.
3. If several connections lead to one step, choose in its settings whether any of them is enough or all are needed.

A right-click on a step or a connection shows what you can do with it. **Arrange** tidies up the canvas. **Schedule** lets the pipeline run by itself and limits how many steps run at once. Steps that nothing leads to all start at once.

## Schedules

A snippet, a group or a pipeline can run by itself. Turn it on where you edit it:

- **every so many minutes**;
- **daily** at a set time;
- by a **cron expression** with five fields. `*/15 * * * *` is every 15 minutes, `0 9 * * 1-5` is 9:00 on weekdays.

**Schedule**, at the bottom of the window, lists them all, soonest first, and what runs [when a file changes](#file-watch-triggers). **Run now** starts one at once.

- They run while the app is running, even with its window hidden. A daily run missed because the app was closed is made up for later the same day.
- Nobody is there to ask, so every placeholder needs a value: in the schedule itself, or in a variable with that name. Without it the run is skipped.
- A gate counts as not approved.
- A scheduled run never gets administrator rights.

## HTTP trigger

Another program on this computer can start a snippet: a script, a build, the Windows Task Scheduler. Turn it on in **Settings → Automation**, choose the snippet there and copy the address:

```
POST http://127.0.0.1:<port>/run/<snippetId>?token=<token>
```

The token can also go into the `X-Trigger-Token` header.

**Values for placeholders** go into the address, like `&target=prod`, or into a JSON body with `Content-Type: application/json`. If a name is in both, the body wins. If it is in neither, the variable with that name is used.

```json
{"values": {"target": "prod"}}
```

**A group** runs at `/run-group/<groupId>`; the ID is in its **Details**. Values in the address go to all its snippets, values in the body to one snippet each. The answer lists how each of them ended. Its status is 200 if all succeeded and 207 if any failed or was skipped.

```json
{"values": {"<snippetId>": {"target": "prod"}}}
```

## File-watch triggers

A snippet can run whenever a file or folder changes, to rebuild on save for example. In **Settings → Automation** click **Watch a folder or file…** and choose the snippet. A folder is watched with everything in it. Many changes at once cause one run.

## History

**History**, or <kbd>Ctrl</kbd> <kbd>H</kbd> on any screen, keeps the last 100 runs of every kind with the beginning of their output. Click a run to see it, or point at it to run it again or copy its command. Search looks at names, commands and output. A run says what started it: a schedule, a trigger, a group or a pipeline.

## Problems

Lists the snippets whose last run failed, with the reason, and those that point to something that is gone: a folder, another snippet. **Show output** opens that run, **Edit** opens the snippet. The screen changes nothing itself.

## From terminal

**From terminal** lists the commands you typed into PowerShell and Git Bash. Check one, or several to make one snippet with a step for each, in the order you typed them. The button that creates it says how many steps it will have; **Create and edit…** opens it in the editor first. Your history files are only read, never changed.

## Shared snippets

Subscribe to a list of snippets that someone keeps on the web: a JSON file like the one **Export…** makes. Add its address in **Settings → Shared snippets**. **Sync** brings in later changes and keeps your pins, run counts and schedules.

> [!WARNING]
> Such a list holds commands that will run on your computer. Subscribe only to one whose author you trust, and look at what a sync brought in.

Unsubscribing deletes its snippets, with any changes you made. Duplicates you made of them stay.

## Settings

| Page | What is there |
|---|---|
| Appearance | Dark, light or system theme, accent color, density, interface scale, background blur |
| Behavior | The hotkey, a sound and a Windows notification when a command finishes, developer mode, quitting the app |
| Automation | The HTTP trigger and file-watch triggers |
| Updates | Check, then download, then restart to install. Nothing updates by itself. Works only in the installed app |
| Shared snippets | Subscriptions |
| Data | Start with Windows, variables, export and import |
| Help | Short answers about every feature |

**The hotkey.** Click the field, press the new keys, then **Save**. If another program already uses them, the old ones keep working.

**Developer mode** adds a line under each output with the program and arguments Windows was given. It helps when a command behaves differently here than in a terminal.

**Import…** adds the snippets from a file to yours and never replaces any.

## Limits

| | |
|---|---|
| One run | 10 minutes, then it is stopped. For longer ones use a background process |
| Output of one run | 5 MB, then it is stopped |
| A command | 5,000 characters |
| Steps in a snippet | 20 |
| Environment variables in a snippet | 20 |
| Snippets from one subscription | 200 |
| History | 100 runs |

## Your data

Everything is in `%APPDATA%\snippet-runner`, in JSON files you can read and copy:

| File | What is in it |
|---|---|
| `snippets.json` | Your snippets |
| `groups.json`, `pipelines.json` | Groups and pipelines |
| `variables.json` | Variables; secret values are encrypted |
| `history.json` | The last 100 runs |
| `libraries.json`, `watch-triggers.json` | Subscriptions and file-watch triggers |
| `app-settings.json` | The hotkey, the window size, the HTTP trigger |

The theme, the accent color and the other settings of the look stay with the window, not in these files.

If a file turns out to be damaged, the app keeps a copy of it next to the original, with `.corrupt-` in its name, and tells you.

## Security

- **There is no check for dangerous commands**, on purpose. A snippet runs exactly when you, a schedule, a pipeline or a trigger starts it. Whoever writes the snippet answers for it.
- **The window has no direct access to the system.** It runs in Electron's sandbox and reaches files and commands only through a short, fixed list of calls.
- **Administrator rights** always go through the Windows prompt.
- **Secret variables** are encrypted with Windows DPAPI. In the history their values are replaced with dots. Any program that runs under your account could still decrypt them, so this is not a password manager.
- **The HTTP trigger** listens on `127.0.0.1` only and checks the token on every request.
- **The app itself goes online** only to check for updates and to sync the shared snippets you subscribed to.
