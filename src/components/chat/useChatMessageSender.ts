import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  revokeDraftAttachmentUrls,
  uploadChatAttachment,
} from '../../lib/chatAttachments';
import {
  isCategoryRequiredForRole,
  normalizeChatCategory,
  type ChatMessageCategory,
} from '../../lib/chatCategories';
import { sendWoChatMessage } from '../../lib/chatOps';
import {
  getOldestMessageCursor,
  mergeChatMessages,
  type ChatMessageCursor,
} from '../../lib/chatPagination';
import type {
  ChatMessageAttachment,
  ChatMessageItem,
  DraftChatAttachment,
  UserProfile,
} from '../../types/app';

interface UseChatMessageSenderParams {
  woId: string;
  user: UserProfile | null;
  accessToken: string | null;
  canSend: boolean;
  canPickCategory: boolean;
  selectedCategory: ChatMessageCategory | '';
  draftAttachmentsByWoId: Record<string, DraftChatAttachment[]>;
  failedDraftsByTempId: Record<string, DraftChatAttachment[]>;
  activeWoIdRef: MutableRefObject<string>;
  messagesRef: MutableRefObject<ChatMessageItem[]>;
  oldestCursorRef: MutableRefObject<ChatMessageCursor | null>;
  setMessages: Dispatch<SetStateAction<ChatMessageItem[]>>;
  setSendingWoIds: Dispatch<SetStateAction<Record<string, boolean>>>;
  setDraftsByWoId: Dispatch<SetStateAction<Record<string, string>>>;
  setDraftAttachmentsByWoId: Dispatch<SetStateAction<Record<string, DraftChatAttachment[]>>>;
  setAttachmentErrorsByWoId: Dispatch<SetStateAction<Record<string, string | null>>>;
  setFailedByWoId: Dispatch<SetStateAction<Record<string, ChatMessageItem[]>>>;
  setFailedDraftsByTempId: Dispatch<SetStateAction<Record<string, DraftChatAttachment[]>>>;
  requestForceScrollBottom: () => void;
  stopTyping: () => void;
  onAfterSend: () => void;
}

