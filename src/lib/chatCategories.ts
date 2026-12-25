export const CHAT_MESSAGE_CATEGORIES = [
  'PROGRESS',
  'KONFIRMASI',
  'PROVISIONING',
  'KENDALA',
] as const;

export type ChatMessageCategory = (typeof CHAT_MESSAGE_CATEGORIES)[number];

const CATEGORY_SET = new Set<string>(CHAT_MESSAGE_CATEGORIES);

export interface ChatCategoryMeta {
  value: ChatMessageCategory;
  label: string;
  dotColor: string;
  pickerActiveClass: string;
  pickerIdleClass: string;
  badgeClassName: string;
  badgeOnSelfClass: string;
  badgeOnOtherClass: string;
}

export const CHAT_CATEGORY_META: Record<ChatMessageCategory, ChatCategoryMeta> = {
  PROGRESS: {
    value: 'PROGRESS',
    label: 'Progress',
    dotColor: '#0284c7',
    pickerActiveClass: 'bg-sky-600 text-white border-sky-600 shadow-xs',
    pickerIdleClass: 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100',
    badgeClassName: 'chat-cat-progress',
    badgeOnSelfClass: 'chat-cat-badge chat-cat-progress',
    badgeOnOtherClass: 'chat-cat-badge chat-cat-progress',
  },
  KONFIRMASI: {
    value: 'KONFIRMASI',
    label: 'Konfirmasi',
    dotColor: '#059669',
    pickerActiveClass: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    pickerIdleClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100',
    badgeClassName: 'chat-cat-konfirmasi',
    badgeOnSelfClass: 'chat-cat-badge chat-cat-konfirmasi',
    badgeOnOtherClass: 'chat-cat-badge chat-cat-konfirmasi',
  },
  PROVISIONING: {
    value: 'PROVISIONING',
    label: 'Provisioning',
    dotColor: '#4f46e5',
    pickerActiveClass: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
    pickerIdleClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100',
    badgeClassName: 'chat-cat-provisioning',
    badgeOnSelfClass: 'chat-cat-badge chat-cat-provisioning',
    badgeOnOtherClass: 'chat-cat-badge chat-cat-provisioning',
  },
  KENDALA: {
    value: 'KENDALA',
    label: 'Kendala',
    dotColor: '#e11d48',
    pickerActiveClass: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    pickerIdleClass: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100',
    badgeClassName: 'chat-cat-kendala',
    badgeOnSelfClass: 'chat-cat-badge chat-cat-kendala',
    badgeOnOtherClass: 'chat-cat-badge chat-cat-kendala',
  },
};

export function isValidChatCategory(value: unknown): value is ChatMessageCategory {
  return typeof value === 'string' && CATEGORY_SET.has(value.trim().toUpperCase());
}

export function normalizeChatCategory(value: unknown): ChatMessageCategory | null {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (!upper) return null;
  return CATEGORY_SET.has(upper) ? (upper as ChatMessageCategory) : null;
}

export function isCategoryRequiredForRole(role: string | null | undefined): boolean {
  return (role ?? '').trim().toLowerCase() === 'installer';
}

export function canRolePickChatCategory(role: string | null | undefined): boolean {
  return isCategoryRequiredForRole(role);
}
