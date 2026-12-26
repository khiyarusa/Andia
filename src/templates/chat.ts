// قالب چت سبک (مرحله ۳۵)
import type { ProjectIr, Workflow } from '../ir/types';
import { bottomNav, buildTemplate, button, column, node, page, state, text, titleBar } from './helpers';

export interface ChatMessage { id: string; conversationId: string; text: string; author: 'me' | 'them'; status: 'queued' | 'sending' | 'sent' | 'read' | 'failed'; createdAtMs: number }
export interface Conversation { id: string; title: string; unread: number; private: boolean }

export function createChatState() { return { messages: [] as ChatMessage[], outbox: [] as ChatMessage[], seq: 0 }; }
export function startConversation(title: string): Conversation { return { id: `conv_${title.length}_${Date.now()}`, title: title.trim() || 'گفت‌وگو', unread: 0, private: true }; }
export function enqueueMessage(state: ReturnType<typeof createChatState>, conversationId: string, text: string, now = Date.now()) {
  const clean = text.trim();
  if (!clean) return { ...state, rejected: 'پیام خالی فرستاده نمی‌شود.' };
  const duplicate = [...state.messages, ...state.outbox].some((m) => m.conversationId === conversationId && m.text === clean && m.status !== 'failed' && now - m.createdAtMs < 5000);
  if (duplicate) return { ...state, rejected: 'همین پیام چند لحظه پیش فرستاده شد؛ دوباره نمی‌فرستیم.' };
  const msg: ChatMessage = { id: `msg_${state.seq + 1}`, conversationId, text: clean, author: 'me', status: 'queued', createdAtMs: now };
  return { messages: [...state.messages, msg], outbox: [...state.outbox, msg], seq: state.seq + 1, rejected: null };
}
export function flushOutbox(state: ReturnType<typeof createChatState>, online: boolean) {
  if (!online) return { ...state, sent: 0 };
  const sent = state.outbox.length;
  const outbox: ChatMessage[] = [];
  const messages = state.messages.map((m) => (m.author === 'me' && ['queued', 'failed'].includes(m.status) ? { ...m, status: 'sent' as const } : m));
  return { ...state, messages, outbox, sent };
}
export function markRead(state: ReturnType<typeof createChatState>, conversationId: string) {
  return { ...state, messages: state.messages.map((m) => (m.conversationId === conversationId && m.author === 'them' ? { ...m, status: 'read' as const } : m)) };
}
export function deleteMessage(state: ReturnType<typeof createChatState>, id: string) {
  return { ...state, messages: state.messages.filter((m) => m.id !== id), outbox: state.outbox.filter((m) => m.id !== id) };
}
export function badNetworkFlush(state: ReturnType<typeof createChatState>) {
  const messages = state.messages.map((m) => (m.author === 'me' && ['queued', 'sending'].includes(m.status) ? { ...m, status: 'failed' as const } : m));
  return { ...state, messages, outbox: messages.filter((m) => m.author === 'me' && m.status === 'failed') };
}

export function buildChatTemplate(): ProjectIr {
  const strings: Record<string, string> = {
    'chat.title': 'گفت‌وگوهای من', 'chat.convs': 'گفت‌وگوها', 'chat.chat': 'پیام‌ها', 'chat.send': 'فرستادن',
    'chat.placeholder': 'پیامت را بنویس…', 'chat.sent': 'فرستاده شد', 'chat.queued': 'آفلاین است؛ در صف می‌ماند و با وصل شدن می‌فرستیم.',
    'chat.private': 'گفت‌وگو خصوصی است و روی دستگاه تو می‌ماند.', 'chat.c1': 'پشتیبانی', 'chat.c2': 'خانواده',
    'chat.last1': 'سلام، چطور می‌تونم کمک کنم؟', 'chat.last2': 'شام امشب چی داریم؟', 'chat.media': 'فرستادن عکس یا فایل',
    'chat.delete': 'حذف پیام', 'chat.read': 'خوانده شد', 'chat.conv_title': 'گفت‌وگو',
  };
  const tabs = [
    { id: 'tab_chat_list', labelKey: 'chat.convs', pageId: 'page_conversations', icon: 'home' },
    { id: 'tab_chat_room', labelKey: 'chat.chat', pageId: 'page_chat', icon: 'shop' },
  ];
  const pages = [
    page('page_conversations', 'گفت‌وگوها', 'chat.convs', column('root_chat_list', [
      titleBar('tb_chat', 'chat.title'),
      text('chat_private', 'chat.private', { fontSize: 'sm', color: 'inkSoft' }),
      node('chat_conv_1', 'Card', { title: 'پشتیبانی', subtitle: 'آنلاین' }, [
        text('chat_last1', 'chat.last1'), button('chat_open_1', 'chat.chat', { action: 'navigate', pageId: 'page_chat' }),
      ]),
      node('chat_conv_2', 'Card', { title: 'خانواده', subtitle: 'آفلاین' }, [
        text('chat_last2', 'chat.last2'), button('chat_open_2', 'chat.chat', { action: 'navigate', pageId: 'page_chat' }),
      ]),
      bottomNav('nav_chat_list', tabs),
    ])),
    page('page_chat', 'پیام‌ها', 'chat.chat', column('root_chat_room', [
      titleBar('tb_room', 'chat.conv_title'),
      node('chat_banner', 'Banner', { textKey: 'chat.queued', tone: 'warning' }),
      node('chat_messages', 'Column', {}, [text('chat_msg_1', 'chat.last1')]),
      node('chat_form', 'Form', { submitLabelKey: 'chat.send', submitWorkflowId: 'wf_chat_send' }, [
        node('chat_input', 'TextField', { labelKey: 'chat.placeholder', stateKey: 'chatDraft', keyboard: 'text' }),
      ]),
      node('chat_attach', 'FilePicker', { labelKey: 'chat.media' }),
      button('chat_delete_btn', 'chat.delete', { action: 'run', workflowId: 'wf_chat_delete' }),
      bottomNav('nav_chat_room', tabs),
    ])),
  ];
  const workflows: Workflow[] = [
    { id: 'wf_chat_send', title: 'فرستادن پیام', trigger: 'submit', sourceId: null, steps: [
      { op: 'state.set', params: { name: 'chatDraft', value: '' } },
      { op: 'toast', params: { messageKey: 'chat.sent' } },
    ] },
    { id: 'wf_chat_delete', title: 'حذف پیام', trigger: 'tap', sourceId: 'chat_delete_btn', steps: [
      { op: 'toast', params: { messageKey: 'chat.private' } },
    ] },
  ];
  return buildTemplate({
    id: 'chat', nameFa: 'گفت‌وگوی سبک', nameEn: 'Andia Chat', packageSuffix: 'chat',
    startPageId: 'page_conversations', pages, tables: [], workflows,
    appState: [state('st_chat_draft', 'chatDraft', 'string', '')], strings, tabs,
    capabilities: [{ id: 'cap_gallery', kind: 'gallery', enabled: true, permissions: ['android.permission.READ_MEDIA_IMAGES'], reason: 'برای فرستادن عکس در گفت‌وگو' }, { id: 'cap_file', kind: 'file', enabled: true, permissions: [], reason: 'برای فرستادن فایل در گفت‌وگو' }],
  });
}
