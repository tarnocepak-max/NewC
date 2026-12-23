import { useCallback, useMemo, useRef, useState } from 'react';
import { canUserUploadChatAttachment } from '../../lib/chatAttachments';
import { isCameraOnlyChatAttachmentRole } from '../../lib/chatCameraPhoto';
import { canRolePickChatCategory } from '../../lib/chatCategories';
import { canUserSendChatMessage, type ChatRealtimeStatus } from '../../lib/chatOps';
import { useAuth } from '../../context/AuthContext';
import { usePresence } from '../../context/PresenceContext';
import type { WorkOrderRow } from '../../types/app';
import { useChatComposerState } from './useChatComposerState';
import { useChatMessageSender } from './useChatMessageSender';
import { useChatScrollAnchor } from './useChatScrollPagination';
import { useChatThreadSync } from './useChatThreadSync';
import { useChatTyping } from './useChatTyping';

interface UseLiveChatThreadParams {
  woId: string;
  workOrder: WorkOrderRow | null;
  reloadTrigger: number;
  isVisible?: boolean;
  onMessagesRead?: () => void;
  onMessageSent?: () => void;
  onRealtimeStatusChange?: (status: ChatRealtimeStatus) => void;
  onWorkOrderResolved?: (wo: WorkOrderRow | null) => void;
}

