import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils.ts';

export type FlowButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost';
export type FlowButtonSize = 'sm' | 'md' | 'lg';

export interface FlowButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  text?: string;
  children?: ReactNode;
  variant?: FlowButtonVariant;
  size?: FlowButtonSize;
  loading?: boolean;
  withArrow?: boolean;
}

const SIZE_CLASSES: Record<FlowButtonSize, string> = {
  sm: 'h-8 px-4 text-xs',
  md: 'h-9 px-5 text-xs',
  lg: 'h-10 px-6 text-sm',
};

const VARIANT_CLASSES: Record<FlowButtonVariant, string> = {
  primary:
    'border border-white bg-white text-black hover:border-zinc-200 hover:bg-zinc-200 hover:text-black active:bg-zinc-300',
  secondary:
    'border border-white/15 bg-surface text-white hover:border-white/30 hover:bg-[#222228] hover:text-white active:bg-[#2a2a32]',
  outline:
    'border border-white/25 bg-transparent text-white hover:border-white/50 hover:bg-white/[0.06] hover:text-white active:bg-white/[0.12]',
  ghost:
    'border border-transparent bg-transparent text-zinc-300 hover:bg-white/[0.08] hover:text-white active:bg-white/[0.14]',
};

export function FlowButton({
  text,
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  withArrow = false,
  type = 'button',
  className,
  ...props
}: FlowButtonProps) {
  const isDisabled = disabled || loading;
  const label = children ?? text ?? 'Continuar';

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        'group inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-semibold tracking-[0.04em] select-none',
        'transition-[background-color,border-color,color,opacity] duration-150 ease-out',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70',
        'disabled:pointer-events-none disabled:opacity-40',
        'motion-reduce:transition-none',
        SIZE_CLASSES[size],
        VARIANT_CLASSES[variant],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />}
      <span className="inline-flex items-center justify-center gap-2 whitespace-nowrap">
        {label}
      </span>
      {withArrow && !loading && (
        <ArrowRight
          aria-hidden="true"
          className="size-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
        />
      )}
    </button>
  );
}