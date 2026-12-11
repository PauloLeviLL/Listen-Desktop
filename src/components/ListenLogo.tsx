import { cn } from '../lib/utils.ts';

export interface ListenLogoProps {
  className?: string;
  showWordmark?: boolean;
}

export function ListenLogo({
  className = 'h-10 w-auto',
  showWordmark = false,
}: ListenLogoProps) {
  return (
    <span className="inline-flex items-center gap-3 select-none">
      <img
        src="/listen-logo.png"
        alt="Listen Logo"
        className={cn(className, 'shrink-0 object-contain max-h-11 transition-transform duration-200')}
      />
      {showWordmark && (
        <span className="hidden text-base font-bold tracking-tight text-white sm:inline font-sans mt-0.5">
          Listen
        </span>
      )}
    </span>
  );
}