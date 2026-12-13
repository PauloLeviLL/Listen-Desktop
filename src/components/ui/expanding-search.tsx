import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Search, X } from 'lucide-react';
import { cn } from '../../lib/utils';

interface ExpandingSearchProps {
  value: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
  onClear: () => void;
  label?: string;
  placeholder?: string;
  width?: string;
  shortcut?: string;
  onSearch?: (value: string) => void;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}

export function ExpandingSearch({
  value,
  inputRef,
  onChange,
  onClear,
  label = 'Abrir busca',
  placeholder = 'O que voc� quer ouvir?',
  width = 'min(560px, 100%)',
  shortcut = '/',
  onSearch,
  onOpenChange,
  className,
}: ExpandingSearchProps) {
  const [internalOpen, setInternalOpen] = useState(Boolean(value));
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);

  const isOpen = internalOpen || Boolean(value.trim());

  const setOpen = useCallback(
    (open: boolean) => {
      setInternalOpen(open);
      onOpenChange?.(open);
    },
    [onOpenChange],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (
        event.key === shortcut &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !isTyping
      ) {
        event.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
      }

      if (event.key === 'Escape' && isOpen) {
        if (value) {
          onClear();
        } else {
          setOpen(false);
          inputRef.current?.blur();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shortcut, isOpen, value, onClear, inputRef, setOpen]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const container = containerRef.current;
      if (!container) return;
      if (container.contains(event.target as Node)) return;
      if (value.trim()) return;
      setOpen(false);
      inputRef.current?.blur();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [value, setOpen, inputRef]);

  return (
    <motion.div
      ref={containerRef}
      animate={{
        width: isOpen ? width : 44,
      }}
      transition={{
        duration: prefersReducedMotion ? 0 : 0.32,
        ease: [0.22, 1, 0.36, 1],
      }}
      className={cn(
        'relative flex h-11 shrink-0 items-center overflow-hidden rounded-full',
        'border border-white/10 bg-surface',
        'transition-colors focus-within:border-white/30',
        className,
      )}
    >
      <button
        type="button"
        aria-label={label}
        onClick={() => {
          setOpen(true);
          inputRef.current?.focus();
        }}
        className="flex size-11 shrink-0 items-center justify-center text-zinc-400 transition-colors hover:text-white"
      >
        <Search className="size-4.5" />
      </button>

      <input
        ref={inputRef}
        type="text"
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            onSearch?.(value.trim());
          }
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        tabIndex={isOpen ? 0 : -1}
        className={cn(
          'h-full min-w-0 flex-1 bg-transparent pr-2',
          'text-sm text-white placeholder-zinc-500 outline-none',
          'transition-opacity',
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      />

      {isOpen && (
        <div className="flex shrink-0 items-center gap-2 pr-3">
          {value ? (
            <button
              type="button"
              aria-label="Limpar busca"
              onClick={onClear}
              className="flex size-7 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="size-4" />
            </button>
          ) : (
            <kbd className="hidden rounded border border-white/10 bg-black/40 px-2 py-0.5 text-2xs font-medium text-zinc-400 md:inline">
              /
            </kbd>
          )}
        </div>
      )}
    </motion.div>
  );
}

