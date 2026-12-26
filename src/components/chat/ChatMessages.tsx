import { Fragment, useState, type RefObject } from 'react';
import { ArrowDown, Loader2 } from 'lucide-react';
import type { ChatMessageAttachment, ChatMessageItem } from '../../types/app';
import { ChatLightboxModal, type ChatLightboxState } from './ChatLightboxModal';
import { ChatMessageBubble } from './ChatMessageBubble';
import { ChatThreadStates, type ChatDataState } from './ChatThreadStates';
import { getMessageDividerLabel, isSameSenderGroup } from './chatUtils';
import type { LiveChatTheme } from './LiveChatThemeContext';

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
  theme?: LiveChatTheme;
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
  theme = 'light',
  onRetryLoad,
  onLoadOlder,
  onJumpToLatest,
  onRetrySend,
  onDismissFailed,
}: ChatMessagesProps) {
  const [lightbox, setLightbox] = useState<ChatLightboxState | null>(null);
  const isDark = theme === 'dark';

  const handlePreviewAttachment = (
    attachments: ChatMessageAttachment[],
    index: number,
    resolvedUrl?: string,
  ) => {
    setLightbox({ attachments, index, initialUrl: resolvedUrl });
  };

  return (
    <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
      {readsTableMissing && dataState === 'ready' && (
        <div
          className={`relative z-10 px-3 py-1.5 border-b text-[11px] shrink-0 text-center ${
            isDark
              ? 'bg-amber-950/85 border-amber-500/30 text-amber-200'
              : 'bg-amber-50/95 border-amber-300/70 text-amber-900'
          }`}
        >
          Tabel message_reads belum tersedia; status dibaca belum disimpan.
        </div>
      )}

      <div
        ref={scrollContainerRef}
        onScroll={onScroll}
        className={`relative z-10 lc-scroll-area flex-1 ${
          compact ? 'min-h-0' : 'min-h-[220px]'
        } overflow-y-auto overscroll-contain px-3 sm:px-4 pt-4 pb-6`}
      >
        <div className="w-full max-w-[768px] mx-auto">
          {loading || dataState !== 'ready' || messages.length === 0 ? (
            <ChatThreadStates
              loading={loading}
              dataState={dataState}
              stateMessage={stateMessage}
              canSend={canSend}
              isEmpty={messages.length === 0}
              theme={theme}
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
                    style={{
                      backgroundColor: 'var(--lc-divider-bg)',
                      borderColor: 'var(--lc-divider-border)',
                      color: 'var(--lc-divider-fg)',
                    }}
                    className="min-h-[36px] px-4 rounded-full border text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed transition-opacity hover:opacity-90 shadow-xs backdrop-blur-xs"
                  >
                    {loadingOlder && <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />}
                    <span>{loadingOlder ? 'Memuat pesan...' : 'Muat pesan sebelumnya'}</span>
                  </button>
                  {olderError && (
                    <span
                      className={`text-[11px] font-medium text-center px-2.5 py-0.5 rounded-full ${
                        isDark ? 'bg-rose-950/80 text-rose-200' : 'bg-white/85 text-rose-700'
                      }`}
                    >
                      {olderError}
                    </span>
                  )}
                </div>
              )}

              {messages.map((msg, idx) => {
                const prev = idx > 0 ? messages[idx - 1] : undefined;
                const next = idx < messages.length - 1 ? messages[idx + 1] : undefined;
                const dividerLabel = getMessageDividerLabel(prev, msg);
                const isGroupStart = !isSameSenderGroup(prev, msg);
                const isGroupEnd = !next || !isSameSenderGroup(msg, next);

                return (
                  <Fragment key={msg.id}>
                    {dividerLabel && (
                      <div
                        className="my-3.5 flex justify-center"
                        role="separator"
                        aria-label={dividerLabel}
                      >
                        <span
                          style={{
                            backgroundColor: 'var(--lc-divider-bg)',
                            color: 'var(--lc-divider-fg)',
                            borderColor: 'var(--lc-divider-border)',
                          }}
                          className="px-3 py-1 rounded-full border text-[11px] font-medium tabular-nums backdrop-blur-xs shadow-2xs"
                        >
                          {dividerLabel}
                        </span>
                      </div>
                    )}
                    <ChatMessageBubble
                      msg={msg}
                      isGroupStart={isGroupStart}
                      isGroupEnd={isGroupEnd}
                      isFirst={idx === 0 || Boolean(dividerLabel)}
                      currentUserId={currentUserId}
                      canSend={canSend}
                      isSending={isSending}
                      onRetrySend={onRetrySend}
                      onDismissFailed={onDismissFailed}
                      onPreviewAttachment={handlePreviewAttachment}
                    />
                  </Fragment>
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
          style={{
            backgroundColor: 'var(--lc-bubble-out-bg)',
            color: 'var(--lc-bubble-out-fg)',
          }}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 min-h-[38px] px-4 rounded-full text-[12px] font-semibold shadow-lg inline-flex items-center gap-1.5 hover:opacity-95 cursor-pointer transition-opacity"
        >
          <ArrowDown className="w-3.5 h-3.5" strokeWidth={2.2} />
          <span>Pesan baru</span>
        </button>
      )}

      <ChatLightboxModal
        state={lightbox}
        liveChatTheme={theme}
        onClose={() => setLightbox(null)}
        onChangeIndex={(nextIndex) =>
          setLightbox((prev) => (prev ? { ...prev, index: nextIndex, initialUrl: undefined } : null))
        }
      />
    </div>
  );
}
