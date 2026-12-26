import {
  CHAT_CATEGORY_META,
  CHAT_MESSAGE_CATEGORIES,
  type ChatMessageCategory,
} from '../../lib/chatCategories';
import { DropupSelect, type DropupSelectOption } from './DropupSelect';
import type { LiveChatTheme } from './LiveChatThemeContext';

interface ChatCategoryPickerProps {
  woId: string;
  selected: ChatMessageCategory | '';
  disabled?: boolean;
  showHint?: boolean;
  theme?: LiveChatTheme;
  onSelect: (category: ChatMessageCategory) => void;
}

const CATEGORY_OPTIONS: DropupSelectOption[] = CHAT_MESSAGE_CATEGORIES.map((cat) => ({
  value: cat,
  label: `#${cat}`,
  color: CHAT_CATEGORY_META[cat].dotColor,
}));

/**
 * Pemilih kategori dropup khusus peran Teknisi (installer).
 * Disembunyikan sepenuhnya untuk Dispatch dan Superadmin.
 */
export function ChatCategoryPicker({
  woId,
  selected,
  disabled = false,
  showHint = false,
  theme = 'light',
  onSelect,
}: ChatCategoryPickerProps) {
  const isDark = theme === 'dark';

  return (
    <div className="flex items-center gap-2 min-w-0">
      <DropupSelect
        value={selected}
        options={CATEGORY_OPTIONS}
        placeholder="Kategori"
        menuTitle="Kategori Chat"
        disabled={disabled}
        resetKey={woId}
        ariaLabel="Pilih Kategori Chat"
        testId="chat-category-dropup"
        liveChatTheme={theme}
        onChange={(nextValue) => onSelect(nextValue as ChatMessageCategory)}
      />
      {showHint && !selected && (
        <p
          className={`text-[11px] font-semibold leading-tight truncate px-2 py-0.5 rounded-full ${
            isDark
              ? 'bg-amber-950/85 text-amber-200'
              : 'bg-amber-50/95 text-amber-900'
          }`}
        >
          Pilih kategori pesan sebelum mengirim.
        </p>
      )}
    </div>
  );
}
