import { CHAT_CATEGORY_META, normalizeChatCategory } from '../../lib/chatCategories';
import { Badge, type NeonBadgeVariant } from '../ui';

interface ChatCategoryBadgeProps {
  category: string | null | undefined;
  isSelf: boolean;
}

const CATEGORY_VARIANT: Record<string, NeonBadgeVariant> = {
  PROGRESS: 'neon-progress',
  KONFIRMASI: 'neon-success',
  PROVISIONING: 'neon-info',
  KENDALA: 'neon-danger',
};

/**
 * Badge kategori pesan. Sesuai konfirmasi Tahap 3, tampil untuk semua peran
 * (Superadmin, Dispatch, Leader, dan Teknisi) bila pesan memiliki kategori valid.
 */
export function ChatCategoryBadge({ category, isSelf }: ChatCategoryBadgeProps) {
  const normalized = normalizeChatCategory(category);
  if (!normalized) return null;
  const meta = CHAT_CATEGORY_META[normalized];
  const variant = CATEGORY_VARIANT[normalized] ?? 'neon-neutral';

  return (
    <div className="mb-1.5">
      <Badge
        data-category={normalized}
        variant={variant}
        size="compact"
        dot={normalized === 'PROGRESS'}
        onDark
        className={isSelf ? 'opacity-95' : ''}
      >
        {meta.label}
      </Badge>
    </div>
  );
}
