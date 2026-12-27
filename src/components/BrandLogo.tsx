import symbolDarkPng from '../assets/brand/bitbass-2d-symbol.png';
import symbolLightPng from '../assets/brand/bitbass-2d-symbol-light.png';
import lockup2dPng from '../assets/brand/bitbass-2d-lockup.png';
import appIconDarkPng from '../assets/brand/bitbass-app-icon-dark.png';
import appIconLightPng from '../assets/brand/bitbass-app-icon-light.png';
import neonHeroPng from '../assets/brand/bitbass-neon-ref.png';

export const BITBASS_ASSETS = {
  symbolDark: symbolDarkPng,
  symbolLight: symbolLightPng,
  lockup2d: lockup2dPng,
  appIconDark: appIconDarkPng,
  appIconLight: appIconLightPng,
  neonRef: neonHeroPng,
} as const;

interface BrandLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandLogo({ compact = false, size = 'md', className = '' }: BrandLogoProps) {
  const iconDims =
    size === 'sm'
      ? 'h-7 w-auto'
      : size === 'lg'
        ? 'h-10 w-auto'
        : 'h-8 sm:h-9 w-auto';

  const textSize =
    size === 'sm'
      ? 'text-base'
      : size === 'lg'
        ? 'text-2xl'
        : 'text-lg sm:text-[21px]';

  return (
    <span className={`inline-flex items-center gap-1.5 select-none whitespace-nowrap shrink-0 ${className}`}>
      <img
        src={symbolDarkPng}
        alt="bitBasS"
        className={`hidden dark:block object-contain shrink-0 ${iconDims}`}
      />
      <img
        src={symbolLightPng}
        alt="bitBasS"
        className={`block dark:hidden object-contain shrink-0 ${iconDims}`}
      />
      {!compact && (
        <span className={`font-display font-bold tracking-tight leading-none ${textSize}`}>
          <span className="text-zinc-950 dark:text-white">bit</span>
          <span className="text-bitbass-gradient">BasS</span>
        </span>
      )}
    </span>
  );
}
