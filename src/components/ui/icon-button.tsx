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
  sm: 'size-7',
  md: 'size-8',
  lg: 'size-9',
};

const ICON_VARIANTS: Record<IconButtonVariant, string> = {
  ghost:
    'bg-transparent text-zinc-400 hover:bg-white/[0.07] hover:text-white active:scale-95',
  surface:
    'border border-white/10 bg-[#141417] text-zinc-200 hover:border-white/20 hover:bg-[#1e1e24] hover:text-white active:scale-95',
  solid:
    'bg-white text-black hover:bg-zinc-200 active:scale-95',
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
        'transition-[background-color,border-color,color,transform,opacity] duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60',
        'disabled:pointer-events-none disabled:opacity-35',
        'motion-reduce:transition-none motion-reduce:active:scale-100',
        ICON_SIZES[size],
        ICON_VARIANTS[variant],
        active && variant !== 'solid' && 'bg-white/12 text-white',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}