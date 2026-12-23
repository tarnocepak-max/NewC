import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import {
  canUserUploadChatAttachment,
  MAX_ATTACHMENTS_PER_MESSAGE,
} from './chatAttachments';
import {
  CHAT_MESSAGE_CATEGORIES,
  isCategoryRequiredForRole,
  normalizeChatCategory,
  type ChatMessageCategory,
} from './chatCategories';
import { canUserSendChatMessage, MAX_CHAT_MESSAGE_LENGTH } from './chatScope';
import type { ChatMessageAttachment, ChatMessageItem, UserProfile } from '../types/app';

export async function sendWoChatMessage(
  woId: string,
  body: string,
  user: UserProfile | null,
  options?: {
    accessToken?: string | null;
    attachments?: ChatMessageAttachment[];
    category?: ChatMessageCategory | null;
  },
): Promise<{ ok: boolean; message: ChatMessageItem | null; error: string | null }> {
  const trimmed = body.trim();
  const attachments = options?.attachments ?? [];
  const category = options?.category ? normalizeChatCategory(options.category) : null;

  if (!trimmed && attachments.length === 0) {
    return { ok: false, message: null, error: 'Pesan atau foto tidak boleh kosong dua-duanya.' };
  }
  if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
    return {
      ok: false,
      message: null,
      error: `Pesan melebihi batas maksimal ${MAX_CHAT_MESSAGE_LENGTH} karakter.`,
    };
  }
  if (attachments.length > MAX_ATTACHMENTS_PER_MESSAGE) {
    return {
      ok: false,
      message: null,
      error: `Maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan.`,
    };
  }
  if (attachments.length > 0 && !canUserUploadChatAttachment(user)) {
    return {
      ok: false,
      message: null,
      error: 'Lampiran foto hanya dapat dikirim oleh superadmin, dispatch, dan teknisi.',
    };
  }
  if (!canUserSendChatMessage(user)) {
    return {
      ok: false,
      message: null,
      error:
        user?.role === 'leader'
          ? 'Peran Leader hanya memiliki akses baca (mode pantau) dan tidak dapat mengirim pesan.'
          : 'Anda tidak memiliki izin untuk mengirim pesan.',
    };
  }
  if (isCategoryRequiredForRole(user?.role) && !category) {
    return {
      ok: false,
      message: null,
      error: `Teknisi wajib memilih kategori pesan (${CHAT_MESSAGE_CATEGORIES.join(', ')}).`,
    };
  }
  if (!isSupabaseConfigured) {
    return { ok: false, message: null, error: 'Supabase belum dikonfigurasi.' };
  }

  let token = options?.accessToken?.trim() || '';
  if (!token) {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      token = data.session?.access_token?.trim() || '';
    }
  }
  if (!token) {
    return {
      ok: false,
      message: null,
      error: 'Sesi autentikasi tidak ditemukan. Silakan masuk kembali.',
    };
  }

  try {
    const requestPayload: Record<string, unknown> = { woId, body: trimmed };
    if (attachments.length > 0) requestPayload.attachments = attachments;
    if (category) requestPayload.category = category;

    const response = await fetch('/api/chat-messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(requestPayload),
    });

    const payload = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: ChatMessageItem;
      error?: string;
    };

    if (!response.ok || !payload.ok) {
      return {
        ok: false,
        message: null,
        error: payload.error || `Gagal mengirim pesan (HTTP ${response.status}).`,
      };
    }
    return { ok: true, message: payload.message ?? null, error: null };
  } catch {
    return {
      ok: false,
      message: null,
      error: 'Tidak dapat terhubung ke endpoint pengiriman pesan (/api/chat-messages).',
    };
  }
}
