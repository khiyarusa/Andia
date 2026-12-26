import { useMemo, useState } from 'react';
import type { ProjectIr } from '../ir/types';
import { TEMPLATE_GALLERY, searchTemplates, type TemplateEntry } from '../templates/catalog';
import { summaryOf } from '../templates/helpers';
import { Icon } from './Icon';

export function TemplateGallery({ onApply }: { onApply: (entry: TemplateEntry, ir: ProjectIr) => void }) {
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const list = useMemo(() => searchTemplates(query), [query]);
  const apply = (entry: TemplateEntry) => {
    try {
      const ir = entry.build();
      setError(null);
      onApply(entry, ir);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ساخت قالب ناموفق بود.');
    }
  };
  return (
    <section className="template-gallery" data-testid="template-gallery">
      <div className="tpl-head">
        <strong>قالب‌های کامل ({TEMPLATE_GALLERY.length})</strong>
        <input
          className="insp-input"
          placeholder="جست‌وجوی قالب…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-testid="template-search"
        />
      </div>
      {error && <p className="custom-errors">{error}</p>}
      <div className="tpl-grid">
        {list.map((entry) => {
          const ir = entry.build();
          const s = summaryOf(ir);
          return (
            <article key={entry.id} className="tpl-card" data-testid={`template-card-${entry.id}`}>
              <span className="template-badge">مرحله‌ی {entry.stage}</span>
              <h3>{entry.name}</h3>
              <p>{entry.summary}</p>
              <small>
                {s.pages} صفحه · {s.workflows} ورک‌فلو · بدون بخش قفل‌شده
              </small>
              <button
                type="button"
                className="export-btn"
                onClick={() => apply(entry)}
                data-testid={`template-apply-${entry.id}`}
              >
                <Icon name="check" size={15} />
                اعمال روی پروژه
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
