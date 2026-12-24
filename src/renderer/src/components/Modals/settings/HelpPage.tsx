// HelpPage.tsx — Settings → Help (texts: helpTopics.ts).
import { ChevronRight } from 'lucide-react';
import { HELP_TOPICS } from './helpTopics';

export function HelpPage() {
  return (
    <div>
      {HELP_TOPICS.map(({ title, text }) => (
        <details className="help-topic" key={title}>
          <summary><ChevronRight />{title}</summary>
          {text.map((part, i) => (typeof part === 'string' ? <p key={i}>{part}</p> : <pre className="mono" key={i}>{part.code}</pre>))}
        </details>
      ))}
    </div>
  );
}
