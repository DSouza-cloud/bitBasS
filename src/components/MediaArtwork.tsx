import { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';

interface MediaArtworkProps {
  src?: string;
  alt: string;
  className?: string;
  rounded?: string;
  iconSize?: number;
}

export function MediaArtwork({
  src,
  alt,
  className = 'w-12 h-12',
  rounded = 'rounded-lg',
  iconSize = 20,
}: MediaArtworkProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${className} ${rounded} shrink-0 flex items-center justify-center bg-zinc-200 dark:bg-zinc-800/90 border border-zinc-300/70 dark:border-zinc-700/70 text-zinc-500 dark:text-zinc-400 select-none overflow-hidden`}
        aria-label={alt}
      >
        <Disc3 size={iconSize} strokeWidth={1.6} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${className} ${rounded} shrink-0 object-cover bg-zinc-200 dark:bg-zinc-800 select-none`}
    />
  );
}
