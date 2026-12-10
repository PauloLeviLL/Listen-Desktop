import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/utils.ts';

export type IconButtonSize = 'sm' | 'md' | 'lg';
export type IconButtonVariant = 'ghost' | 'surface' | 'solid';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  children: ReactNode;
  size?: IconButtonSize;
  variant?: IconButtonVariant;
  active?: boolean;
}

const ICON_SIZES: Record<IconButtonSize, string> = {
  sm: 'size-8',
  md: 'size-9',
  lg: 'size-10',
};

const ICON_VARIANTS: Record<IconButtonVariant, string> = {
  ghost:
    'bg-transparent text-zinc-400 hover:bg-white/[0.08] hover:text-white active:bg-white/[0.14]',
  surface:
    'border border-white/10 bg-surface text-zinc-200 hover:border-white/25 hover:bg-[#222228] hover:text-white active:bg-[#2a2a32]',
  solid:
    'bg-white text-black hover:bg-zinc-200 hover:text-black active:bg-zinc-300',
};

export function IconButton({
  label,
  children,
  size = 'md',
  variant = 'ghost',
  active = false,
  disabled = false,
  type = 'button',
  className,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={active || undefined}
      disabled={disabled}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full select-none',
        'transition-[background-color,border-color,color,opacity] duration-150 ease-out',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70',
        'disabled:pointer-events-none disabled:opacity-35',
        'motion-reduce:transition-none',
        ICON_SIZES[size],
        ICON_VARIANTS[variant],
        active && variant !== 'solid' && 'bg-white/[0.14] text-white',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}