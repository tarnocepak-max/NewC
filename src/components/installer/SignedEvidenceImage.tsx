import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { getEvidenceSignedUrl } from '../../lib/installerOps';

interface SignedEvidenceImageProps {
  storagePath?: string | null;
  blob?: Blob | null;
  alt: string;
  className?: string;
}

export function SignedEvidenceImage({
  storagePath,
  blob,
  alt,
  className = 'w-full h-36 object-cover',
}: SignedEvidenceImageProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setFailed(false);

    if (blob) {
      objectUrl = URL.createObjectURL(blob);
      setSrc(objectUrl);
      setLoading(false);
      return () => {
        active = false;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }

    if (!storagePath) {
      setSrc(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    void getEvidenceSignedUrl(storagePath).then((url) => {
      if (!active) return;
      if (url) {
        setSrc(url);
      } else {
        setFailed(true);
      }
      setLoading(false);
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [blob, storagePath]);

  if (loading) {
    return (
      <div className={`${className} bg-hover flex items-center justify-center text-[12px] text-ink-muted`}>
        Memuat foto...
      </div>
    );
  }

  if (failed || !src) {
    return (
      <div className={`${className} bg-hover flex flex-col items-center justify-center gap-1 text-ink-muted text-[12px]`}>
        <ImageOff className="w-4 h-4" strokeWidth={1.75} />
        <span>Foto belum tersedia</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
