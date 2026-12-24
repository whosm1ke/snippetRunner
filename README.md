<div align="center">

<img src="docs/images/icon.png" width="96" alt="">

# Snippet Runner

**Press a hotkey. Type a few letters. The command has run.**

A launcher for the PowerShell, Git Bash, WSL, Node.js, Python and SSH commands you keep retyping.

[![Windows 10 | 11](https://img.shields.io/badge/Windows-10%20%7C%2011-1F5E9E?style=flat-square)](#quick-start)
[![Download](https://img.shields.io/badge/Download-for_Windows-1F5E9E?style=flat-square)](https://github.com/whosm1ke/snippetRunner/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-5C5A54?style=flat-square)](LICENSE)

**English** · [Українська](README.uk.md)

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/images/list-dark.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/list-light.png">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/demo-dark.webp">
  <img src="docs/images/demo-light.webp" width="760" alt="Snippet Runner: typing “health” finds a snippet, Enter runs it and shows the answer; typing “dev” starts a server with live output">
</picture>

<sub>This is the real app at work. The snippets and their output are sample data.</sub>

[Quick start](#quick-start) · [What it does](#more-than-a-list) · [Keyboard](#keyboard) · [Safety](#before-you-automate) · [Guide](docs/guide.md)

</div>

---

Snippet Runner keeps your commands in one searchable list, one hotkey away from any program. Pick one, press Enter, and the output appears right under it. The window hides when you click away, and the hotkey brings it back.

- **Seven shells.** PowerShell, CMD, Git Bash, WSL, Node.js, Python, and SSH to another computer.
- **Runs by itself when you want it to.** On a schedule, when a file changes, or when another program asks.
- **Stays on your computer.** No account, no cloud, no telemetry.

## More than a list

<table>
  <tr>
    <td align="center" valign="top" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/form-dark.png"><img src="docs/images/form-light.png" width="410" alt="A snippet asks for the value of “environment” before it runs"></picture><br><b>Asks for what changes.</b> Write <code>{{host}}</code> in a command and you are asked for it at every run. Save a value once, and it fills in by itself.</td>
    <td align="center" valign="top" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/results-dark.png"><img src="docs/images/results-light.png" width="410" alt="The results of a pipeline: tests and build are done, a gate waits for an answer"></picture><br><b>Shows how every step ended.</b> Exit code, time and output, as soon as it is done. Here a release waits for your approval.</td>
  </tr>
  <tr>
    <td align="center" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/pipeline-dark.png"><img src="docs/images/pipeline-light.png" width="410" alt="A pipeline: tests lead to a build if they succeed and to a message if they fail"></picture><br><b>Pipelines.</b> Draw what happens next: if the tests pass, build; if they fail, tell the team; before the deploy, wait for your approval.</td>
    <td align="center" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/schedule-dark.png"><img src="docs/images/schedule-light.png" width="410" alt="The schedule: what runs by itself and when"></picture><br><b>Schedule.</b> Every few minutes, daily, or by a cron expression. One screen shows everything that runs by itself, soonest first.</td>
  </tr>
  <tr>
    <td align="center" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-dark.png"><img src="docs/images/editor-light.png" width="410" alt="The editor of a snippet"></picture><br><b>One form for everything.</b> Several steps, background processes, environment variables, administrator rights, what runs before and after.</td>
    <td align="center" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/history-dark.png"><img src="docs/images/history-light.png" width="410" alt="The history of runs"></picture><br><b>History.</b> The last 100 runs with their output. Search also looks inside the output.</td>
  </tr>
</table>

Also here: groups of snippets that run together, dev servers with Start, Stop and Restart, one search for every snippet and screen, a list of what failed and why, import from your terminal history, snippets shared by a team, and a dark and a light theme with your own accent color. The [guide](docs/guide.md) describes all of it.

## Quick start

1. Download `SnippetRunner-Setup-….exe` from the [latest release](https://github.com/whosm1ke/snippetRunner/releases/latest) and run it.
2. Press <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Space</kbd>. If another program already uses these keys, it is <kbd>Alt</kbd> <kbd>Space</kbd>.
3. Type `cpu` and press <kbd>Enter</kbd>. The five busiest processes appear under the snippet.

The app starts with 42 ready snippets for git, npm, docker, the network, the system and files. Change or delete any of them.

> [!NOTE]
> The installer has no paid digital signature yet, so Windows may show "Windows protected your PC". Click **More info → Run anyway**. If you would rather not install anything, take `SnippetRunner-….exe` without "Setup": it runs as it is, but does not update itself.

<details>
<summary><b>Run it from the code instead</b></summary>

<br>

You need [Node.js](https://nodejs.org) and Git.

```powershell
git clone https://github.com/whosm1ke/snippetRunner
```

```powershell
cd snippetRunner
```

```powershell
npm install
```

```powershell
npm start
```

The window opens right away, and the hotkey is the same.

</details>

### Your first snippet

Press <kbd>Ctrl</kbd> <kbd>N</kbd> and fill in three fields:

| Field | For example |
|---|---|
| Name | Ping a host |
| Tag | network |
| Command | `Test-Connection {{host}} -Count 4` |

Save it, press <kbd>Enter</kbd>, and it asks for the host.

## Keyboard

| Keys | What they do |
|---|---|
| <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Space</kbd> | Show or hide the window, from any program. You can change it in Settings → Behavior |
| <kbd>↑</kbd> <kbd>↓</kbd> | Move through the list |
| <kbd>Enter</kbd> | Run the open snippet |
| <kbd>1</kbd> … <kbd>9</kbd> | Run one of the first nine, when you are not typing in a field |
| <kbd>Ctrl</kbd> <kbd>K</kbd> | Find any snippet or screen |
| <kbd>Ctrl</kbd> <kbd>N</kbd> | New snippet |
| <kbd>Ctrl</kbd> <kbd>C</kbd> | Copy the open snippet |
| <kbd>Ctrl</kbd> <kbd>D</kbd> | Duplicate it |
| <kbd>Ctrl</kbd> <kbd>P</kbd> | Pin or unpin it |
| <kbd>Ctrl</kbd> <kbd>H</kbd> | History |
| <kbd>Esc</kbd> | Close what is open, then hide the window |

## Before you automate

> [!IMPORTANT]
> Snippet Runner runs exactly what you wrote, at once and without a question. That includes `Remove-Item`, and it includes runs by schedule and by trigger. This is on purpose: the commands are yours. Read a snippet you got from someone else before you run it.

- **Administrator rights** are never taken silently: Windows asks every time. A scheduled run never gets them.
- **Secret variables** are encrypted on disk with your Windows account and hidden in the history.
- **The trigger server** is off until you turn it on. It answers only this computer, and only with the right token.
- **The network** is used for update checks and for the shared snippets you subscribed to. Everything else is what your own commands do.

Your data is in `%APPDATA%\snippet-runner`, in plain JSON files. **Settings → Data** exports the snippets to one file.

## Development

```powershell
npm test
```

```powershell
npm run typecheck
```

To build the installer and the portable app into `dist`:

```powershell
npm run build
```

The app is Electron with TypeScript and React. `src/main` runs the commands and keeps the files, `src/renderer` is the window, `src/preload` is the only bridge between them, `src/shared` holds the types and logic that both use. [CLAUDE.md](CLAUDE.md) explains the structure and the reasons behind it.

## License

[MIT](LICENSE)
