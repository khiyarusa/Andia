import { useEffect, useMemo, useRef, useState } from 'react';
import * as monaco from 'monaco-editor/editor/editor.api';
import type { Command, ProjectIr } from '../ir/types';
import { DSL_GUIDE, dslCompletions, parseDsl, workflowsToDsl, type DslIssue } from '../logic/dsl';

let completionRegistered = false;

export default function MonacoPanel({
  onClose,
  ir,
  onApplyDsl,
}: {
  onClose: () => void;
  ir?: ProjectIr;
  onApplyDsl?: (commands: Command[], title: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const [value, setValue] = useState(() => (ir ? workflowsToDsl(ir) : ''));
  const [issues, setIssues] = useState<DslIssue[]>([]);
  const initial = useMemo(() => (ir ? workflowsToDsl(ir) : ''), [ir]);

  useEffect(() => {
    if (!host.current) return;
    if (ir && !completionRegistered) {
      completionRegistered = true;
      monaco.languages.register({ id: 'andia-dsl' });
      monaco.languages.setMonarchTokensProvider('andia-dsl', {
        keywords: ['workflow', 'on', 'source', 'navigate', 'back', 'set', 'toggle', 'add', 'calc', 'toast', 'call', 'delay'],
        tokenizer: {
          root: [
            [/#.*$/, 'comment'],
            [/\/\/.*$/, 'comment'],
            [/"[^"]*"/, 'string'],
            [/\b(workflow|on|source|navigate|back|set|toggle|add|calc|toast|call|delay)\b/, 'keyword'],
            [/\b\d+(\.\d+)?\b/, 'number'],
            [/[A-Za-z_][A-Za-z0-9_]*/, 'identifier'],
          ],
        },
      });
      monaco.languages.registerCompletionItemProvider('andia-dsl', {
        triggerCharacters: [' ', '.'],
        provideCompletionItems: (model, position) => {
          const word = model.getWordUntilPosition(position);
          const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          };
          return {
            suggestions: dslCompletions(ir).map((c, i) => ({
              label: c.label,
              detail: c.detail,
              insertText: c.insertText,
              kind: monaco.languages.CompletionItemKind.Keyword,
              sortText: String(i).padStart(4, '0'),
              range,
            })),
          };
        },
      });
    }
    const editor = monaco.editor.create(host.current, {
      value: initial,
      language: ir ? 'andia-dsl' : 'plaintext',
      automaticLayout: true,
      minimap: { enabled: false },
      fontFamily: "'Vazirmatn', monospace",
      fontSize: 13,
      lineNumbers: 'on',
      wordWrap: 'on',
    });
    editorRef.current = editor;
    const sub = editor.onDidChangeModelContent(() => {
      setValue(editor.getValue());
      setIssues([]);
    });
    return () => {
      sub.dispose();
      editor.dispose();
      editorRef.current = null;
    };
  }, [ir, initial]);

  const check = () => {
    if (!ir) return;
    const result = parseDsl(editorRef.current?.getValue() ?? value, ir);
    setIssues(result.issues);
    return result;
  };

  const apply = () => {
    if (!ir || !onApplyDsl) return;
    const result = check();
    if (result && result.ok) {
      onApplyDsl(result.commands, 'اعمال منطق با DSL');
      onClose();
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ویرایشگر کد">
      <div className="modal-card dsl-modal">
        <header>
          <strong>ویرایشگر منطق DSL</strong>
          <div className="key-actions">
            {ir && (
              <>
                <button type="button" className="mini-btn" onClick={check} data-testid="dsl-check">
                  بررسی نوع و ارجاع
                </button>
                <button type="button" className="mini-btn" onClick={apply} data-testid="dsl-apply">
                  اعمال روی پروژه
                </button>
              </>
            )}
            <button type="button" onClick={onClose} aria-label="بستن">
              بستن
            </button>
          </div>
        </header>
        <div ref={host} className="monaco-host" data-testid="dsl-editor" />
        {issues.length > 0 && (
          <ul className="dsl-issues" data-testid="dsl-issues">
            {issues.map((issue, i) => (
              <li key={i}>
                خط {issue.line}
                {issue.workflowId ? ` · ${issue.workflowId}` : ''}: {issue.message}
              </li>
            ))}
          </ul>
        )}
        {ir && (
          <details className="dsl-guide" data-testid="dsl-guide">
            <summary>راهنمای ساختارهای DSL</summary>
            <ul>
              {DSL_GUIDE.map((g) => (
                <li key={g.structure}>
                  <code dir="ltr">{g.example}</code> — {g.description}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}
