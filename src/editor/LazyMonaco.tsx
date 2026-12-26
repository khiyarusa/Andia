import { Suspense, lazy } from 'react';
import type { Command, ProjectIr } from '../ir/types';

const MonacoPanel = lazy(() => import('./MonacoPanel'));

export function LazyMonaco({
  onClose,
  ir,
  onApplyDsl,
}: {
  onClose: () => void;
  ir?: ProjectIr;
  onApplyDsl?: (commands: Command[], title: string) => void;
}) {
  return (
    <Suspense fallback={<div className="editor-loading">در حال باز کردن ویرایشگر…</div>}>
      <MonacoPanel onClose={onClose} ir={ir} onApplyDsl={onApplyDsl} />
    </Suspense>
  );
}
