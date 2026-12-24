// HelpPage.tsx — Settings → Help (texts: helpTopics.ts).
import { HELP_TOPICS } from './helpTopics';

export function HelpPage() {
  return (
    <div className="settings-section">
      <div className="settings-section-title">How each feature works</div>
      <div className="help-topics">
        {HELP_TOPICS.map((t) => (
          <details className="help-topic" key={t.id}>
            <summary>{t.title}</summary>
            <p className="help-topic-summary">{t.summary}</p>
            <ol className="help-topic-steps">
              {t.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </details>
        ))}
      </div>
    </div>
  );
}
