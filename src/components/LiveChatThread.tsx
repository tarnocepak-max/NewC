import type { ChatRealtimeStatus } from '../lib/chatOps';
import type { WorkOrderRow } from '../types/app';
import { ChatComposer } from './chat/ChatComposer';
import { ChatHeader } from './chat/ChatHeader';
import { ChatMessages } from './chat/ChatMessages';
import { ChatTypingIndicator } from './chat/ChatTypingIndicator';
import { useLiveChatThread } from './chat/useLiveChatThread';

interface LiveChatThreadProps {
  woId: string;
  workOrder?: WorkOrderRow | null;
  reloadTrigger?: number;
  isVisible?: boolean;
  compact?: boolean;
  woStatusLabel?: string;
  woStatusClassName?: string;
  onBack?: () => void;
  onOpenWoInfo?: () => void;
  onMessagesRead?: () => void;
  onMessageSent?: () => void;
  onRealtimeStatusChange?: (status: ChatRealtimeStatus) => void;
  onWorkOrderResolved?: (wo: WorkOrderRow | null) => void;
}

export function LiveChatThread({
  woId,
  workOrder = null,
  reloadTrigger = 0,
  isVisible = true,
  compact = false,
  woStatusLabel,
  woStatusClassName,
  onBack,
  onOpenWoInfo,
  onMessagesRead,
  onMessageSent,
  onRealtimeStatusChange,
  onWorkOrderResolved,
}: LiveChatThreadProps) {
  const thread = useLiveChatThread({
    woId,
    workOrder,
    reloadTrigger,
    isVisible,
    onMessagesRead,
    onMessageSent,
    onRealtimeStatusChange,
    onWorkOrderResolved,
  });

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      <ChatHeader
        woId={woId}
        workOrder={thread.activeWo}
        counterpartName={thread.counterpart.name}
        isOnline={thread.counterpart.isOnline}
        compact={compact}
        woStatusLabel={woStatusLabel}
        woStatusClassName={woStatusClassName}
        onBack={onBack}
        onOpenWoInfo={onOpenWoInfo}
      />

      <ChatMessages
        scrollContainerRef={thread.scrollContainerRef}
        onScroll={thread.handleScroll}
        loading={thread.loading}
        loadingOlder={thread.loadingOlder}
        hasMoreOlder={thread.hasMoreOlder}
        olderError={thread.olderError}
        dataState={thread.dataState}
        stateMessage={thread.stateMessage}
        readsTableMissing={thread.readsTableMissing}
        messages={thread.combinedMessages}
        currentUserId={thread.userId}
        canSend={thread.canSend}
        isSending={thread.isSending}
        hasUnseenBelow={thread.hasUnseenBelow}
        compact={compact}
        onRetryLoad={() => void thread.loadMessages(false)}
        onLoadOlder={() => void thread.loadOlderMessages()}
        onJumpToLatest={() => thread.scrollToBottom('smooth')}
        onRetrySend={(msg) => void thread.sendMessage(msg.body, msg.id, msg.category)}
        onDismissFailed={thread.dismissFailed}
      />

      {thread.dataState === 'ready' && (
        <>
          <ChatTypingIndicator typers={thread.activeTypers} />
          <ChatComposer
            woId={woId}
            woLabel={thread.activeWo?.ticketCode || woId.slice(0, 8)}
            installerName={thread.cameraInstallerName}
            draft={thread.draft}
            canSend={thread.canSend}
            canAttach={thread.canAttach}
            canPickCategory={thread.canPickCategory}
            selectedCategory={thread.selectedCategory}
            draftAttachments={thread.draftAttachments}
            attachmentError={thread.attachmentError}
            isPreparingAttachments={thread.isPreparingAttachments}
            isSending={thread.isSending}
            onDraftChange={thread.setDraft}
            onSelectCategory={thread.setSelectedCategory}
            onFilesSelected={(files) => void thread.addAttachments(files)}
            onCameraCapture={thread.addCameraAttachment}
            onRemoveAttachment={thread.removeAttachment}
            onClearAttachmentError={thread.clearAttachmentError}
            onSubmit={() => void thread.sendMessage(thread.draft)}
          />
        </>
      )}
    </div>
  );
}
