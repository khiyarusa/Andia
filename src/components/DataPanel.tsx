import { useState } from 'react';
import type { ProjectIr } from '../ir/types';
import { queryRows, validateTableSchema } from '../data/query';

export function DataPanel({ ir }: { ir: ProjectIr }) {
  const [activeId, setActiveId] = useState(ir.data.tables[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const table = ir.data.tables.find((t) => t.id === activeId) ?? ir.data.tables[0];
  if (!table) return <p className="project-empty">هنوز جدولی نداری.</p>;
  const result = queryRows(table, { search, page, pageSize: 4 });
  const issues = validateTableSchema(table);
  return (
    <div className="data-panel" data-testid="data-panel">
      <section className="library-group">
        <h4>جدول‌ها ({ir.data.tables.length})</h4>
        <div className="data-tables">
          {ir.data.tables.map((t) => (
            <button
              key={t.id}
              type="button"
              className={t.id === table.id ? 'data-table-btn active' : 'data-table-btn'}
              onClick={() => {
                setActiveId(t.id);
                setPage(0);
              }}
            >
              <strong>{t.displayName}</strong>
              <small>{t.rows.length} ردیف · نسخه {t.migration.version}</small>
            </button>
          ))}
        </div>
      </section>
      <section className="library-group">
        <h4>{table.displayName}</h4>
        {issues.length > 0 && <p className="theme-asset-note">{issues[0]}</p>}
        <input
          className="project-input data-search"
          placeholder="جست‌وجو در ستون‌ها…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          aria-label="جست‌وجوی داده"
        />
        <div className="data-table-wrap">
          <table className="data-grid">
            <thead>
              <tr>
                {table.columns.map((c) => (
                  <th key={c.id}>{c.displayName}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={String(row.id)}>
                  {table.columns.map((c) => (
                    <td key={c.id}>{String(row[c.name] ?? '—')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="data-pager">
          <button type="button" className="mini-btn" disabled={page <= 0} onClick={() => setPage((p) => p - 1)}>
            قبلی
          </button>
          <span>
            {page + 1} / {result.pages} · {result.total} ردیف
          </span>
          <button type="button" className="mini-btn" disabled={page >= result.pages - 1} onClick={() => setPage((p) => p + 1)}>
            بعدی
          </button>
        </div>
      </section>
      <section className="library-group">
        <h4>ستون‌ها</h4>
        <ul className="data-columns">
          {table.columns.map((c) => (
            <li key={c.id}>
              <strong>{c.displayName}</strong>
              <small>{c.name} · {c.dataType}</small>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
