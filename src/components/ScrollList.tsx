"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "./ui";

/**
 * Kaydırmalı liste: ilk `visible` satır görünür, gerisine liste içinde kaydırarak inilir.
 * Yükseklik satırların gerçek boyuna göre ölçülür (satır yüksekliği değişse de tam `visible` satır sığar);
 * ölçülene kadar `fallback` yükseklik kullanılır. Daha az satır varsa kısıt yoktur.
 */
export function ScrollList({
  as: Tag = "ul",
  visible = 5,
  fallback = "20rem",
  className,
  children,
}: {
  as?: "ul" | "ol";
  visible?: number;
  fallback?: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLUListElement & HTMLOListElement>(null);
  const [maxHeight, setMaxHeight] = useState<string | undefined>(fallback);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const last = el.children[visible - 1] as HTMLElement | undefined;
      // Fazlası yoksa kısıt koyma; varsa `visible`. satırın alt kenarına kadar göster
      setMaxHeight(el.children.length > visible && last ? `${last.offsetTop + last.offsetHeight}px` : undefined);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [visible, children]);

  return (
    <Tag ref={ref} className={cx("relative overflow-y-auto overscroll-contain", className)} style={{ maxHeight }}>
      {children}
    </Tag>
  );
}
