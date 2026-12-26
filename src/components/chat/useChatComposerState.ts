import { useEffect, useRef, useState } from 'react';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  prepareGalleryChatFiles,
  revokeDraftAttachmentUrls,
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
) {
  const [draftsByWoId, setDraftsByWoId] = useState<Record<string, string>>({});
  const [categoryByWoId, setCategoryByWoId] = useState<Record<string, ChatMessageCategory | ''>>({});
  const [draftAttachmentsByWoId, setDraftAttachmentsByWoId] = useState<Record<string, DraftChatAttachment[]>>({});
  const [attachmentErrorsByWoId, setAttachmentErrorsByWoId] = useState<Record<string, string | null>>({});
  const [preparingByWoId, setPreparingByWoId] = useState<Record<string, number>>({});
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
    setPreparingByWoId({});
    setFailedByWoId({});
    setFailedDraftsByTempId({});
  }, [userId]);

  const draft = draftsByWoId[woId] ?? '';
  const selectedCategory: ChatMessageCategory | '' = categoryByWoId[woId] ?? '';
  const draftAttachments = draftAttachmentsByWoId[woId] ?? [];
  const attachmentError = attachmentErrorsByWoId[woId] ?? null;
  const isPreparingAttachments = (preparingByWoId[woId] ?? 0) > 0;
  const localMessages = failedByWoId[woId] ?? [];

  const setDraft = (val: string) => setDraftsByWoId((prev) => ({ ...prev, [woId]: val }));

  const setSelectedCategory = (cat: ChatMessageCategory) =>
    setCategoryByWoId((prev) => ({ ...prev, [woId]: cat }));

  const addAttachments = async (files: FileList): Promise<void> => {
    if (!canAttach) return;
    const targetWoId = woId;
    const targetUserId = userId;
    const snapshot = Array.from(files);
    if (snapshot.length === 0) return;

    const existingCount = (draftAttachmentsRef.current[targetWoId] ?? []).length;
    setPreparingByWoId((prev) => ({ ...prev, [targetWoId]: (prev[targetWoId] ?? 0) + 1 }));
    try {
      const { accepted, errors } = await prepareGalleryChatFiles(snapshot, existingCount);

      if (activeUserIdRef.current !== targetUserId) {
        if (accepted.length > 0) revokeDraftAttachmentUrls(accepted);
        return;
      }

      const nextErrors = [...errors];
      if (accepted.length > 0) {
        let skippedByRace = 0;
        setDraftAttachmentsByWoId((prev) => {
          const list = prev[targetWoId] ?? [];
          const remaining = Math.max(0, MAX_ATTACHMENTS_PER_MESSAGE - list.length);
          const toAdd = accepted.slice(0, remaining);
          const dropped = accepted.slice(remaining);
          if (dropped.length > 0) {
            revokeDraftAttachmentUrls(dropped);
            skippedByRace = dropped.length;
          }
          if (toAdd.length === 0) return prev;
          return { ...prev, [targetWoId]: [...list, ...toAdd] };
        });
        if (skippedByRace > 0) {
          nextErrors.push(
            `Sebagian file dilewati karena batas maksimal ${MAX_ATTACHMENTS_PER_MESSAGE} foto per pesan.`,
          );
        }
      }
      setAttachmentErrorsByWoId((prev) => ({
        ...prev,
        [targetWoId]: nextErrors.length > 0 ? nextErrors.join(' ') : null,
      }));
    } finally {
      setPreparingByWoId((prev) => {
        const nextCount = Math.max(0, (prev[targetWoId] ?? 1) - 1);
        if (nextCount === 0) {
          const next = { ...prev };
          delete next[targetWoId];
          return next;
        }
        return { ...prev, [targetWoId]: nextCount };
      });
    }
  };

  const addCameraAttachment = async (result: CameraCapturePayload): Promise<boolean> => {
    if (!canAttach) return false;
    const targetWoId = woId;
    const targetUserId = userId;
    const existingCount = (draftAttachmentsRef.current[targetWoId] ?? []).length;
    setPreparingByWoId((prev) => ({ ...prev, [targetWoId]: (prev[targetWoId] ?? 0) + 1 }));
    try {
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
    } finally {
      setPreparingByWoId((prev) => {
        const nextCount = Math.max(0, (prev[targetWoId] ?? 1) - 1);
        if (nextCount === 0) {
          const next = { ...prev };
          delete next[targetWoId];
          return next;
        }
        return { ...prev, [targetWoId]: nextCount };
      });
    }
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
      const activeIds = new Set((draftAttachmentsByWoId[woId] ?? []).map((a) => a.id));
      const removable = drafts.filter((a) => !activeIds.has(a.id));
      if (removable.length > 0) revokeDraftAttachmentUrls(removable);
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
    isPreparingAttachments,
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
