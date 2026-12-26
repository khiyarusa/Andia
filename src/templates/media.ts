// قالب رسانه و گالری (مرحله ۳۸)
import type { ProjectIr, Workflow } from '../ir/types';
import { bottomNav, buildTemplate, button, column, node, page, state, text, titleBar } from './helpers';

export interface MediaItem { id: string; title: string; kind: 'video' | 'audio' | 'image'; category: string; url: string; favorite: boolean; broken?: boolean }
export const MEDIA_CATALOG: MediaItem[] = [
  { id: 'm1', title: 'صدای باران', kind: 'audio', category: 'طبیعت', url: 'audio/rain', favorite: false },
  { id: 'm2', title: 'غروب کویر', kind: 'video', category: 'طبیعت', url: 'video/desert', favorite: true },
  { id: 'm3', title: 'کاشی آبی', kind: 'image', category: 'هنر', url: 'image/tile', favorite: false },
  { id: 'm4', title: 'فایل خراب نمونه', kind: 'video', category: 'آزمایش', url: 'bad://broken', favorite: false, broken: true },
];
export interface MediaCache { order: string[]; bytes: number; maxBytes: number; entries: Record<string, number> }
export function createCache(maxBytes = 20 * 1024 * 1024): MediaCache { return { order: [], bytes: 0, maxBytes, entries: {} }; }
export function cachePut(cache: MediaCache, key: string, size: number): MediaCache {
  const safeSize = Math.max(0, Math.min(cache.maxBytes, Math.round(size)));
  if (cache.entries[key] !== undefined) return cacheTouch(cache, key);
  const order = [...cache.order, key];
  const entries = { ...cache.entries, [key]: safeSize };
  let bytes = cache.bytes + safeSize;
  while (bytes > cache.maxBytes && order.length > 0) {
    const evict = order.shift()!;
    if (evict === key) { delete entries[evict]; bytes -= safeSize; break; }
    bytes -= entries[evict] ?? 0;
    delete entries[evict];
  }
  return { ...cache, order, entries, bytes: Math.max(0, bytes) };
}
export function cacheTouch(cache: MediaCache, key: string): MediaCache {
  if (cache.entries[key] === undefined) return cache;
  return { ...cache, order: [...cache.order.filter((k) => k !== key), key] };
}
export function safeOpenItem(item: MediaItem): { ok: boolean; message: string } {
  if (item.broken || !item.url || item.url.includes('broken')) return { ok: false, message: 'این رسانه خراب است؛ برنامه بسته نمی‌شود و رسانه‌ی بعدی را ببین.' };
  return { ok: true, message: `پخش «${item.title}»` };
}
export function filterMedia(items: MediaItem[], query: string, category: string | null, favoritesOnly: boolean): MediaItem[] {
  const q = query.trim();
  return items.filter((i) => (!category || i.category === category) && (!favoritesOnly || i.favorite) && (!q || i.title.includes(q) || i.category.includes(q)));
}
export function toggleFavorite(items: MediaItem[], id: string): MediaItem[] {
  return items.map((i) => (i.id === id ? { ...i, favorite: !i.favorite } : i));
}

export function buildMediaTemplate(): ProjectIr {
  const strings: Record<string, string> = {
    'med.title': 'رسانه‌های من', 'med.gallery': 'گالری', 'med.player': 'پخش‌کننده', 'med.search': 'جست‌وجو',
    'med.all': 'همه', 'med.fav': 'علاقه‌مندی‌ها', 'med.play': 'پخش', 'med.share': 'اشتراک', 'med.offline': 'کش رسانه روی دستگاه می‌ماند.',
    'med.item1': 'صدای باران', 'med.item2': 'غروب کویر', 'med.item3': 'کاشی آبی', 'med.broken': 'رسانه‌ی خراب باز نمی‌شود.',
    'med.favAdd': 'افزودن به علاقه‌مندی‌ها', 'med.brokenTest': 'پخش آزمایشی رسانه',
  };
  const tabs = [
    { id: 'tab_med_gallery', labelKey: 'med.gallery', pageId: 'page_gallery', icon: 'home' },
    { id: 'tab_med_player', labelKey: 'med.player', pageId: 'page_player', icon: 'shop' },
  ];
  const pages = [
    page('page_gallery', 'گالری', 'med.gallery', column('root_gallery', [
      titleBar('tb_med', 'med.title'),
      node('med_search_field', 'TextField', { labelKey: 'med.search', stateKey: 'medQuery', keyboard: 'text' }),
      text('med_offline', 'med.offline', { fontSize: 'sm', color: 'inkSoft' }),
      node('med_grid', 'Grid', { columns: 2, dataSource: 't_media' }, [
        node('med_card_tpl', 'Card', { titleKey: 'med.item3' }, [
          button('med_play_btn', 'med.play', { action: 'navigate', pageId: 'page_player' }),
        ]),
      ]),
      node('med_fav_banner', 'Banner', { textKey: 'med.fav', tone: 'warning' }),
      bottomNav('nav_med_gallery', tabs),
    ])),
    page('page_player', 'پخش‌کننده', 'med.player', column('root_player', [
      titleBar('tb_player', 'med.player'),
      node('med_video', 'Video', { titleKey: 'med.item2' }),
      node('med_audio', 'Audio', { titleKey: 'med.item1' }),
      button('med_fav_btn', 'med.favAdd', { action: 'run', workflowId: 'wf_med_fav' }),
      node('med_share', 'ShareButton', { labelKey: 'med.share' }),
      text('med_broken_text', 'med.broken', { visibleWhen: { state: 'medBroken', equals: true } }),
      bottomNav('nav_med_player', tabs),
    ])),
  ];
  const workflows: Workflow[] = [
    { id: 'wf_med_fav', title: 'علاقه‌مندی', trigger: 'tap', sourceId: 'med_fav_btn', steps: [
      { op: 'state.set', params: { name: 'medBroken', value: false } },
      { op: 'toast', params: { messageKey: 'med.fav' } },
    ] },
  ];
  return buildTemplate({
    id: 'media', nameFa: 'رسانه و گالری', nameEn: 'Andia Media', packageSuffix: 'media',
    startPageId: 'page_gallery', pages, tables: [{
      id: 't_media', name: 'media', displayName: 'رسانه‌ها',
      columns: [
        { id: 'c_m_id', name: 'id', dataType: 'text', displayName: 'شناسه', relationTableId: null },
        { id: 'c_m_title', name: 'title', dataType: 'text', displayName: 'عنوان', relationTableId: null },
        { id: 'c_m_kind', name: 'kind', dataType: 'text', displayName: 'نوع', relationTableId: null },
        { id: 'c_m_cat', name: 'category', dataType: 'text', displayName: 'دسته', relationTableId: null },
      ],
      rows: MEDIA_CATALOG.map((m) => ({ id: m.id, title: m.title, kind: m.kind, category: m.category })),
      migration: { version: 1, steps: [] },
    }], workflows,
    appState: [state('st_med_query', 'medQuery', 'string', ''), state('st_med_broken', 'medBroken', 'bool', false)],
    strings, tabs,
    capabilities: [
      { id: 'cap_gallery', kind: 'gallery', enabled: true, permissions: ['android.permission.READ_MEDIA_IMAGES'], reason: 'برای مرور گالری رسانه' },
      { id: 'cap_share', kind: 'share', enabled: true, permissions: [], reason: 'برای هم‌رسانی رسانه' },
    ],
  });
}
