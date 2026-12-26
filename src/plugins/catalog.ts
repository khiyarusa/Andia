// افزونه‌های سیستم آماده (مرحله ۳۲): قالب افزونه، نصب/حذف/به‌روزرسانی امن،
// اعلام مجوز و تنظیمات قبل از نصب و جای خالی روشن بعد از حذف.
import type { Command, Json, PluginInstance, ProjectIr } from '../ir/types';

export interface PluginSettingDef {
  key: string;
  label: string;
  kind: 'string' | 'bool' | 'number';
  required: boolean;
  default: Json;
  hint: string;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  category: string;
  summary: string;
  permissions: string[];
  capabilities: string[];
  settings: PluginSettingDef[];
  codeTemplate: string;
  fallback: string;
}

export const PLUGIN_CATALOG: PluginManifest[] = [
  {
    id: 'payment-gateway',
    name: 'درگاه پرداخت',
    version: '1.2.0',
    category: 'پرداخت',
    summary: 'صفحه‌ی پرداخت داخل اپ با مبلغ تومان، تلاش دوباره و رسید؛ کلید درگاه در گاوصندوق می‌ماند.',
    permissions: [],
    capabilities: ['payment.gateway'],
    settings: [
      { key: 'gatewayUrl', label: 'آدرس درگاه', kind: 'string', required: true, default: 'https://pay.example.ir/api', hint: 'فقط https؛ کلید جدا در گاوصندوق است.' },
      { key: 'merchantName', label: 'نام فروشنده', kind: 'string', required: true, default: 'فروشگاه نمونه', hint: 'روی رسید و صفحه‌ی پرداخت نشان داده می‌شود.' },
      { key: 'sandbox', label: 'حالت آزمایشی', kind: 'bool', required: false, default: true, hint: 'برای تست بدون پرداخت واقعی.' },
    ],
    codeTemplate:
      '@Composable\nfun GatewayReceipt(amount: Int) {\n    Card { Text("پرداخت $amount تومان") }\n}',
    fallback: 'پرداخت در محل و رسید متنی ساده کار می‌کند.',
  },
  {
    id: 'map-advanced',
    name: 'نقشه‌ی پیشرفته',
    version: '1.1.0',
    category: 'نقشه',
    summary: 'نقشه‌ی آفلاین با نشانگر، فاصله و کش کاشی؛ بدون اینترنت هم مسیر را نشان می‌دهد.',
    permissions: ['android.permission.ACCESS_FINE_LOCATION'],
    capabilities: ['map.tiles'],
    settings: [
      { key: 'provider', label: 'ارائه‌دهنده‌ی نقشه', kind: 'string', required: true, default: 'offline-osm', hint: 'نام ارائه‌دهنده‌ی آفلاین یا بسته‌ی نقشه.' },
      { key: 'cacheSizeMb', label: 'سقف کش (مگابایت)', kind: 'number', required: false, default: 40, hint: 'بین ۱۰ تا ۲۰۰ مگابایت؛ روی گوشی ضعیف کم بگذار.' },
    ],
    codeTemplate:
      '@Composable\nfun MapBadge(city: String) {\n    Card { Text("نقشه‌ی $city") }\n}',
    fallback: 'نقشه‌ی آفلاین پایه و انتخاب دستی شهر کار می‌کند.',
  },
  {
    id: 'chart-advanced',
    name: 'نمودار تعاملی پیشرفته',
    version: '2.0.0',
    category: 'نمودار',
    summary: 'نمودار تعاملی با لمس، انیمیشن داده و جدول مقادیر؛ در گوشی ضعیف خودکار سبک می‌شود.',
    permissions: [],
    capabilities: ['chart.interactive'],
    settings: [
      { key: 'palette', label: 'پالت رنگ', kind: 'string', required: false, default: 'andia', hint: 'andia، warm یا cool.' },
      { key: 'animate', label: 'انیمیشن داده', kind: 'bool', required: false, default: true, hint: 'با کاهش حرکت سیستم خودکار خاموش می‌شود.' },
      { key: 'maxPoints', label: 'حداکثر نقطه', kind: 'number', required: false, default: 200, hint: 'بین ۱۰ تا ۲۰۰۰.' },
    ],
    codeTemplate:
      '@Composable\nfun ChartBadge(points: Int) {\n    Card { Text("نمودار $points نقطه") }\n}',
    fallback: 'نمودار ساده‌ی میله‌ای بدون لمس کار می‌کند.',
  },
];

export function pluginManifest(id: string): PluginManifest | undefined {
  return PLUGIN_CATALOG.find((p) => p.id === id);
}

export function defaultPluginSettings(manifest: PluginManifest): Record<string, Json> {
  return Object.fromEntries(manifest.settings.map((s) => [s.key, s.default]));
}

export function buildPluginInstance(manifest: PluginManifest, overrides: Record<string, Json> = {}): PluginInstance {
  return {
    id: manifest.id,
    version: manifest.version,
    enabled: true,
    permissions: [...manifest.permissions],
    settings: { ...defaultPluginSettings(manifest), ...overrides },
  };
}

