// helpTopics.ts — the texts of Settings → Help: what each feature is for and
// where to find it, in the words the buttons themselves use. Keep them short;
// a renamed button has to be renamed here too.

/** A paragraph, or an example to copy. */
export type HelpText = string | { code: string };

export interface HelpTopic {
  title: string;
  text: HelpText[];
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    title: 'A command failed. What now?',
    text: [
      'Read the red text first: it comes from the command itself. Then look at the folder it ran in, next to the exit code. git, npm and docker compose need the folder of a project: click Choose folder… under the result, or set it in Edit.',
      'If the command works in a terminal but not here, turn on Developer mode in Settings → Behavior: it shows the exact call.',
    ],
  },
  {
    title: 'Groups',
    text: [
      'A group is a set of snippets you run together. Open Groups at the bottom of the window, click New group, name it and check the snippets that belong to it.',
      'Run starts them one after another in the order you saved. The arrow beside it lets you change the order for once, or run them all at once.',
    ],
  },
  {
    title: 'Pipelines',
    text: [
      'A pipeline runs snippets step by step, and how a step ended decides what comes next. Open Pipelines, click New pipeline and add steps from the bar above the canvas: snippets, delays, gates that wait for your approval, other pipelines and groups.',
      'Drag from the dot on the right of a step to the dot on the left of the next one, or select a step and use Connect to…. Click a connection to choose when it is followed: the step succeeds, fails, either way, ends with a certain exit code, or prints a certain text.',
      'A right click on a step or a connection shows what you can do with it. Arrange tidies up the canvas. Schedule lets the pipeline run by itself and limits how many steps run at once.',
    ],
  },
  {
    title: 'Global variables',
    text: [
      'Save a value once and it fills every placeholder with the same name. Mark it secret to hide and encrypt it, or link it to a snippet so its output becomes the value.',
      'Write {{name}} in a command, then save a value under that name: click Variables… beside the command, or Settings → Data → Manage variables….',
    ],
  },
  {
    title: 'Schedules',
    text: [
      'A snippet, a pipeline or a group can run by itself: every so many minutes, daily at a set time, or by a cron expression. Turn it on where you edit it. Schedule, at the bottom of the window, lists them all, soonest first, and what runs when a file changes.',
      'They run while the app is running, even with its window hidden. A daily run missed because the app was closed is made up for later the same day.',
      'Nobody is there to ask, so every {{placeholder}} needs a value: in the schedule itself, or in a variable with that name. A gate in a pipeline counts as not approved.',
    ],
  },
  {
    title: 'HTTP triggers',
    text: [
      'Another program on this computer can start a snippet: a script, a build, the Windows Task Scheduler. Turn this on in Settings → Automation, choose the snippet there and copy the address.',
      { code: 'POST http://127.0.0.1:<port>/run/<snippetId>?token=<token>' },
      'Values for placeholders go into the address, like &target=prod, or into a JSON body with Content-Type: application/json. If a name is in both, the body wins; if it is in neither, the variable with that name is used.',
      { code: '{"values": {"target": "prod"}}' },
      'A group runs at /run-group/<groupId>; the ID is in the group’s Details. Values in the address go to all its snippets, values in the body to one snippet each. The answer lists how each of them ended; its status is 200 if all succeeded and 207 if any failed or was skipped.',
      { code: '{"values": {"<snippetId>": {"target": "prod"}}}' },
    ],
  },
  {
    title: 'File-watch triggers',
    text: [
      'A snippet can run whenever a file or folder changes, to rebuild on save for example. In Settings → Automation click Watch a folder or file… and choose the snippet. A folder is watched with everything in it.',
      'Many changes at once cause one run. A {{placeholder}} takes the value entered under the trigger, or the variable with that name.',
    ],
  },
  {
    title: 'Background processes',
    text: [
      'For commands that don’t end by themselves: a dev server, docker compose up, tail -f. Turn on Run in the background in the editor, and the snippet gets Start, Stop and Restart instead of Run and shows its output as it comes.',
      'Restart if it crashes brings it back up to 5 times. Stop, or quitting the app, ends everything it started.',
    ],
  },
  {
    title: 'Generate variants',
    text: ['Makes several snippets out of one with a {{placeholder}}. Right-click it, choose Generate variants… and enter one value per line. Its other placeholders stay and are still asked for.'],
  },
  {
    title: 'Shared snippets',
    text: [
      'Subscribe to a list of snippets that someone keeps on the web: a JSON file like the one Export makes. Add its address in Settings → Shared snippets. Sync brings in later changes and keeps your pins, run counts and schedules. A book icon marks its snippets in the list.',
      'Unsubscribing deletes them, with any changes you made. Duplicates you made of them stay.',
    ],
  },
  {
    title: 'Running several at once',
    text: [
      'Click Run several at the top of the window, check the snippets, then Set order and run…. They run one after another or all at once, and the results take the whole window. If any of them needs a value, you are asked before the start.',
      'With Split the list by tag on, Run all does the same for one tag. For a set you run often, make a group.',
    ],
  },
  {
    title: 'Problems',
    text: ['Lists the snippets whose last run failed, with the reason, and those that point to something that is gone: a folder, another snippet. Show output opens that run, Edit opens the snippet. The screen changes nothing itself; Scan again repeats the check.'],
  },
  {
    title: 'The list of snippets',
    text: [
      'Click a row to open it: the whole command, everything you can do with it, and its last output. Point at any other row and the same actions appear as icons at its end. The icon at the start of a row says how its last run ended.',
      'The arrow keys move through the list and Enter runs the open row. Outside the search box the keys 1 to 9 run the first nine rows, Ctrl+C copies the command and Ctrl+D duplicates the snippet. Ctrl+N makes a new one, from any screen.',
      'The star, or Ctrl+P, pins a snippet: it goes to the top of the list and into the bar under the search box, where one click runs it.',
      'To put the rows in your own order, sort by Pinned first and drag a row by its left edge. This works while nothing is searched, filtered or grouped.',
    ],
  },
  {
    title: 'Find anything by name',
    text: ['Find at the bottom of the window, or Ctrl+K on any screen, finds a snippet or a screen by name, typos included. Enter runs the snippet or opens the screen. A snippet that asks for a value opens in the editor instead.'],
  },
  {
    title: 'From terminal',
    text: ['From terminal, at the bottom of the window, lists the commands you typed into PowerShell and Git Bash. Check one, or several to make one snippet with a step for each, in the order you typed them. The button that creates it says how many steps it will have; Create and edit… opens it in the editor first.'],
  },
  {
    title: 'Saving output to a variable',
    text: ['A snippet can save a piece of its output as a variable. In the editor, under Check the result, save a value from it, click Save a value from the output, name the variable and write a regular expression: its first group in brackets is saved, or the whole match if it has none. Every run updates the value, scheduled ones too.'],
  },
  {
    title: 'Checking the result',
    text: ['A command can end with exit code 0 and still not have done its job. In the editor, under Check the result, save a value from it, say which exit code you expect or what the output must contain. A run that doesn’t match counts as failed. Groups, pipelines, schedules and triggers look only at the exit code.'],
  },
  {
    title: 'Environment variables',
    text: ['In the editor, under Environment variables, input, notes, Add environment variable sets one for the runs of this snippet only, on top of those Windows already has. A snippet can have up to 20.'],
  },
  {
    title: 'Running snippets before and after',
    text: ['In the editor, under Run another snippet first or next, Run first starts another snippet before this one; if it fails, this one doesn’t run. Run next starts one after this one has succeeded. For more than that, use a pipeline.'],
  },
  {
    title: 'SSH',
    text: ['Choose SSH as the shell, and the command runs on another computer. Fill in Host, Port and User. It uses the SSH client built into Windows and can’t ask for a password, so you need a key: your default one, or the one in Key file. The folder it runs in is one over there.'],
  },
  {
    title: 'Run history',
    text: ['History, or Ctrl+H, keeps the last 100 runs of every kind with the beginning of their output. Click a run to see it, or point at it to run it again or copy its command. Search looks at names, commands and output.'],
  },
  {
    title: 'Details',
    text: ['The i icon on a row shows what runs before and after the snippet, which groups and pipelines it is in, its schedule and how often it ran. Each name leads to its editor. The snippet ID for HTTP triggers is here too.'],
  },
  {
    title: 'Copy as…',
    text: ['The arrow next to Copy offers two more forms: a Markdown code block for a chat or a document, and one line with the steps joined by a semicolon.'],
  },
  {
    title: 'Undoing a delete',
    text: ['Delete doesn’t ask first. The message that appears has an Undo for 12 seconds; it puts the same snippet back in the same place.'],
  },
  {
    title: 'Global hotkey',
    text: ['Shows and hides the window from any program; a click on its icon next to the clock does the same. To change it, open Settings → Behavior, click the field, press the new keys, then Save. If another program already uses them, the old ones keep working.'],
  },
  {
    title: 'Developer mode',
    text: ['Adds a line under each output with the program and arguments Windows was given. It helps when a command behaves differently here than in a terminal. Turn it on in Settings → Behavior.'],
  },
  {
    title: 'Updates',
    text: ['Nothing updates by itself. In Settings → Updates you check, then download, then restart to install. This works only in the installed app.'],
  },
  {
    title: 'Closing the app',
    text: ['Esc or a click outside only hides the window; schedules, triggers and background processes go on. To end it all, click Quit Snippet Runner in Settings → Behavior, or right-click its icon next to the clock.'],
  },
  {
    title: 'Export and import',
    text: ['Export… in Settings → Data saves all your snippets to a JSON file, as a backup or for another computer. Import… adds the snippets from such a file to yours and never replaces any.'],
  },
];
