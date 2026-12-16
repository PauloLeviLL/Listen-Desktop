import { useState } from 'react';
import { getAvatarImageFallbackUrl, getAvatarImageUrl } from '../../utils/avatarUrl.ts';

export interface AvatarGroupItem {
  id: string;
  username: string;
  src?: string | null;
  alt: string;
  label?: string;
}

export interface AvatarGroupProps {
  avatars: AvatarGroupItem[];
  totalCount?: number;
  maxVisible?: number;
  size?: number;
  overlap?: number;
  textTone?: 'white' | 'muted';
  onAvatarClick: (username: string) => void;
}

function getUniqueAvatarGroupItems(avatars: AvatarGroupItem[]): AvatarGroupItem[] {
  const seen = new Set<string>();
  return avatars.filter((avatar) => {
    const key = avatar.username.trim().toLowerCase() || avatar.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function getInitials(label: string): string {
  return label.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? '').join('').toUpperCase() || 'U';
}

function AvatarImage({ avatar }: { avatar: AvatarGroupItem }) {
  const requestedUrl = getAvatarImageUrl(avatar.src);
  const fallbackUrl = getAvatarImageFallbackUrl(avatar.src, requestedUrl);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imageUrl = failedUrl === requestedUrl ? fallbackUrl : requestedUrl;
  const label = avatar.label || avatar.alt;

  if (!imageUrl || failedUrl === imageUrl) return <span aria-hidden="true">{getInitials(label)}</span>;

  return (
    <img
      src={imageUrl}
      alt=""
      width={40}
      height={40}
      className="size-full rounded-full object-cover"
      draggable={false}
      onError={() => setFailedUrl(imageUrl)}
    />
  );
}

export function AvatarGroup({
  avatars,
  totalCount,
  maxVisible = 3,
  size = 28,
  overlap = 8,
  textTone = 'muted',
  onAvatarClick,
}: AvatarGroupProps) {
  const uniqueAvatars = getUniqueAvatarGroupItems(avatars);
  const visibleAvatars = uniqueAvatars.slice(0, Math.max(0, maxVisible));
  const count = Math.max(uniqueAvatars.length, totalCount ?? uniqueAvatars.length);
  const extraCount = Math.max(0, count - visibleAvatars.length);

  return (
    <div className="flex min-w-0 items-center" role="group" aria-label="Pessoas que curtiram e você segue">
      <div className="flex min-w-0 items-center">
        {visibleAvatars.map((avatar, index) => {
          const label = avatar.label || avatar.alt;
          return (
            <button
              key={avatar.id || avatar.username}
              type="button"
              aria-label={`Abrir perfil público de @${avatar.username}`}
              title={label}
              onClick={() => onAvatarClick(avatar.username)}
              className={`group relative grid shrink-0 place-items-center rounded-full border-2 border-[#0d0d10] bg-[#202024] text-[9px] font-semibold ${textTone === 'white' ? 'text-white' : 'text-zinc-200'} transition-transform duration-150 hover:z-20 hover:-translate-y-0.5 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white motion-reduce:transform-none motion-reduce:transition-none`}
              style={{
                width: size,
                height: size,
                marginLeft: index === 0 ? 0 : -overlap,
                zIndex: visibleAvatars.length - index,
              }}
            >
              <AvatarImage avatar={avatar} />
              {label && (
                <span className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/10 bg-[#18181d] px-2 py-1 text-2xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none">
                  {label}
                </span>
              )}
            </button>
          );
        })}
        {extraCount > 0 && (
          <span
            role="img"
            aria-label={`${extraCount} pessoa${extraCount === 1 ? '' : 's'} a mais`}
            className={`relative grid shrink-0 place-items-center rounded-full border-2 border-[#0d0d10] bg-[#202024] text-[9px] font-semibold ${textTone === 'white' ? 'text-white' : 'text-zinc-300'}`}
            style={{
              width: size,
              height: size,
              marginLeft: visibleAvatars.length === 0 ? 0 : -overlap,
              fontSize: Math.max(8, size * 0.32),
            }}
          >
            +{extraCount}
          </span>
        )}
      </div>
    </div>
  );
}
