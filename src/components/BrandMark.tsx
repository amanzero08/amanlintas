import React from 'react';

interface BrandMarkProps {
  className?: string;
  variant?: 'auto' | 'indigo' | 'mint';
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  className = 'w-7 h-7',
  variant = 'auto',
}) => {
  const bgColor =
    variant === 'mint'
      ? 'var(--al-mint)'
      : variant === 'indigo'
        ? 'var(--al-indigo)'
        : 'var(--al-mark-bg)';

  const fgColor =
    variant === 'mint'
      ? 'var(--al-indigo)'
      : variant === 'indigo'
        ? 'var(--al-mint)'
        : 'var(--al-mark-fg)';

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role={variant === 'auto' ? undefined : 'img'}
      aria-label={variant === 'auto' ? undefined : 'Logo Amanlintas'}
      aria-hidden={variant === 'auto' ? true : undefined}
    >
      <rect x="0" y="0" width="64" height="64" rx="16" fill={bgColor} />
      <path
        d="M16 46 C26 46 34 38 40 26"
        fill="none"
        stroke={fgColor}
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <circle cx="44" cy="19" r="5" fill={fgColor} />
    </svg>
  );
};

interface BrandWordmarkProps {
  className?: string;
}

export const BrandWordmark: React.FC<BrandWordmarkProps> = ({
  className = 'text-base sm:text-lg',
}) => (
  <span className={`font-display font-bold tracking-tight leading-tight ${className}`}>
    <span className="text-ink">Aman</span>
    <span className="text-ink-muted dark:text-accent">lintas</span>
  </span>
);
