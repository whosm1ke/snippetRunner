// shell/cmd-line.ts — how a CMD snippet's text reaches cmd.exe unchanged.
// Three problems, one way around them:
// - cmd.exe doesn't understand the \" escaping Node applies to arguments, so
//   every command with quotes broke. The arguments go verbatim instead.
// - `chcp 65001` doesn't affect the cmd.exe that runs it, only programs
//   started after it: `echo`/`dir` still wrote in the old code page. So the
//   command runs in a second cmd.exe, started once the code page is set.
// - Putting the text inside the first cmd's command line would have that one
//   interpret its quotes, `&`, `|` and `%…%` too. The text travels in an
//   environment variable, filled in by delayed expansion (`!NAME!`) — which
//   happens after the line has been parsed, so the first cmd never looks at
//   the contents.
const TEXT_VARIABLE = 'SNIPPET_RUNNER_COMMAND';

/** Arguments, to be passed verbatim, for a cmd.exe that runs `line` and expands `!NAME!` in it. */
export function cmdArgs(line: string): string[] {
  return ['/d', '/v:on', '/s', '/c', `"${line}"`];
}

/** Arguments (to be passed verbatim) and environment that make cmd.exe run `rest` with `!SNIPPET_RUNNER_COMMAND!` standing for `command`. */
export function cmdWithText(command: string, rest: (text: string) => string): { args: string[]; env: Record<string, string> } {
  return { args: cmdArgs(rest(`!${TEXT_VARIABLE}!`)), env: { [TEXT_VARIABLE]: joinCmdLines(command) } };
}

/**
 * `cmd /c` stops at the first line break and silently ignores the rest, so a
 * command written on several lines becomes one: lines run one after another
 * (`&`), a trailing `^` continues the line, and a parenthesised block stays
 * a block. Comment lines go, since a joined `rem` would swallow what follows.
 */
export function joinCmdLines(command: string): string {
  if (!command.includes('\n')) return command;
  const lines = command.replace(/\^\r?\n[ \t]*/g, '').split(/\r?\n/).map((line) => line.trim());
  let joined = '';
  for (const line of lines) {
    if (!line || /^(::|@?rem(\s|$))/i.test(line)) continue;
    if (!joined) joined = line;
    else joined += joined.endsWith('(') || line.startsWith(')') ? ` ${line}` : ` & ${line}`;
  }
  return joined || command.trim();
}
