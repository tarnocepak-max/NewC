import { useState, type RefObject } from 'react';
import { ArrowDown, Loader2 } from 'lucide-react';
import type { ChatMessageAttachment, ChatMessageItem } from '../../types/app';
import { ChatLightboxModal, type ChatLightboxState } from './ChatLightboxModal';
import { ChatMessageBubble } from './ChatMessageBubble';
import { ChatThreadStates, type ChatDataState } from './ChatThreadStates';
import { isSameSenderGroup } from './chatUtils';

export type { ChatDataState };

interface ChatMessagesProps {
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  loading: boolean;
  loadingOlder: boolean;
  hasMoreOlder: boolean;
  olderError: string | null;
  dataState: ChatDataState;
  stateMessage: string | null;
  readsTableMissing: boolean;
  messages: ChatMessageItem[];
  currentUserId: string | null;
  canSend: boolean;
  isSending: boolean;
  hasUnseenBelow: boolean;
  compact?: boolean;
  onRetryLoad: () => void;
  onLoadOlder: () => void;
  onJumpToLatest: () => void;
  onRetrySend: (msg: ChatMessageItem) => void;
  onDismissFailed: (tempId: string) => void;
}

export function ChatMessages({
  scrollContainerRef,
  onScroll,
  loading,
  loadingOlder,
  hasMoreOlder,
  olderError,
  dataState,
  stateMessage,
  readsTableMissing,
  messages,
  currentUserId,
  canSend,
  isSending,
  hasUnseenBelow,
  compact = false,
  onRetryLoad,
  onLoadOlder,
  onJumpToLatest,
  onRetrySend,
  onDismissFailed,
}: ChatMessagesProps) {
  const [lightbox, setLightbox] = useState<ChatLightboxState | null>(null);

  const handlePreviewAttachment = (
    attachments: ChatMessageAttachment[],
    index: number,
    resolvedUrl?: string,
  ) => {
    setLightbox({ attachments, index, initialUrl: resolvedUrl });
  };

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      {readsTableMissing && dataState === 'ready' && (
        <div className="px-3 py-1.5 bg-amber-950/80 border-b border-amber-500/30 text-[11px] text-amber-200 shrink-0 text-center">
          Tabel message_reads belum tersedia; status dibaca belum disimpan.
        </div>
      )}

      <div
        ref={scrollContainerRef}
        onScroll={onScroll}
        className={`mj-livechat-wallpaper flex-1 ${
          compact ? 'min-h-0' : 'min-h-[220px]'
        } overflow-y-auto overscroll-contain px-3 sm:px-4 py-4`}
      >
        <div className="w-full max-w-[768px] mx-auto">
          {loading || dataState !== 'ready' || messages.length === 0 ? (
            <ChatThreadStates
              loading={loading}
              dataState={dataState}
              stateMessage={stateMessage}
              canSend={canSend}
              isEmpty={messages.length === 0}
              onRetryLoad={onRetryLoad}
            />
          ) : (
            <div className="flex flex-col">
              {hasMoreOlder && (
                <div className="flex flex-col items-center gap-1.5 mb-4">
                  <button
                    type="button"
                    onClick={onLoadOlder}
                    disabled={loadingOlder}
                    className="min-h-[34px] px-4 rounded-full bg-[#15233E]/95 hover:bg-[#1E3A5F] border border-[#26395E] text-[#E2E8F0] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed transition-colors shadow-sm"
                  >
                    {loadingOlder && <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />}
                    <span>{loadingOlder ? 'Memuat pesan...' : 'Muat pesan sebelumnya'}</span>
                  </button>
                  {olderError && (
                    <span className="text-[11px] text-rose-300 text-center">{olderError}</span>
                  )}
                </div>
              )}

              {messages.map((msg, idx) => {
                const prev = idx > 0 ? messages[idx - 1] : undefined;
                return (
                  <ChatMessageBubble
                    key={msg.id}
                    msg={msg}
                    grouped={isSameSenderGroup(prev, msg)}
                    isFirst={idx === 0}
                    currentUserId={currentUserId}
                    canSend={canSend}
                    isSending={isSending}
                    onRetrySend={onRetrySend}
                    onDismissFailed={onDismissFailed}
                    onPreviewAttachment={handlePreviewAttachment}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>

      {hasUnseenBelow && (
        <button
          type="button"
          onClick={onJumpToLatest}
          aria-label="Lompat ke pesan terbaru"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 min-h-[34px] px-3.5 rounded-full bg-gradient-to-br from-[#3B82F6] to-[#2563EB] text-white text-[12px] font-medium shadow-lg inline-flex items-center gap-1.5 hover:opacity-95 cursor-pointer transition-opacity"
        >
          <ArrowDown className="w-3.5 h-3.5" strokeWidth={2} />
          <span>Pesan baru</span>
        </button>
      )}

      <ChatLightboxModal
        state={lightbox}
        onClose={() => setLightbox(null)}
        onChangeIndex={(nextIndex) =>
          setLightbox((prev) => (prev ? { ...prev, index: nextIndex, initialUrl: undefined } : null))
        }
      />
    </div>
  );
}
