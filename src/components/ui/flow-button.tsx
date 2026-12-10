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
  sm: 'h-8 px-3.5 text-xs',
  md: 'h-9 px-5 text-xs',
  lg: 'h-11 px-7 text-sm',
};

const ARROW_PADDING_CLASSES: Record<FlowButtonSize, string> = {
  sm: 'px-8',
  md: 'px-9',
  lg: 'px-11',
};

interface FlowVariantStyle {
  button: string;
  arrow: string;
  circle: string;
  textHover: string;
}

const VARIANT_STYLES: Record<FlowButtonVariant, FlowVariantStyle> = {
  primary: {
    button:
      'border border-white bg-white text-[#111111] [@media(hover:hover)]:hover:border-[#111111] [@media(hover:hover)]:hover:bg-[#111111]',
    arrow: 'stroke-[#111111] [@media(hover:hover)]:group-hover:stroke-white',
    circle: 'bg-[#111111]',
    textHover: '[@media(hover:hover)]:group-hover:text-white',
  },
  secondary: {
    button:
      'border border-white/20 bg-surface text-white [@media(hover:hover)]:hover:border-white [@media(hover:hover)]:hover:bg-white',
    arrow: 'stroke-white [@media(hover:hover)]:group-hover:stroke-[#111111]',
    circle: 'bg-white',
    textHover: '[@media(hover:hover)]:group-hover:text-[#111111]',
  },
  outline: {
    button:
      'border border-white/30 bg-transparent text-white [@media(hover:hover)]:hover:border-white [@media(hover:hover)]:hover:bg-white',
    arrow: 'stroke-white [@media(hover:hover)]:group-hover:stroke-[#111111]',
    circle: 'bg-white',
    textHover: '[@media(hover:hover)]:group-hover:text-[#111111]',
  },
  ghost: {
    button:
      'border border-transparent bg-transparent text-zinc-300 [@media(hover:hover)]:hover:border-white/10',
    arrow: 'stroke-zinc-300 [@media(hover:hover)]:group-hover:stroke-white',
    circle: 'bg-white/[0.12]',
    textHover: '[@media(hover:hover)]:group-hover:text-white',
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
  const style = VARIANT_STYLES[variant];
  const showArrows = withArrow && !loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        'group relative inline-flex shrink-0 flex-nowrap items-center justify-center overflow-hidden rounded-full font-semibold whitespace-nowrap select-none',
        'transition-[border-color,background-color,transform,opacity] duration-[300ms] ease-[cubic-bezier(0.23,1,0.32,1)]',
        'active:scale-[0.96]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70',
        'disabled:pointer-events-none disabled:opacity-40',
        'motion-reduce:transition-none motion-reduce:active:scale-100',
        SIZE_CLASSES[size],
        showArrows && ARROW_PADDING_CLASSES[size],
        style.button,
        className,
      )}
      {...props}
    >
      {showArrows && (
        <ArrowRight
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute -left-5 z-[9] size-3.5 shrink-0 fill-none opacity-0',
            'transition-[left,opacity,stroke] duration-[800ms] ease-[cubic-bezier(0.34,1.56,0.64,1)]',
            '[@media(hover:hover)]:group-hover:left-3 [@media(hover:hover)]:group-hover:opacity-100',
            'motion-reduce:hidden',
            style.arrow,
          )}
        />
      )}

      <span
        className={cn(
          'relative z-[1] inline-flex shrink-0 flex-nowrap items-center justify-center gap-1.5 whitespace-nowrap leading-none',
          'transition-[transform,color] duration-[800ms] ease-out',
          showArrows &&
            '-translate-x-1.5 [@media(hover:hover)]:group-hover:translate-x-1.5',
          'motion-reduce:translate-x-0 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0',
          style.textHover,
        )}
      >
        {loading && (
          <Loader2 className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
        )}
        <span className="inline-flex shrink-0 flex-nowrap items-center gap-1.5 whitespace-nowrap">
          {label}
        </span>
      </span>

      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute top-1/2 left-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-0',
          'transition-[width,height,opacity] duration-[800ms] ease-[cubic-bezier(0.19,1,0.22,1)]',
          '[@media(hover:hover)]:group-hover:h-[460px] [@media(hover:hover)]:group-hover:w-[460px] [@media(hover:hover)]:group-hover:opacity-100',
          'motion-reduce:hidden',
          style.circle,
        )}
      />

      {showArrows && (
        <ArrowRight
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute right-3 z-[9] size-3.5 shrink-0 fill-none opacity-100',
            'transition-[right,opacity,stroke] duration-[800ms] ease-[cubic-bezier(0.34,1.56,0.64,1)]',
            '[@media(hover:hover)]:group-hover:-right-5 [@media(hover:hover)]:group-hover:opacity-0',
            'motion-reduce:hidden',
            style.arrow,
          )}
        />
      )}
    </button>
  );
}