import { useEffect, useRef, useState } from 'react';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  revokeDraftAttachmentUrls,
  validateSelectedChatFiles,
} from '../../lib/chatAttachments';
import {
  prepareCameraChatAttachment,
  type CameraCapturePayload,
} from '../../lib/chatCameraPhoto';
import type { ChatMessageCategory } from '../../lib/chatCategories';
import type { ChatMessageItem, DraftChatAttachment } from '../../types/app';

export function useChatComposerState(
  woId: string,
  userId: string | null,
  canAttach: boolean,
  isCameraOnly = false,
) {
  const [draftsByWoId, setDraftsByWoId] = useState<Record<string, string>>({});
  const [categoryByWoId, setCategoryByWoId] = useState<Record<string, ChatMessageCategory | ''>>({});
  const [draftAttachmentsByWoId, setDraftAttachmentsByWoId] = useState<Record<string, DraftChatAttachment[]>>({});
  const [attachmentErrorsByWoId, setAttachmentErrorsByWoId] = useState<Record<string, string | null>>({});
  const [failedByWoId, setFailedByWoId] = useState<Record<string, ChatMessageItem[]>>({});
  const [failedDraftsByTempId, setFailedDraftsByTempId] = useState<Record<string, DraftChatAttachment[]>>({});

  const draftAttachmentsRef = useRef(draftAttachmentsByWoId);
  const failedDraftsRef = useRef(failedDraftsByTempId);
  const activeUserIdRef = useRef(userId);
  draftAttachmentsRef.current = draftAttachmentsByWoId;
  failedDraftsRef.current = failedDraftsByTempId;
  activeUserIdRef.current = userId;

  useEffect(() => {
    return () => {
      Object.values(draftAttachmentsRef.current).forEach(revokeDraftAttachmentUrls);
      Object.values(failedDraftsRef.current).forEach(revokeDraftAttachmentUrls);
    };
  }, []);

  useEffect(() => {
    Object.values(draftAttachmentsRef.current).forEach(revokeDraftAttachmentUrls);
    Object.values(failedDraftsRef.current).forEach(revokeDraftAttachmentUrls);
    setDraftsByWoId({});
    setCategoryByWoId({});
    setDraftAttachmentsByWoId({});
    setAttachmentErrorsByWoId({});
    setFailedByWoId({});
    setFailedDraftsByTempId({});
  }, [userId]);

  const draft = draftsByWoId[woId] ?? '';
  const selectedCategory: ChatMessageCategory | '' = categoryByWoId[woId] ?? '';
  const draftAttachments = draftAttachmentsByWoId[woId] ?? [];
  const attachmentError = attachmentErrorsByWoId[woId] ?? null;
  const localMessages = failedByWoId[woId] ?? [];

  const setDraft = (val: string) => setDraftsByWoId((prev) => ({ ...prev, [woId]: val }));

  const setSelectedCategory = (cat: ChatMessageCategory) =>
    setCategoryByWoId((prev) => ({ ...prev, [woId]: cat }));

  const addAttachments = (files: FileList) => {
    if (!canAttach || isCameraOnly) return;
    const existing = draftAttachmentsByWoId[woId] ?? [];
    const { accepted, errors } = validateSelectedChatFiles(files, existing.length);
    if (accepted.length > 0) {
      setDraftAttachmentsByWoId((prev) => ({ ...prev, [woId]: [...(prev[woId] ?? []), ...accepted] }));
    }
    setAttachmentErrorsByWoId((prev) => ({ ...prev, [woId]: errors.length > 0 ? errors.join(' ') : null }));
  };

  const addCameraAttachment = async (result: CameraCapturePayload): Promise<boolean> => {
    if (!canAttach || !isCameraOnly) return false;
    const targetWoId = woId;
    const targetUserId = userId;
    const existingCount = (draftAttachmentsRef.current[targetWoId] ?? []).length;
    const prepared = await prepareCameraChatAttachment(result, existingCount);

    if (activeUserIdRef.current !== targetUserId) {
      if (prepared.ok) revokeDraftAttachmentUrls([prepared.attachment]);
      return false;
    }

    if (!prepared.ok) {
      setAttachmentErrorsByWoId((prev) => ({ ...prev, [targetWoId]: prepared.error }));
      return false;
    }

    let added = false;
    setDraftAttachmentsByWoId((prev) => {
      const list = prev[targetWoId] ?? [];
      if (list.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
        revokeDraftAttachmentUrls([prepared.attachment]);
        return prev;
      }
      added = true;
      return { ...prev, [targetWoId]: [...list, prepared.attachment] };
    });

    if (!added) {
      setAttachmentErrorsByWoId((prev) => ({
        ...prev,
        [targetWoId]: `Maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan.`,
      }));
      return false;
    }

    setAttachmentErrorsByWoId((prev) => ({ ...prev, [targetWoId]: null }));
    return true;
  };

  const removeAttachment = (attachmentId: string) => {
    setDraftAttachmentsByWoId((prev) => {
      const list = prev[woId] ?? [];
      const target = list.find((a) => a.id === attachmentId);
      if (target) revokeDraftAttachmentUrls([target]);
      return { ...prev, [woId]: list.filter((a) => a.id !== attachmentId) };
    });
  };

  const clearAttachmentError = () => setAttachmentErrorsByWoId((prev) => ({ ...prev, [woId]: null }));

  const dismissFailed = (tempId: string) => {
    const drafts = failedDraftsByTempId[tempId];
    if (drafts) {
      revokeDraftAttachmentUrls(drafts);
      setFailedDraftsByTempId((prev) => {
        const next = { ...prev };
        delete next[tempId];
        return next;
      });
    }
    setFailedByWoId((prev) => ({ ...prev, [woId]: (prev[woId] ?? []).filter((m) => m.id !== tempId) }));
  };

  return {
    draft,
    selectedCategory,
    draftAttachments,
    attachmentError,
    localMessages,
    draftAttachmentsByWoId,
    failedDraftsByTempId,
    setDraft,
    setSelectedCategory,
    setDraftsByWoId,
    setDraftAttachmentsByWoId,
    setAttachmentErrorsByWoId,
    setFailedByWoId,
    setFailedDraftsByTempId,
    addAttachments,
    addCameraAttachment,
    removeAttachment,
    clearAttachmentError,
    dismissFailed,
  };
}
