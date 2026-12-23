import {
  CHAT_CATEGORY_META,
  CHAT_MESSAGE_CATEGORIES,
  type ChatMessageCategory,
} from '../../lib/chatCategories';
import { DropupSelect, type DropupSelectOption } from './DropupSelect';

interface ChatCategoryPickerProps {
  woId: string;
  selected: ChatMessageCategory | '';
  disabled?: boolean;
  showHint?: boolean;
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
  onSelect,
}: ChatCategoryPickerProps) {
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
        onChange={(nextValue) => onSelect(nextValue as ChatMessageCategory)}
      />
      {showHint && !selected && (
        <p className="text-[11px] font-medium text-amber-700 leading-tight truncate">
          Pilih kategori pesan sebelum mengirim.
        </p>
      )}
    </div>
  );
}
