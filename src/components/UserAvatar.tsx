import React, { useState } from 'react';
import type { AvatarTone } from '../types/idea';

export const AVATAR_TONE_OPTIONS: {
  id: AvatarTone;
  label: string;
  className: string;
}[] = [
  {
    id: 'indigo',
    label: 'Indigo Aman',
    className: 'bg-brand text-brand-fg border-brand',
  },
  {
    id: 'mint',
    label: 'Mint Lintas',
    className: 'bg-accent text-accent-fg border-accent',
  },
  {
    id: 'slate',
    label: 'Slate',
    className: 'bg-ink-muted text-canvas border-ink-muted',
  },
  {
    id: 'subtle',
    label: 'Es Lembut',
    className: 'bg-subtle text-ink border-line-strong',
  },
  {
    id: 'success',
    label: 'Hijau Tenang',
    className: 'bg-success text-danger-fg border-success',
  },
];

interface UserAvatarProps {
  email?: string | null;
  avatarUrl?: string | null;
  tone?: AvatarTone;
  size?: 'sm' | 'md';
  isActive?: boolean;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  email,
  avatarUrl,
  tone = 'indigo',
  size = 'sm',
  isActive = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (email?.trim().charAt(0) || 'A').toUpperCase();
  const sizeClass = size === 'md' ? 'w-10 h-10 text-sm' : 'w-8 h-8 text-xs';
  const toneOption = AVATAR_TONE_OPTIONS.find((item) => item.id === tone) ?? AVATAR_TONE_OPTIONS[0];
  const ringClass = isActive ? 'ring-2 ring-brand ring-offset-2 ring-offset-canvas' : '';

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={email ? `Foto profil ${email}` : 'Foto profil'}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} ${ringClass} rounded-full object-cover border border-line shrink-0`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} ${toneOption.className} ${ringClass} rounded-full flex items-center justify-center font-display font-bold border transition-all shrink-0 select-none`}
    >
      {initial}
    </span>
  );
};

