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
      className="px-3 sm:px-4 py-1.5 bg-slate-50 border-t border-slate-100 shrink-0"
    >
      <div className="w-full max-w-[768px] mx-auto flex items-center gap-2 text-[11.5px] text-slate-600">
        <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
          <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] live-pulse [animation-delay:0ms]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] live-pulse [animation-delay:180ms]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] live-pulse [animation-delay:360ms]" />
        </span>
        <span className="truncate font-medium">{label}</span>
      </div>
    </div>
  );
}
