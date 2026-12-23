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
  badgeOnSelfClass: string;
  badgeOnOtherClass: string;
}

export const CHAT_CATEGORY_META: Record<ChatMessageCategory, ChatCategoryMeta> = {
  PROGRESS: {
    value: 'PROGRESS',
    label: 'Progress',
    dotColor: '#0ea5e9',
    pickerActiveClass: 'bg-sky-600 text-white border-sky-600 shadow-xs',
    pickerIdleClass: 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100',
    badgeOnSelfClass: 'bg-sky-100/20 text-sky-50 border-sky-200/40',
    badgeOnOtherClass: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  },
  KONFIRMASI: {
    value: 'KONFIRMASI',
    label: 'Konfirmasi',
    dotColor: '#10b981',
    pickerActiveClass: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    pickerIdleClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100',
    badgeOnSelfClass: 'bg-emerald-100/20 text-emerald-50 border-emerald-200/40',
    badgeOnOtherClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
  },
  PROVISIONING: {
    value: 'PROVISIONING',
    label: 'Provisioning',
    dotColor: '#6366f1',
    pickerActiveClass: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
    pickerIdleClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100',
    badgeOnSelfClass: 'bg-indigo-100/20 text-indigo-50 border-indigo-200/40',
    badgeOnOtherClass: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40',
  },
  KENDALA: {
    value: 'KENDALA',
    label: 'Kendala',
    dotColor: '#f43f5e',
    pickerActiveClass: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    pickerIdleClass: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100',
    badgeOnSelfClass: 'bg-rose-100/25 text-rose-50 border-rose-200/45',
    badgeOnOtherClass: 'bg-rose-500/25 text-rose-200 border-rose-400/45',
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
