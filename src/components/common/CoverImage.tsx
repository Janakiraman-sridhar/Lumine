import { useMemo, useState, useEffect } from 'react';
import { BookOpen } from 'lucide-react';

interface CoverImageProps {
  coverBlob?: Blob;
  coverUrl?: string;
  alt: string;
  className?: string;
  /** Optional placeholder when no cover or image fails to load */
  placeholderClassName?: string;
}

export default function CoverImage({ coverBlob, coverUrl, alt, className, placeholderClassName }: CoverImageProps) {
  const src = useMemo(() => {
    if (coverBlob) {
      try { return URL.createObjectURL(coverBlob); } catch { /* blob detached */ }
    }
    return coverUrl || null;
  }, [coverBlob, coverUrl]);

  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    setLoadError(false);
  }, [src]);

  if (!src || loadError) {
    return (
      <div
        className={placeholderClassName ?? undefined}
        style={placeholderClassName ? undefined : { display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-bg-warm)', color: 'var(--color-text-tertiary)', width: '100%', height: '100%', minHeight: 60 }}
        aria-hidden
      >
        <BookOpen size={placeholderClassName ? 24 : 20} strokeWidth={1.5} />
      </div>
    );
  }

  return <img src={src} alt={alt} className={className} onError={() => setLoadError(true)} />;
}
