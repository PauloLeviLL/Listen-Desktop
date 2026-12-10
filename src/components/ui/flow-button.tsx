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
  sm: 'h-9 px-5 text-xs',
  md: 'h-10 px-6 text-xs',
  lg: 'h-11 px-8 text-sm',
};

const VARIANT_CLASSES: Record<
  FlowButtonVariant,
  {
    button: string;
    circle: string;
    arrow: string;
    hoverText: string;
  }
> = {
  primary: {
    button:
      'border border-white bg-white text-black hover:border-transparent hover:text-white',
    circle: 'bg-[#141417]',
    arrow: 'stroke-black group-hover:stroke-white',
    hoverText: 'group-hover:text-white',
  },
  secondary: {
    button:
      'border border-white/15 bg-[#141417] text-white hover:border-transparent hover:text-black',
    circle: 'bg-white',
    arrow: 'stroke-white group-hover:stroke-black',
    hoverText: 'group-hover:text-black',
  },
  outline: {
    button:
      'border border-white/25 bg-transparent text-white hover:border-transparent hover:text-black',
    circle: 'bg-white',
    arrow: 'stroke-white group-hover:stroke-black',
    hoverText: 'group-hover:text-black',
  },
  ghost: {
    button:
      'border border-transparent bg-transparent text-zinc-300 hover:border-white/10 hover:bg-white/[0.04] hover:text-white',
    circle: 'bg-white/[0.08]',
    arrow: 'stroke-current',
    hoverText: 'group-hover:text-white',
  },
};

export function FlowButton({
  text,
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  withArrow = true,
  type = 'button',
  className,
  ...props
}: FlowButtonProps) {
  const isDisabled = disabled || loading;
  const label = children ?? text ?? 'Continuar';
  const styles = VARIANT_CLASSES[variant];
  const useSweep = withArrow && variant !== 'ghost';

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        'group relative inline-flex items-center justify-center gap-1.5 overflow-hidden rounded-full font-semibold tracking-[0.06em] select-none',
        'transition-[border-radius,border-color,background-color,color,transform,opacity] duration-500 ease-[cubic-bezier(0.23,1,0.32,1)]',
        'hover:rounded-xl active:scale-[0.97]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60',
        'disabled:pointer-events-none disabled:opacity-45',
        'motion-reduce:transition-none motion-reduce:hover:rounded-full motion-reduce:active:scale-100',
        SIZE_CLASSES[size],
        styles.button,
        className,
      )}
      {...props}
    >
      {useSweep && (
        <ArrowRight
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute -left-6 z-10 size-4 fill-none',
            'transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
            'group-hover:left-3.5',
            'motion-reduce:transition-none motion-reduce:group-hover:-left-6',
            styles.arrow,
          )}
        />
      )}

      {useSweep && (
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute top-1/2 left-1/2 z-0 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-0',
            'transition-all duration-700 ease-[cubic-bezier(0.19,1,0.22,1)]',
            'group-hover:h-56 group-hover:w-56 group-hover:opacity-100',
            'motion-reduce:hidden',
            styles.circle,
          )}
        />
      )}

      <span
        className={cn(
          'relative z-10 inline-flex items-center justify-center gap-2 whitespace-nowrap',
          useSweep &&
            'transition-transform duration-500 ease-out group-hover:translate-x-2.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0',
          styles.hoverText,
        )}
      >
        {loading && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />}
        {label}
      </span>

      {useSweep && (
        <ArrowRight
          aria-hidden="true"
          className={cn(
            'pointer-events-none relative z-10 size-4 shrink-0 fill-none',
            'transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
            'group-hover:translate-x-6 group-hover:opacity-0',
            'motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:opacity-100',
            styles.arrow,
          )}
        />
      )}
    </button>
  );
}