export interface UiTreeNode {
  id: string;
  tag: string;
  role: string | null;
  text: string;
  childCount: number;
  width: number;
  height: number;
}

export interface UiTreeReport {
  pageId: string | null;
  count: number;
  textCount: number;
  nodes: UiTreeNode[];
}

/** خواندن درخت UI پیش‌نمایش برای چشم ایجنت؛ فقط خواندن است و تغییری ایجاد نمی‌کند. */
export function readUiTree(root: Element | null): UiTreeReport {
  if (!root) return { pageId: null, count: 0, textCount: 0, nodes: [] };
  const pageId = root.getAttribute('data-page');
  const nodes: UiTreeNode[] = [];
  const elements = Array.from(root.querySelectorAll<HTMLElement>('[data-pnode]'));
  for (const el of elements) {
    const rect = el.getBoundingClientRect();
    const directText = Array.from(el.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => (n.textContent ?? '').trim())
      .join(' ')
      .trim();
    const text = (directText || (el.textContent ?? '').trim()).slice(0, 60);
    nodes.push({
      id: el.dataset.pnode ?? '',
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role'),
      text,
      childCount: el.querySelectorAll(':scope > [data-pnode]').length,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    });
  }
  return {
    pageId,
    count: nodes.length,
    textCount: nodes.filter((n) => n.text.length > 0).length,
    nodes,
  };
}

/** گرفتن عکس واقعی از قاب پیش‌نمایش برای چشم ایجنت (تنبل‌بارگذاری‌شونده). */
export async function capturePreviewPng(element: HTMLElement | null): Promise<string | null> {
  if (!element) return null;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return null;
  try {
    const mod = await import('modern-screenshot');
    return await mod.domToPng(element, { scale: 1, backgroundColor: null });
  } catch {
    return null;
  }
}

export async function inspectPreview(root: Element | null): Promise<{
  tree: UiTreeReport;
  screenshotDataUrl: string | null;
}> {
  const tree = readUiTree(root);
  const screenshotDataUrl = await capturePreviewPng(root as HTMLElement | null);
  return { tree, screenshotDataUrl };
}
