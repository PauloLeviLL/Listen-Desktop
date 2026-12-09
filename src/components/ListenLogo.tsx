export interface ListenLogoProps {
  className?: string;
  showWordmark?: boolean;
}

export function ListenLogo({ className = 'size-7', showWordmark = false }: ListenLogoProps) {
  return (
    <span className="inline-flex items-center gap-2">
      <img
        src="/listen-logo.png"
        alt="Listen"
        className={`${className} shrink-0 rounded-full object-cover`}
      />
      {showWordmark && (
        <span className="hidden text-sm font-bold tracking-tight text-white sm:inline">
          Listen
        </span>
      )}
    </span>
  );
}