import { fa } from '../i18n/fa';
import { Icon } from './Icon';

export function AgentPanel() {
  return (
    <aside className="side-panel" aria-label={fa.agent.name}>
      <header className="panel-head">
        <span className="agent-avatar" aria-hidden="true">
          <Icon name="sparkles" size={17} />
        </span>
        <div className="panel-title">
          <strong>{fa.agent.name}</strong>
          <span>{fa.agent.role}</span>
        </div>
        <span className="status-pill">
          <i aria-hidden="true" />
          {fa.agent.ready}
        </span>
      </header>

      <div className="panel-body">
        <div className="agent-message">
          <span className="agent-bubble-mark" aria-hidden="true">
            <Icon name="sparkles" size={14} />
          </span>
          <div>
            <strong>{fa.agent.hello}</strong>
            <p>{fa.agent.intro}</p>
          </div>
        </div>

        <div className="suggestions" aria-label="پیشنهادها">
          {fa.agent.suggestions.map((s) => (
            <button key={s} type="button" className="suggestion" disabled>
              {s}
            </button>
          ))}
        </div>

        <p className="agent-soon">{fa.agent.soon}</p>
      </div>

      <form className="agent-composer" onSubmit={(e) => e.preventDefault()}>
        <input type="text" placeholder={fa.agent.input} aria-label={fa.agent.input} disabled />
        <button type="submit" className="send-btn" aria-label={fa.agent.send} disabled>
          <Icon name="send" size={17} />
        </button>
      </form>
    </aside>
  );
}
