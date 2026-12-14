import { useState } from 'react';
import { Calendar, User } from 'lucide-react';
import { EventCategory } from '../types';

interface EventPosterProps {
  src?: string;
  title: string;
  category: EventCategory;
  className?: string;
}

export function EventPoster({ src, title, category, className = '' }: EventPosterProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`relative flex flex-col justify-between bg-gradient-to-br from-[#2E3D28] via-[#3A4D32] to-[#748759] p-5 text-[#E8E9DF] ${className}`}
      >
        <div className="flex items-center justify-between text-xs opacity-80">
          <span>{category}</span>
          <Calendar className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <p className="font-display text-lg font-semibold leading-snug line-clamp-2">
            {title}
          </p>
          <p className="mt-1 text-xs text-[#A9B887]">EVENT DROP</p>
        </div>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export function UserAvatar({ src, name, size = 'md' }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
        ? 'h-14 w-14 text-base'
        : size === 'xl'
          ? 'h-20 w-20 text-xl'
          : 'h-10 w-10 text-sm';

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  if (!src || failed) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-full bg-[#A9B887]/35 font-display font-semibold text-[#2E3D28] border border-[#2E3D28]/15 ${sizeClass}`}
        aria-label={name}
      >
        {initials || <User className="h-4 w-4" aria-hidden="true" />}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full object-cover border border-[#2E3D28]/15 ${sizeClass}`}
    />
  );
}
