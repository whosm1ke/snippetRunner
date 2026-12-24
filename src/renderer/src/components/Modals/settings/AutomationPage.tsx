// AutomationPage.tsx — Settings → Automation: what starts snippets when
// nobody is at the window — other programs over HTTP, and changes to files.
import { FileTriggers } from './FileTriggers';
import { HttpTrigger } from './HttpTrigger';

export function AutomationPage() {
  return (
    <>
      <HttpTrigger />
      <hr />
      <FileTriggers />
    </>
  );
}
