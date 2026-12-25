import { Suspense, lazy } from 'react';

const MonacoPanel = lazy(() => import('./MonacoPanel'));

export function LazyMonaco({ onClose }: { onClose: () => void }) {
  return (
    <Suspense fallback={<div className="editor-loading">در حال باز کردن ویرایشگر…</div>}>
      <MonacoPanel onClose={onClose} />
    </Suspense>
  );
}
