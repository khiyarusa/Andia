// ناوبری عمیق (مرحله‌ی ۱۱): مسیر، تب، کشو، پشته‌ی برگشت، دیپ‌لینک و صفحه‌ی پیدا‌نشده.
import type { Navigation, ProjectIr } from './types';

export interface RouteResolution {
  pageId: string;
  matchedDeeplinkId: string | null;
  notFound: boolean;
  route: string;
}

export function normalizePath(raw: string): string {
  let path = (raw ?? '').trim();
  if (!path) return '/';
  // پشتیبانی از andia://app/products و #/products
  const scheme = path.match(/^andia:\/\/[^/]*(\/.*)?$/i);
  if (scheme) path = scheme[1] ?? '/';
  const hash = path.startsWith('#') ? path.slice(1) : path;
  path = hash.split('?')[0].split('#')[0] || '/';
  if (!path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/+/g, '/');
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return path;
}

export function resolveRoute(ir: ProjectIr, rawPath: string): RouteResolution {
  const path = normalizePath(rawPath);
  const link = ir.navigation.deeplinks.find((l) => normalizePath(l.path) === path);
  if (link) {
    const pageExists = ir.pages.some((p) => p.id === link.pageId);
    if (pageExists) {
      return { pageId: link.pageId, matchedDeeplinkId: link.id, notFound: false, route: path };
    }
  }
  const byRoute = ir.pages.find((p) => normalizePath(p.route) === path);
  if (byRoute) {
    return { pageId: byRoute.id, matchedDeeplinkId: null, notFound: false, route: path };
  }
  const fallback = ir.navigation.notFoundPageId ?? ir.app.startPageId;
  return { pageId: fallback, matchedDeeplinkId: null, notFound: true, route: path };
}

export function routeForPage(ir: ProjectIr, pageId: string): string {
  const page = ir.pages.find((p) => p.id === pageId);
  if (!page) return '/';
  const link = ir.navigation.deeplinks.find((l) => l.pageId === pageId);
  return normalizePath(link?.path ?? page.route);
}

export function deepLinkUri(packageId: string, path: string): string {
  return `andia://${packageId}${normalizePath(path)}`;
}

export function pushHistory(history: string[], current: string, limit = 32): string[] {
  const next = [...history, current];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

export function popHistory(history: string[], startPageId: string): { history: string[]; pageId: string } {
  const next = [...history];
  const back = next.pop();
  return { history: next, pageId: back ?? startPageId };
}

export function navigationSummary(nav: Navigation): string {
  const parts = [`${nav.tabs.length} تب`, `${nav.drawer.length} کشو`, `${nav.deeplinks.length} دیپ‌لینک`];
  if (nav.notFoundPageId) parts.push('صفحه‌ی پیدا‌نشده');
  if (nav.transition) parts.push(nav.transition === 'slide' ? 'گذار کشویی' : nav.transition === 'fade' ? 'گذار نرم' : 'گذار بدون انیمیشن');
  return parts.join(' · ');
}
