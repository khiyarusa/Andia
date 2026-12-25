export type BehaviorEvent = 'tap' | 'rowTap';

export type BehaviorActionSpec =
  | { type: 'navigate'; pageId: string }
  | { type: 'addToCart'; productId?: string | null }
  | { type: 'openProduct'; pageId: string };

export function encodeBehavior(action: BehaviorActionSpec | null): string {
  if (!action) return 'none';
  if (action.type === 'navigate') return `navigate:${action.pageId}`;
  if (action.type === 'openProduct') return `openProduct:${action.pageId}`;
  return 'addToCart';
}

export function decodeBehavior(value: string): BehaviorActionSpec | null {
  if (value === 'none') return null;
  if (value === 'addToCart') return { type: 'addToCart' };
  const [kind, pageId] = value.split(':');
  if (kind === 'navigate' && pageId) return { type: 'navigate', pageId };
  if (kind === 'openProduct' && pageId) return { type: 'openProduct', pageId };
  return null;
}
