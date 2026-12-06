import type { ReactNode } from 'react';

export interface IconButtonProps {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export function IconButton({
  label,
  children,
  onClick,
  active,
  disabled,
  size = 'sm',
  className = '',
}: IconButtonProps) {
  const sizeClass = size === 'md' ? 'size-10' : size === 'xs' ? 'size-7' : 'size-8';
  const tone = active ? 'text-white' : 'text-white/65 hover:text-white';

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`grid shrink-0 place-items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${sizeClass} ${tone} ${className}`}
    >
      {children}
    </button>
  );
}