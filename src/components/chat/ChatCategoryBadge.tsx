import { CHAT_CATEGORY_META, normalizeChatCategory } from '../../lib/chatCategories';

interface ChatCategoryBadgeProps {
  category: string | null | undefined;
  isSelf: boolean;
}

/**
 * Badge kategori pesan khusus bubble LiveChat.
 * Menggunakan latar solid muda, teks gelap kontras tinggi (>= 7:1), titik warna
 * konsisten dengan tombol Kategori, tanpa transparansi/glow/text-shadow.
 */
export function ChatCategoryBadge({ category }: ChatCategoryBadgeProps) {
  const normalized = normalizeChatCategory(category);
  if (!normalized) return null;
  const meta = CHAT_CATEGORY_META[normalized];

  return (
    <div className="mb-1.5">
      <span
        data-category={normalized}
        className={`chat-cat-badge ${meta.badgeClassName}`}
      >
        <span className="chat-cat-badge-dot" aria-hidden="true" />
        <span>{meta.label}</span>
      </span>
    </div>
  );
}
