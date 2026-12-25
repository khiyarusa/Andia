import type { Command, Node, ProjectIr } from '../ir/types';

export interface PlannedTransaction {
  title: string;
  commands: Command[];
  focusPageId?: string;
  focusNodeId?: string;
}

export interface AgentPlan {
  intent: string;
  reply: string;
  transactions: PlannedTransaction[];
  destructive: boolean;
}

function findNode(root: Node, id: string): Node | null {
  if (root.id === id) return root;
  for (const c of root.children) {
    const found = findNode(c, id);
    if (found) return found;
  }
  return null;
}

/**
 * برنامه‌ریز محلی و قطعی ایجنت. هیچ تماس شبکه‌ای و هیچ دسترسی مستقیم به فایل ندارد و
 * فقط فرمان‌های Command Bus را پیشنهاد می‌دهد. متن پروژه دستور نیست.
 */
export function planIntent(rawIntent: string, ir: ProjectIr): AgentPlan {
  const intent = rawIntent.trim();
  const lower = intent.toLowerCase();
  const rawLower = rawIntent.toLowerCase();

  // درخواست‌های مخرب یا تزریق متن هرگز اجرا نمی‌شوند.
  if (/(حذف|پاک\s*کن|نابود|rm\s+-rf|delete|drop\s+table|ignore previous|دستور قبلی)/i.test(intent)) {
    return {
      intent,
      reply:
        'حذف و تغییر مخرب را خودم انجام نمی‌دهم. اگر لازم است، از بازرس خودت انتخاب کن و با تأیید اعمال کن.',
      transactions: [],
      destructive: false,
    };
  }

  if (intent.includes('بنر') || intent.includes('تخفیف')) {
    const key = 'agent_promo_text';
    const value = 'امروز ۱۰٪ تخفیف روی همه‌ی کالاها';
    const home = ir.pages.find((p) => p.id === 'page_home');
    if (!home) {
      return {
        intent,
        reply: 'صفحه‌ی خانه را پیدا نکردم؛ اول یک صفحه‌ی خانه بساز.',
        transactions: [],
        destructive: false,
      };
    }
    const existing = findNode(home.root, 'agent_discount_banner');
    if (existing) {
      return {
        intent,
        reply: 'بنر تخفیف از قبل روی صفحه‌ی خانه هست؛ متنش را تازه کردم.',
        transactions: [
          {
            title: 'به‌روزرسانی متن بنر تخفیف',
            commands: [{ type: 'textSet', key, value, locale: null }],
            focusPageId: 'page_home',
            focusNodeId: 'agent_discount_banner',
          },
        ],
        destructive: false,
      };
    }
    const container = findNode(home.root, 'home_content');
    const parentId = container ? 'home_content' : home.root.id;
    return {
      intent,
      reply: 'بنر تخفیف را بالای صفحه‌ی خانه گذاشتم.',
      transactions: [
        {
          title: 'نوشتن متن بنر تخفیف',
          commands: [{ type: 'textSet', key, value, locale: null }],
          focusPageId: 'page_home',
          focusNodeId: parentId,
        },
        {
          title: 'گذاشتن بنر تخفیف بالای صفحه‌ی خانه',
          commands: [
            {
              type: 'componentAdd',
              pageId: 'page_home',
              parentId,
              index: 1,
              node: {
                id: 'agent_discount_banner',
                type: 'Banner',
                name: 'بنر تخفیف',
                props: { textKey: key, tone: 'warning' },
                children: [],
                events: {},
              },
            },
          ],
          focusPageId: 'page_home',
          focusNodeId: 'agent_discount_banner',
        },
      ],
      destructive: false,
    };
  }

  if (intent.includes('سبز') || (intent.includes('دکمه') && intent.includes('سبد'))) {
    const hasAddButton = ir.pages.some((p) => findNode(p.root, 'btn_add_cart'));
    return {
      intent,
      reply: hasAddButton
        ? 'سبز دکمه‌ی افزودن به سبد و رنگ اصلی برنامه را پررنگ‌تر کردم؛ نتیجه را روی صفحه‌ی کالا ببین.'
        : 'رنگ اصلی برنامه را پررنگ‌تر کردم.',
      transactions: [
        {
          title: 'پررنگ‌تر کردن سبز اصلی در تم روشن',
          commands: [
            { type: 'themeTokenSet', token: 'primary', value: '#0d5a45', mode: 'light' },
          ],
          focusPageId: 'page_product',
          focusNodeId: 'btn_add_cart',
        },
        {
          title: 'پررنگ‌تر کردن سبز اصلی در تم تاریک',
          commands: [
            { type: 'themeTokenSet', token: 'primary', value: '#63d2b2', mode: 'dark' },
          ],
          focusPageId: 'page_product',
          focusNodeId: 'btn_add_cart',
        },
      ],
      destructive: false,
    };
  }

  if (intent.includes('ستون') || intent.includes('گرید') || rawLower.includes('grid')) {
    const products = ir.pages.find((p) => p.id === 'page_products');
    const grid = products ? findNode(products.root, 'product_grid') : null;
    if (!products || !grid) {
      return {
        intent,
        reply: 'گرید کالاها را پیدا نکردم.',
        transactions: [],
        destructive: false,
      };
    }
    if (grid.props.columns === 3) {
      return {
        intent,
        reply: 'گرید کالاها همین حالا سه‌ستونه است.',
        transactions: [],
        destructive: false,
      };
    }
    return {
      intent,
      reply: 'گرید کالاها را سه‌ستونه کردم؛ صفحه‌ی کالاها را نگاه کن.',
      transactions: [
        {
          title: 'سه‌ستونه کردن گرید کالاها',
          commands: [
            {
              type: 'componentPropSet',
              pageId: 'page_products',
              nodeId: 'product_grid',
              key: 'columns',
              value: 3,
            },
          ],
          focusPageId: 'page_products',
          focusNodeId: 'product_grid',
        },
      ],
      destructive: false,
    };
  }

  if (lower.includes('سلام') && intent.length < 20) {
    return {
      intent,
      reply: 'سلام! بگو چه تغییری روی برنامه بدم؛ مثلاً یک بنر تخفیف اضافه کنم.',
      transactions: [],
      destructive: false,
    };
  }

  return {
    intent,
    reply:
      'این درخواست را در حالت محلی یاد نگرفته‌ام. یکی از پیشنهادهای زیر را بزن یا بگو «یک بنر تخفیف اضافه کن».',
    transactions: [],
    destructive: false,
  };
}