export function useLiveChatThread({
  woId,
  workOrder,
  reloadTrigger,
  isVisible = true,
  onMessagesRead,
  onMessageSent,
  onRealtimeStatusChange,
  onWorkOrderResolved,
}: UseLiveChatThreadParams) {
  const { user, accessToken } = useAuth();
  const { onlineUsers, onlineUserIds } = usePresence();
  const [sendingWoIds, setSendingWoIds] = useState<Record<string, boolean>>({});
  const markReadCbRef = useRef<() => void>(() => {});
  const getIsNearBottomRef = useRef<() => boolean>(() => true);
  const captureRef = useRef<() => void>(() => {});
  const clearAnchorRef = useRef<() => void>(() => {});
  const resetScrollRef = useRef<() => void>(() => {});

  const userId = user?.id ?? null;
  const userRole = user?.role ?? null;
  const canSend = canUserSendChatMessage(user);
  const canAttach = canUserUploadChatAttachment(user);
  const isCameraOnlyAttach = isCameraOnlyChatAttachmentRole(userRole);
  const canPickCategory = canRolePickChatCategory(userRole);
  const composer = useChatComposerState(woId, userId, canAttach, isCameraOnlyAttach);
  const typing = useChatTyping({ woId, user });

  const stableGetIsNearBottom = useCallback(() => getIsNearBottomRef.current(), []);
  const stableCapture = useCallback(() => captureRef.current(), []);
  const stableClear = useCallback(() => clearAnchorRef.current(), []);
  const stableReset = useCallback(() => resetScrollRef.current(), []);
  const stableMarkRead = useCallback(() => markReadCbRef.current(), []);

  const sync = useChatThreadSync({
    woId,
    user,
    workOrder,
    reloadTrigger,
    isVisible,
    getIsNearBottom: stableGetIsNearBottom,
    capturePrependAnchor: stableCapture,
    clearPrependAnchor: stableClear,
    resetForThread: stableReset,
    onMessagesRead,
    onRealtimeStatusChange,
    onWorkOrderResolved,
  });
  markReadCbRef.current = sync.tryMarkVisibleMessagesAsRead;

  const combinedMessages = useMemo(() => {
    const serverIds = new Set(sync.messages.map((m) => m.id));
    return [...sync.messages, ...composer.localMessages.filter((m) => !serverIds.has(m.id))];
  }, [sync.messages, composer.localMessages]);

  const scroll = useChatScrollAnchor(combinedMessages.length, sync.loading, stableMarkRead);
  getIsNearBottomRef.current = () => scroll.isNearBottomRef.current;
  captureRef.current = scroll.capturePrependAnchor;
  clearAnchorRef.current = scroll.clearPrependAnchor;
  resetScrollRef.current = scroll.resetForThread;

  const handleAfterSend = useCallback(() => {
    onMessageSent?.();
    if (sync.activeWoIdRef.current === woId) {
      void sync.loadMessages(true, { checkMarkRead: true });
    }
  }, [onMessageSent, sync, woId]);

  const sendMessage = useChatMessageSender({
    woId,
    user,
    accessToken,
    canSend,
    canPickCategory,
    selectedCategory: composer.selectedCategory,
    draftAttachmentsByWoId: composer.draftAttachmentsByWoId,
    failedDraftsByTempId: composer.failedDraftsByTempId,
    activeWoIdRef: sync.activeWoIdRef,
    messagesRef: sync.messagesRef,
    oldestCursorRef: sync.oldestCursorRef,
    setMessages: sync.setMessages,
    setSendingWoIds,
    setDraftsByWoId: composer.setDraftsByWoId,
    setDraftAttachmentsByWoId: composer.setDraftAttachmentsByWoId,
    setAttachmentErrorsByWoId: composer.setAttachmentErrorsByWoId,
    setFailedByWoId: composer.setFailedByWoId,
    setFailedDraftsByTempId: composer.setFailedDraftsByTempId,
    requestForceScrollBottom: scroll.requestForceScrollBottom,
    stopTyping: typing.stopTyping,
    onAfterSend: handleAfterSend,
  });

  const activeWo = workOrder?.id === woId ? workOrder : sync.resolvedWo?.id === woId ? sync.resolvedWo : null;
  const isSending = Boolean(sendingWoIds[woId]);
  const cameraInstallerName = user?.fullName || user?.email || 'Teknisi';

  const counterpart = useMemo(() => {
    if (userRole === 'installer') {
      const lastTeam = [...sync.messages].reverse().find((m) => m.senderId && m.senderId !== userId);
      const teamOnline = onlineUsers.some((u) => u.userId !== userId && (u.role === 'superadmin' || u.role === 'dispatch'));
      return { name: lastTeam?.senderName || 'Tim Dispatch', isOnline: teamOnline };
    }
    const installerId = activeWo?.installerId?.trim() || '';
    const lastOther = [...sync.messages].reverse().find((m) => m.senderId && m.senderId !== userId);
    const isOnline = installerId ? onlineUserIds.has(installerId) : Boolean(lastOther?.senderId && onlineUserIds.has(lastOther.senderId));
    return {
      name: activeWo?.installer?.trim() || lastOther?.senderName || activeWo?.customerName || activeWo?.ticketCode || 'Work Order',
      isOnline,
    };
  }, [activeWo, sync.messages, onlineUserIds, onlineUsers, userId, userRole]);

  return {
    userId, canSend, canAttach, isCameraOnlyAttach, canPickCategory, activeWo, counterpart, cameraInstallerName,
    draft: composer.draft, selectedCategory: composer.selectedCategory,
    draftAttachments: composer.draftAttachments, attachmentError: composer.attachmentError,
    dataState: sync.dataState, stateMessage: sync.stateMessage, readsTableMissing: sync.readsTableMissing,
    loading: sync.loading, loadingOlder: sync.loadingOlder, hasMoreOlder: sync.hasMoreOlder, olderError: sync.olderError,
    isSending, hasUnseenBelow: scroll.hasUnseenBelow, activeTypers: typing.activeTypers,
    combinedMessages, scrollContainerRef: scroll.scrollContainerRef,
    handleScroll: scroll.handleScroll, scrollToBottom: scroll.scrollToBottom,
    loadMessages: sync.loadMessages, loadOlderMessages: sync.loadOlderMessages,
    setDraft: (val: string) => { composer.setDraft(val); typing.notifyDraftChanged(val); },
    setSelectedCategory: composer.setSelectedCategory,
    addAttachments: composer.addAttachments, addCameraAttachment: composer.addCameraAttachment,
    removeAttachment: composer.removeAttachment, clearAttachmentError: composer.clearAttachmentError,
    sendMessage, dismissFailed: composer.dismissFailed,
  };
}
