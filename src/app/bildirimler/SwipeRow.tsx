"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { cx } from "@/components/ui";
import { dismissNotifications } from "@/lib/actions";

/** Bu kadar (px) kaydırınca bırakıldığında bildirim silinir */
const THRESHOLD = 90;

/** Satırı sağa veya sola kaydırarak silme (dokunmatik). Dikey kaydırma tarayıcıda kalır; farede × düğmesi kullanılır. */
export function SwipeRow({ ids, children }: { ids: string[]; children: ReactNode }) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();
  const start = useRef<{ x: number; y: number; width: number } | null>(null);
  /** Kaydırma sonrası bırakma, bağlantıya tıklama sayılmasın */
  const swiped = useRef(false);

  const end = (commit: boolean) => {
    const width = start.current?.width ?? 0;
    start.current = null;
    setDragging(false);
    if (!commit || Math.abs(dx) < THRESHOLD) return setDx(0);
    setDx(Math.sign(dx) * width);
    startTransition(async () => {
      try {
        await dismissNotifications(ids);
      } catch {
        setDx(0);
      }
    });
  };

  return (
    <div className={cx("relative overflow-hidden", pending && "pointer-events-none")}>
      {dx !== 0 && (
        <div aria-hidden className={cx("absolute inset-0 flex items-center bg-red-950 px-5 text-red-300", dx > 0 ? "justify-start" : "justify-end", Math.abs(dx) >= THRESHOLD && "bg-red-900 text-red-100")}>
          <Icon name="delete" className="text-[22px]" />
        </div>
      )}
      <div
        className={cx("relative touch-pan-y bg-surface-container", !dragging && "transition-transform duration-200")}
        style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        onPointerDown={(e) => {
          swiped.current = false;
          if (e.pointerType !== "mouse") start.current = { x: e.clientX, y: e.clientY, width: e.currentTarget.offsetWidth };
        }}
        onPointerMove={(e) => {
          if (!start.current) return;
          const x = e.clientX - start.current.x;
          if (!dragging) {
            if (Math.abs(x) < 12 || Math.abs(x) < Math.abs(e.clientY - start.current.y)) return;
            swiped.current = true;
            setDragging(true);
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          setDx(x);
        }}
        onPointerUp={() => start.current && end(true)}
        onPointerCancel={() => start.current && end(false)}
        onClickCapture={(e) => {
          if (!swiped.current) return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        {children}
      </div>
    </div>
  );
}