export function useChatMessageSender({
  woId,
  user,
  accessToken,
  canSend,
  canPickCategory,
  selectedCategory,
  draftAttachmentsByWoId,
  failedDraftsByTempId,
  activeWoIdRef,
  messagesRef,
  oldestCursorRef,
  setMessages,
  setSendingWoIds,
  setDraftsByWoId,
  setDraftAttachmentsByWoId,
  setAttachmentErrorsByWoId,
  setFailedByWoId,
  setFailedDraftsByTempId,
  requestForceScrollBottom,
  stopTyping,
  onAfterSend,
}: UseChatMessageSenderParams) {
  const userId = user?.id ?? null;
  const userRole = user?.role ?? null;

  return useCallback(
    async (text: string, retryTempId?: string, retryCategory?: string | null) => {
      if (!canSend || !userId) return;
      const targetWoId = woId;
      const trimmed = text.trim();
      const pendingDrafts = retryTempId
        ? (failedDraftsByTempId[retryTempId] ?? [])
        : (draftAttachmentsByWoId[targetWoId] ?? []);
      if (!trimmed && pendingDrafts.length === 0) return;

      const cat: ChatMessageCategory | null = canPickCategory
        ? normalizeChatCategory(retryCategory ?? selectedCategory)
        : null;
      if (isCategoryRequiredForRole(userRole) && !cat) return;

      stopTyping();
      const tempId = retryTempId || `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const optimistic: ChatMessageItem = {
        id: tempId,
        clientTempId: tempId,
        woId: targetWoId,
        senderId: userId,
        senderName: user?.fullName || user?.email || 'Anda',
        senderRole: user?.role || '',
        body: trimmed,
        attachments: pendingDrafts.map((a) => ({
          path: a.previewUrl,
          mimeType: a.mimeType,
          sizeBytes: a.sizeBytes,
          fileName: a.fileName,
        })),
        category: cat,
        createdAt: new Date().toISOString(),
        deliveryState: 'sending',
        readByIds: [],
        errorMessage: null,
      };

      requestForceScrollBottom();
      setFailedByWoId((prev) => ({
        ...prev,
        [targetWoId]: retryTempId
          ? (prev[targetWoId] ?? []).map((m) => (m.id === retryTempId ? optimistic : m))
          : [...(prev[targetWoId] ?? []), optimistic],
      }));
      if (pendingDrafts.length > 0) {
        setFailedDraftsByTempId((prev) => ({ ...prev, [tempId]: pendingDrafts }));
      }

      setSendingWoIds((prev) => ({ ...prev, [targetWoId]: true }));
      const updatedDrafts = [...pendingDrafts];
      const uploadedMeta: ChatMessageAttachment[] = [];
      for (let i = 0; i < updatedDrafts.length; i += 1) {
        const up = await uploadChatAttachment({ woId: targetWoId, userId, attachment: updatedDrafts[i] });
        if (!up.ok) {
          setFailedDraftsByTempId((prev) => ({ ...prev, [tempId]: updatedDrafts }));
          setFailedByWoId((prev) => ({
            ...prev,
            [targetWoId]: (prev[targetWoId] ?? []).map((m) =>
              m.id === tempId ? { ...m, deliveryState: 'failed', errorMessage: up.error } : m,
            ),
          }));
          setSendingWoIds((prev) => ({ ...prev, [targetWoId]: false }));
          return;
        }
        updatedDrafts[i] = { ...updatedDrafts[i], uploadedPath: up.path, status: 'uploaded' };
        uploadedMeta.push({
          path: up.path,
          mimeType: updatedDrafts[i].mimeType,
          sizeBytes: updatedDrafts[i].sizeBytes,
          fileName: updatedDrafts[i].fileName,
        });
      }

      const res = await sendWoChatMessage(targetWoId, trimmed, user, {
        accessToken,
        attachments: uploadedMeta,
        category: cat,
      });
      setSendingWoIds((prev) => ({ ...prev, [targetWoId]: false }));

      if (!res.ok) {
        if (updatedDrafts.length > 0) {
          setFailedDraftsByTempId((prev) => ({ ...prev, [tempId]: updatedDrafts }));
        }
        setFailedByWoId((prev) => ({
          ...prev,
          [targetWoId]: (prev[targetWoId] ?? []).map((m) =>
            m.id === tempId
              ? { ...m, deliveryState: 'failed', errorMessage: res.error || 'Gagal mengirim pesan.' }
              : m,
          ),
        }));
        return;
      }

      if (!retryTempId) {
        // Kosongkan teks & lampiran hanya setelah pengiriman berhasil.
        // Kategori terakhir tetap dipertahankan selama di WO yang sama.
        const sentIds = new Set(pendingDrafts.map((a) => a.id));
        setDraftsByWoId((prev) => {
          if ((prev[targetWoId] ?? '') !== text) return prev;
          return { ...prev, [targetWoId]: '' };
        });
        if (sentIds.size > 0) {
          setDraftAttachmentsByWoId((prev) => ({
            ...prev,
            [targetWoId]: (prev[targetWoId] ?? []).filter((a) => !sentIds.has(a.id)),
          }));
        }
        setAttachmentErrorsByWoId((prev) => ({ ...prev, [targetWoId]: null }));
      }

      if (updatedDrafts.length > 0) {
        revokeDraftAttachmentUrls(updatedDrafts);
        setFailedDraftsByTempId((prev) => {
          const next = { ...prev };
          delete next[tempId];
          return next;
        });
      }
      setFailedByWoId((prev) => ({
        ...prev,
        [targetWoId]: (prev[targetWoId] ?? []).filter((m) => m.id !== tempId),
      }));
      if (res.message && activeWoIdRef.current === targetWoId) {
        setMessages((prev) => {
          const next = mergeChatMessages(prev, [res.message!]);
          messagesRef.current = next;
          oldestCursorRef.current = getOldestMessageCursor(next);
          return next;
        });
      }
      onAfterSend();
    },
    [
      woId, user, userId, userRole, accessToken, canSend, canPickCategory, selectedCategory,
      draftAttachmentsByWoId, failedDraftsByTempId, activeWoIdRef, messagesRef, oldestCursorRef,
      setMessages, setSendingWoIds, setDraftsByWoId, setDraftAttachmentsByWoId,
      setAttachmentErrorsByWoId, setFailedByWoId, setFailedDraftsByTempId,
      requestForceScrollBottom, stopTyping, onAfterSend,
    ],
  );
}
