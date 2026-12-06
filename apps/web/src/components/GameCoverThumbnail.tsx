import React, { useState, useEffect } from 'react';
import { getPlatformBadgeStyle } from '../utils/badges.js';

interface GameCoverThumbnailProps {
  gameId?: number | null;
  itemCategory?: string | null;
  itemId?: number | null;
  title: string;
  coverUrl?: string | null;
  platformAbbreviation?: string | null;
  size?: 'sm' | 'md' | 'lg';
  shape?: 'portrait' | 'square';
  directUrl?: boolean;
  onClickZoom?: (url: string, title: string) => void;
}

export const GameCoverThumbnail: React.FC<GameCoverThumbnailProps> = ({
  gameId,
  itemCategory,
  itemId,
  title,
  coverUrl,
  platformAbbreviation,
  size = 'sm',
  shape = 'portrait',
  directUrl = false,
  onClickZoom,
}) => {
  const [useDirectFallback, setUseDirectFallback] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  // Reset error & fallback state immediately whenever coverUrl changes
  useEffect(() => {
    setUseDirectFallback(false);
    setImgFailed(false);
  }, [coverUrl]);

  const sizeClasses =
    shape === 'square'
      ? size === 'lg'
        ? 'h-24 w-24 rounded-xl'
        : size === 'md'
        ? 'h-20 w-20 rounded-lg'
        : 'h-12 w-12 rounded-md'
      : size === 'lg'
      ? 'h-24 w-18 rounded-xl'
      : size === 'md'
      ? 'h-20 w-14 rounded-lg'
      : 'h-12 w-9 rounded-md';

  const trimmedUrl = coverUrl?.trim() ?? '';

  const resolvedSrc =
    trimmedUrl && !imgFailed
      ? directUrl || useDirectFallback || trimmedUrl.startsWith('/api/') || trimmedUrl.startsWith('data:')
        ? trimmedUrl
        : itemCategory && itemId && itemId > 0
        ? `/api/v1/covers/item/${itemCategory}/${itemId}?u=${encodeURIComponent(trimmedUrl)}`
        : gameId
        ? `/api/v1/covers/game/${gameId}?u=${encodeURIComponent(trimmedUrl)}`
        : trimmedUrl
      : null;

  const initials = title
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  if (resolvedSrc) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (onClickZoom) onClickZoom(resolvedSrc || trimmedUrl, title);
        }}
        title={title}
        className={`group relative shrink-0 overflow-hidden border border-slate-700/80 bg-slate-900 shadow-sm transition hover:scale-105 hover:border-indigo-400 ${sizeClasses}`}
      >
        <img
          key={resolvedSrc}
          src={resolvedSrc}
          alt={title}
          loading="lazy"
          decoding="async"
          onError={() => {
            if (!directUrl && !useDirectFallback && !trimmedUrl.startsWith('/api/')) {
              setUseDirectFallback(true);
            } else {
              setImgFailed(true);
            }
          }}
          className="h-full w-full object-cover"
        />
      </button>
    );
  }

  const platStyle = getPlatformBadgeStyle(platformAbbreviation);

  return (
    <div
      style={platStyle}
      title={title}
      className={`flex shrink-0 flex-col items-center justify-between overflow-hidden border p-1 text-center select-none shadow-xs ${sizeClasses}`}
    >
      <span className="w-full truncate rounded bg-black/35 px-0.5 font-mono text-[8px] font-bold leading-tight">
        {platformAbbreviation ?? 'GAME'}
      </span>
      <span className="font-bold text-[11px] leading-none opacity-90">
        {initials || 'GV'}
      </span>
      <span className="h-0.5 w-4 rounded-full bg-white/30" />
    </div>
  );
};
