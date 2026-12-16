import type { FollowedTrackLikersResponse } from '../services/listenApi.ts';
import { formatFollowedTrackLikers } from '../services/listenApi.ts';
import { AvatarGroup } from './ui/avatar-group.tsx';

interface FollowedLikersIndicatorProps {
  data: FollowedTrackLikersResponse | null | undefined;
  onOpenUser: (username: string) => void;
  size?: number;
  maxVisible?: number;
  className?: string;
  textTone?: 'white' | 'muted';
}

export function FollowedLikersIndicator({
  data,
  onOpenUser,
  size = 28,
  maxVisible = 3,
  className = '',
  textTone = 'muted',
}: FollowedLikersIndicatorProps) {
  if (!data) return null;
  const accessibleLabel = formatFollowedTrackLikers(data);
  if (!accessibleLabel) return null;

  const avatars = data.users.map((user) => ({
    id: user.username,
    username: user.username,
    src: user.avatarUrl,
    alt: user.displayName || user.username,
    label: user.displayName || `@${user.username}`,
  }));

  return (
    <div
      className={`flex min-w-0 items-center gap-1.5 text-2xs ${textTone === 'white' ? 'text-white' : 'text-zinc-500'} ${className}`.trim()}
      title={accessibleLabel}
      aria-label={accessibleLabel}
    >
      <span className="shrink-0">Curtido por</span>
      <AvatarGroup
        avatars={avatars}
        totalCount={data.totalCount}
        maxVisible={maxVisible}
        size={size}
        overlap={size <= 20 ? 6 : 8}
        textTone={textTone}
        onAvatarClick={onOpenUser}
      />
    </div>
  );
}
