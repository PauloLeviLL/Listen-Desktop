import { cn } from '../lib/utils.ts';

export interface ListenLogoProps {
  className?: string;
  showWordmark?: boolean;
}

export function ListenLogo({
  className = 'size-7',
  showWordmark = false,
}: ListenLogoProps) {
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <img
        src="/listen-logo.png"
        alt="Listen"
        className={cn(className, 'shrink-0 object-contain')}
      />
      {showWordmark && (
        <span className="hidden text-sm font-bold tracking-tight text-white sm:inline">
          Listen
        </span>
      )}
    </span>
  );
}