import { useCallback, useEffect, useRef, useState, type RefCallback } from "react";

type UseInViewOptions = IntersectionObserverInit;

export function useInView<T extends HTMLElement = HTMLElement>(
  options?: UseInViewOptions,
): [RefCallback<T>, boolean] {
  const [inView, setInView] = useState(true);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const nodeRef = useRef<T | null>(null);

  const root = options?.root ?? null;
  const rootMargin = options?.rootMargin ?? "0px";
  const threshold = options?.threshold ?? 0;

  const attachObserver = useCallback(
    (node: T | null) => {
      observerRef.current?.disconnect();

      if (!node || typeof IntersectionObserver === "undefined") {
        setInView(true);
        return;
      }

      const observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            setInView(entry.isIntersecting);
          }
        },
        { root, rootMargin, threshold },
      );

      observer.observe(node);
      observerRef.current = observer;
    },
    [root, rootMargin, threshold],
  );

  useEffect(() => {
    attachObserver(nodeRef.current);
    return () => {
      observerRef.current?.disconnect();
    };
  }, [attachObserver]);

  const ref: RefCallback<T> = useCallback(
    (node) => {
      nodeRef.current = node;
      attachObserver(node);
    },
    [attachObserver],
  );

  return [ref, inView];
}