import { useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface MorphingPageDotsProps {
  total: number;
  activeIndex: number;
  onChange: (page: number) => void;
  className?: string;
}

export function MorphingPageDots({
  total,
  activeIndex,
  onChange,
  className,
}: MorphingPageDotsProps) {
  const safeTotal = Math.max(0, Math.floor(total));
  const clampedIndex =
    safeTotal > 0 ? Math.min(Math.max(0, Math.floor(activeIndex)), safeTotal - 1) : 0;

  const selectPage = useCallback(
    (targetPage: number) => {
      if (safeTotal <= 1) return;
      const next = Math.min(Math.max(0, targetPage), safeTotal - 1);
      if (next !== clampedIndex) {
        onChange(next);
      }
    },
    [clampedIndex, onChange, safeTotal],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (safeTotal <= 1) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        selectPage(clampedIndex - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        selectPage(clampedIndex + 1);
      }
    },
    [clampedIndex, safeTotal, selectPage],
  );

  if (safeTotal <= 1) {
    return null;
  }

  const isFirst = clampedIndex <= 0;
  const isLast = clampedIndex >= safeTotal - 1;

  return (
    <div
      role="navigation"
      aria-label="Paginação"
      onKeyDown={handleKeyDown}
      className={[
        'flex items-center justify-center gap-5 py-4 select-none',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <button
        type="button"
        onClick={() => selectPage(clampedIndex - 1)}
        disabled={isFirst}
        aria-label="Página anterior"
        className="flex size-8 items-center justify-center rounded-full border border-line bg-surface/80 text-pale-slate transition-all hover:bg-gunmetal hover:text-white disabled:pointer-events-none disabled:opacity-30"
      >
        <ChevronLeft className="size-4" />
      </button>

      <div
        role="tablist"
        aria-label="Páginas"
        className="flex items-center gap-2.5"
      >
        {Array.from({ length: safeTotal }).map((_, idx) => {
          const isActive = idx === clampedIndex;

          return (
            <button
              key={idx}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={`Ir para página ${idx + 1} de ${safeTotal}`}
              onClick={() => selectPage(idx)}
              className="relative flex items-center justify-center focus:outline-none"
            >
              <motion.span
                className={[
                  'relative block h-2.5 rounded-full',
                  isActive ? 'bg-white' : 'bg-white/25 hover:bg-white/45',
                ].join(' ')}
                animate={{
                  width: isActive ? 26 : 10,
                  height: 10,
                }}
                transition={{
                  type: 'spring',
                  stiffness: 320,
                  damping: 26,
                }}
              >
                <AnimatePresence>
                  {isActive && (
                    <motion.span
                      key="morph-ripple"
                      className="pointer-events-none absolute inset-0 rounded-full bg-white/35"
                      initial={{ scale: 0.85, opacity: 0.65 }}
                      animate={{ scale: 1.55, opacity: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.55, ease: 'easeOut' }}
                    />
                  )}
                </AnimatePresence>
              </motion.span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => selectPage(clampedIndex + 1)}
        disabled={isLast}
        aria-label="Próxima página"
        className="flex size-8 items-center justify-center rounded-full border border-line bg-surface/80 text-pale-slate transition-all hover:bg-gunmetal hover:text-white disabled:pointer-events-none disabled:opacity-30"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}

export default MorphingPageDots;