export function validatePluginSettings(manifest: PluginManifest, settings: Record<string, Json>): string[] {
  const errors: string[] = [];
  for (const def of manifest.settings) {
    const value = settings[def.key];
    if (def.required && (value === undefined || value === null || value === '')) {
      errors.push(`تنظیم «${def.label}» اجباری است.`);
      continue;
    }
    if (value === undefined) continue;
    if (def.kind === 'string' && typeof value !== 'string') errors.push(`تنظیم «${def.label}» باید متن باشد.`);
    if (def.kind === 'bool' && typeof value !== 'boolean') errors.push(`تنظیم «${def.label}» باید روشن/خاموش باشد.`);
    if (def.kind === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) errors.push(`تنظیم «${def.label}» باید عدد باشد.`);
    if (def.key === 'gatewayUrl' && typeof value === 'string' && !/^https:\/\//.test(value)) {
      errors.push('آدرس درگاه باید با https شروع شود.');
    }
    if (def.key === 'cacheSizeMb' && typeof value === 'number' && (value < 10 || value > 200)) {
      errors.push('سقف کش نقشه باید بین ۱۰ تا ۲۰۰ مگابایت باشد.');
    }
    if (def.key === 'maxPoints' && typeof value === 'number' && (value < 10 || value > 2000)) {
      errors.push('حداکثر نقطه‌ی نمودار باید بین ۱۰ تا ۲۰۰۰ باشد.');
    }
  }
  for (const key of Object.keys(settings)) {
    if (!manifest.settings.some((s) => s.key === key)) errors.push(`تنظیم «${key}» در اعلام افزونه نیست.`);
  }
  return errors;
}

export function validatePluginInstance(plugin: PluginInstance): string[] {
  const manifest = pluginManifest(plugin.id);
  if (!manifest) return [`افزونه‌ی «${plugin.id}» در کاتالوگ اعلام‌شده نیست.`];
  const errors: string[] = [];
  if (!/^\d+\.\d+\.\d+$/.test(plugin.version)) errors.push('نسخه‌ی افزونه باید سه‌بخشی باشد.');
  const expected = [...manifest.permissions].sort().join(',');
  const actual = [...plugin.permissions].sort().join(',');
  if (expected !== actual) {
    errors.push('دسترسی‌های افزونه باید دقیقاً همان دسترسی‌های اعلام‌شده در کاتالوگ باشد؛ دسترسی اعلام‌نشده مجاز نیست.');
  }
  errors.push(...validatePluginSettings(manifest, plugin.settings));
  return errors;
}

export function pluginCommands(manifest: PluginManifest, overrides: Record<string, Json> = {}): Command[] {
  return [{ type: 'pluginInstall', plugin: buildPluginInstance(manifest, overrides) }];
}

export function pluginUpdateCommands(id: string, overrides: Record<string, Json> = {}): Command[] | null {
  const manifest = pluginManifest(id);
  if (!manifest) return null;
  return [{ type: 'pluginUpdate', plugin: buildPluginInstance(manifest, overrides) }];
}

export function pluginSettingCommand(id: string, key: string, value: Json): Command[] {
  return [{ type: 'pluginSettingSet', id, key, value }];
}

export function pluginRemovalCommands(id: string): Command[] {
  return [{ type: 'pluginRemove', id }];
}

export interface PluginVacancy {
  pluginId: string;
  pluginName: string;
  pageId: string;
  nodeId: string;
  nodeType: string;
  message: string;
}

const PLUGIN_NODE_TYPES: Record<string, string[]> = {
  'payment-gateway': ['PaymentPanel'],
  'map-advanced': ['LocationMap'],
  'chart-advanced': ['Chart'],
};

/** جای خالی افزونه‌ی حذف‌شده: پروژه سالم است ولی وابستگی‌ها با حالت جایگزین روشن گزارش می‌شوند. */
export function pluginVacancies(ir: ProjectIr): PluginVacancy[] {
  const installed = new Set((ir.plugins ?? []).filter((p) => p.enabled).map((p) => p.id));
  const out: PluginVacancy[] = [];
  for (const manifest of PLUGIN_CATALOG) {
    if (installed.has(manifest.id)) continue;
    const types = PLUGIN_NODE_TYPES[manifest.id] ?? [];
    for (const page of ir.pages) {
      const walk = (n: ProjectIr['pages'][number]['root']) => {
        if (types.includes(n.type)) {
          out.push({
            pluginId: manifest.id,
            pluginName: manifest.name,
            pageId: page.id,
            nodeId: n.id,
            nodeType: n.type,
            message: `صفحه‌ی «${page.title}» به «${manifest.name}» نیاز دارد؛ الان ${manifest.fallback}`,
          });
        }
        n.children.forEach(walk);
      };
      walk(page.root);
    }
  }
  return out;
}

export function installedPlugins(ir: ProjectIr): PluginInstance[] {
  return ir.plugins ?? [];
}

export function pluginCapabilities(ir: ProjectIr): string[] {
  const out = new Set<string>();
  for (const p of ir.plugins ?? []) {
    if (!p.enabled) continue;
    for (const c of pluginManifest(p.id)?.capabilities ?? []) out.add(c);
  }
  return Array.from(out);
}
