import { useEffect, useState } from 'react';
import { HERO_STUDIO_IMAGE } from '../data/studioMixes';

interface AmbientBackdropProps {
  artwork?: string;
  secondaryArtwork?: string;
  isPlaying: boolean;
}

export function AmbientBackdrop({ artwork, secondaryArtwork, isPlaying }: AmbientBackdropProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [secFailed, setSecFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [artwork]);

  useEffect(() => {
    setSecFailed(false);
  }, [secondaryArtwork]);

  const activeSrc = artwork && !imgFailed ? artwork : HERO_STUDIO_IMAGE;
  const hasPrimaryArt = Boolean(artwork && !imgFailed);
  const secSrc =
    secondaryArtwork && !secFailed && secondaryArtwork !== activeSrc
      ? secondaryArtwork
      : activeSrc;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
    >
      {/* Primary full-bleed blurred artist / track artwork */}
      <img
        key={activeSrc}
        src={activeSrc}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => {
          if (artwork && !imgFailed) setImgFailed(true);
        }}
        className={`absolute inset-0 w-full h-full object-cover transition-all duration-1000 ease-out ${
          hasPrimaryArt
            ? isPlaying
              ? 'scale-[1.08] blur-[12px] saturate-[1.35] brightness-100 dark:brightness-[0.76] opacity-95'
              : 'scale-[1.06] blur-[14px] saturate-[1.25] brightness-100 dark:brightness-[0.68] opacity-90'
            : 'scale-105 blur-[22px] saturate-110 brightness-100 dark:brightness-[0.46] opacity-50 dark:opacity-65'
        }`}
      />

      {/* Secondary chromatic artwork bloom layer (blends album & artist art when both exist) */}
      {hasPrimaryArt && (
        <img
          key={`bloom_${secSrc}`}
          src={secSrc}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setSecFailed(true)}
          className="absolute inset-0 w-full h-full object-cover scale-125 rotate-4 blur-[32px] saturate-140 opacity-35 dark:opacity-30 mix-blend-soft-light dark:mix-blend-screen transition-opacity duration-1000"
        />
      )}

      {/* Stylized bitBasS purple / electric-blue / cyan ambient glow */}
      <div
        className="absolute inset-0 transition-opacity duration-700"
        style={{
          background:
            'radial-gradient(ellipse 65% 55% at 20% 15%, rgba(147, 51, 234, 0.20) 0%, transparent 65%), radial-gradient(ellipse 70% 55% at 85% 22%, rgba(0, 229, 255, 0.14) 0%, transparent 65%)',
        }}
      />

      {/* Contrast-preserving translucent veil keeping deep black / ultra-dark navy primary ground */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#F4F6FB]/58 via-[#EFF3FA]/64 to-[#E7EDF7]/76 dark:from-[#03050D]/58 dark:via-[#050816]/66 dark:to-[#02030A]/82" />

      {/* Subtle edge vignette */}
      <div
        className="absolute inset-0 opacity-35 dark:opacity-70"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, transparent 45%, rgba(2, 4, 12, 0.42) 100%)',
        }}
      />

      {/* Fine mastering-console film grain */}
      <div
        className="absolute inset-0 opacity-[0.025] dark:opacity-[0.035]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}
