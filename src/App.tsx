import { useState } from 'react';
import { LazyMonaco } from './editor/LazyMonaco';
import './styles/splash.css';

const CREATOR = 'امین · تلگرام @mozrd · روبیکا @angosht0';

export default function App() {
  const [editorOpen, setEditorOpen] = useState(false);

  return (
    <main dir="rtl" className="splash" data-testid="app-shell">
      <div className="splash-card">
        <span className="brand-mark" aria-hidden="true">
          <i />
          <b />
        </span>
        <h1 lang="fa">Andia</h1>
        <p>پوسته‌ی دسکتاپ آماده است. از مرحله‌ی بعد، بوم زنده اینجا ساخته می‌شود.</p>
        <button type="button" className="ghost-btn" onClick={() => setEditorOpen(true)}>
          ویرایشگر کد
        </button>
        <footer>{CREATOR}</footer>
      </div>
      {editorOpen && <LazyMonaco onClose={() => setEditorOpen(false)} />}
    </main>
  );
}
