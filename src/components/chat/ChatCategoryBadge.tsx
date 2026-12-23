import { CHAT_CATEGORY_META, normalizeChatCategory } from '../../lib/chatCategories';

interface ChatCategoryBadgeProps {
  category: string | null | undefined;
  isSelf: boolean;
}

/**
 * Badge kategori pesan. Sesuai konfirmasi Tahap 3, tampil untuk semua peran
 * (Superadmin, Dispatch, Leader, dan Teknisi) bila pesan memiliki kategori valid.
 */
export function ChatCategoryBadge({ category, isSelf }: ChatCategoryBadgeProps) {
  const normalized = normalizeChatCategory(category);
  if (!normalized) return null;
  const meta = CHAT_CATEGORY_META[normalized];

  return (
    <div className="mb-1.5">
      <span
        data-category={normalized}
        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold tracking-wide uppercase leading-none ${
          isSelf ? meta.badgeOnSelfClass : meta.badgeOnOtherClass
        }`}
      >
        {meta.label}
      </span>
    </div>
  );
}
