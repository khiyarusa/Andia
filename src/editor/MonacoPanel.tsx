import { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor/editor/editor.api';

export default function MonacoPanel({ onClose }: { onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!host.current) return;
    const editor = monaco.editor.create(host.current, {
      value: '// فضای کد مستقیم Andia — به‌زودی\n',
      language: 'plaintext',
      automaticLayout: true,
      minimap: { enabled: false },
      fontFamily: "'Vazirmatn', monospace",
      fontSize: 13,
    });
    return () => editor.dispose();
  }, []);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ویرایشگر کد">
      <div className="modal-card">
        <header>
          <strong>ویرایشگر کد</strong>
          <button type="button" onClick={onClose} aria-label="بستن">
            بستن
          </button>
        </header>
        <div ref={host} className="monaco-host" />
      </div>
    </div>
  );
}
