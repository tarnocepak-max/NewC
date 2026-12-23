import { useCallback, useEffect, useState } from 'react';
import { ImageOff, RefreshCw } from 'lucide-react';
import { getChatAttachmentSignedUrl } from '../../lib/chatAttachments';
import type { ChatMessageAttachment } from '../../types/app';

interface AttachmentTileProps {
  attachment: ChatMessageAttachment;
  isSingle: boolean;
  onOpen: (url: string) => void;
}

function isDirectPreviewUrl(path: string): boolean {
  return path.startsWith('blob:');
}

function AttachmentTile({ attachment, isSingle, onOpen }: AttachmentTileProps) {
  const isBlob = isDirectPreviewUrl(attachment.path);
  const [url, setUrl] = useState<string | null>(isBlob ? attachment.path : null);
  const [loading, setLoading] = useState(!isBlob);
  const [failed, setFailed] = useState(false);

  const loadUrl = useCallback(
    async (forceRefresh = false) => {
      if (isDirectPreviewUrl(attachment.path)) {
        setUrl(attachment.path);
        setLoading(false);
        setFailed(false);
        return;
      }
      setLoading(true);
      setFailed(false);
      const signed = await getChatAttachmentSignedUrl(attachment.path, { forceRefresh });
      if (signed) {
        setUrl(signed);
        setFailed(false);
      } else {
        setUrl(null);
        setFailed(true);
      }
      setLoading(false);
    },
    [attachment.path],
  );

  useEffect(() => {
    let cancelled = false;
    if (isDirectPreviewUrl(attachment.path)) {
      setUrl(attachment.path);
      setLoading(false);
      setFailed(false);
      return;
    }
    setLoading(true);
    setFailed(false);
    void getChatAttachmentSignedUrl(attachment.path).then((signed) => {
      if (cancelled) return;
      if (signed) {
        setUrl(signed);
        setFailed(false);
      } else {
        setUrl(null);
        setFailed(true);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [attachment.path]);

  const sizeClass = isSingle ? 'aspect-[4/3] w-full max-w-[280px]' : 'aspect-square w-full';

  if (loading) {
    return (
      <div
        className={`${sizeClass} rounded-xl bg-white/10 animate-pulse`}
        aria-label="Memuat foto lampiran"
      />
    );
  }

  if (failed || !url) {
    return (
      <div
        className={`${sizeClass} rounded-xl border border-white/15 bg-slate-900/50 flex flex-col items-center justify-center gap-1.5 p-2 text-center text-slate-200`}
      >
        <ImageOff className="w-4 h-4 text-slate-300" strokeWidth={1.8} />
        <span className="text-[10.5px] leading-tight">Foto gagal dimuat</span>
        <button
          type="button"
          onClick={() => void loadUrl(true)}
          className="inline-flex items-center gap-1 text-[10.5px] font-medium text-sky-300 hover:underline cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" strokeWidth={2} />
          <span>Muat ulang</span>
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(url)}
      aria-label={`Buka foto ${attachment.fileName || 'lampiran'}`}
      className={`group relative block ${sizeClass} overflow-hidden rounded-xl bg-slate-900/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300`}
    >
      <img
        src={url}
        alt={attachment.fileName || 'Foto lampiran LiveChat'}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
      />
    </button>
  );
}

interface ChatAttachmentGridProps {
  attachments: ChatMessageAttachment[];
  hasBody: boolean;
  onPreview: (attachments: ChatMessageAttachment[], index: number, resolvedUrl?: string) => void;
}

export function ChatAttachmentGrid({ attachments, hasBody, onPreview }: ChatAttachmentGridProps) {
  if (!attachments || attachments.length === 0) return null;
  const isSingle = attachments.length === 1;

  return (
    <div
      className={`${hasBody ? 'mb-2' : ''} ${
        isSingle ? 'flex' : 'grid grid-cols-2 gap-1.5 min-w-[200px] sm:min-w-[240px]'
      }`}
    >
      {attachments.map((att, idx) => (
        <AttachmentTile
          key={`${att.path}-${idx}`}
          attachment={att}
          isSingle={isSingle}
          onOpen={(resolvedUrl) => onPreview(attachments, idx, resolvedUrl)}
        />
      ))}
    </div>
  );
}
