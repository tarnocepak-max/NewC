import { formatTypingIndicatorText, type ActiveTyperEntry } from '../../lib/chatTyping';

interface ChatTypingIndicatorProps {
  typers: ActiveTyperEntry[];
}

export function ChatTypingIndicator({ typers }: ChatTypingIndicatorProps) {
  const label = formatTypingIndicatorText(typers);
  if (!label) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        backgroundColor: 'var(--lc-typing-bg)',
        color: 'var(--lc-typing-fg)',
        borderColor: 'var(--lc-header-divider)',
      }}
      className="relative z-20 px-3 sm:px-4 py-1.5 border-t backdrop-blur-xs shrink-0"
    >
      <div className="w-full max-w-[768px] mx-auto flex items-center gap-2 text-[11.5px]">
        <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--lc-accent-bg)] live-pulse [animation-delay:0ms]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--lc-accent-bg)] live-pulse [animation-delay:180ms]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--lc-accent-bg)] live-pulse [animation-delay:360ms]" />
        </span>
        <span className="truncate font-medium">{label}</span>
      </div>
    </div>
  );
}
