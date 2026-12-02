"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { cx } from "@/components/ui";

/** dismiss: bu kadar (px) kaydırıp bırakınca satır silinir */
const THRESHOLD = 90;
/** reveal: arkadan çıkan "Sil" düğmesinin genişliği (px) */
const BUTTON = 88;

type Props = { children: ReactNode; className?: string } & (
  | {
      /** Sağa/sola kaydırıp bırakınca hemen siler (dokunmatik; farede ayrı × düğmesi kullanılır). Bildirimler. */
      mode: "dismiss";
      onDelete: () => Promise<unknown>;
    }
  | {
      /** Sola kaydırınca arkadan "Sil" düğmesi çıkar (dokunma ve fare); silmeyi düğme başlatır. Sohbetler. */
      mode: "reveal";
      open: boolean;
      onOpenChange: (open: boolean) => void;
      onDelete: () => void;
    }
);

/** Kaydırarak silme satırı. Dikey kaydırma tarayıcıda kalır; kaydırma sonrası bırakma bağlantıya tıklama sayılmaz. */
export function SwipeRow(props: Props) {
  const { mode, children, className } = props;
  const reveal = props.mode === "reveal" ? props : null;
  const [dx, setDx] = useState<number | null>(null);
  const [gone, setGone] = useState(0);
  const [pending, startTransition] = useTransition();
  const start = useRef<{ x: number; y: number; base: number; width: number } | null>(null);
  const dragging = useRef(false);
  const swiped = useRef(false);

  const rest = reveal?.open ? -BUTTON : 0;
  const x = dx ?? (gone || rest);

  const release = (commit: boolean) => {
    const st = start.current;
    start.current = null;
    const last = dx;
    dragging.current = false;
    setDx(null);
    if (!st || last === null || !commit) return;
    if (reveal) return reveal.onOpenChange(last < -BUTTON / 2);
    if (props.mode !== "dismiss" || Math.abs(last) < THRESHOLD) return;
    const onDelete = props.onDelete;
    setGone(Math.sign(last) * st.width);
    startTransition(async () => {
      try {
        await onDelete();
      } catch {
        setGone(0);
      }
    });
  };

  return (
    <div className={cx("relative overflow-hidden", pending && "pointer-events-none", className)}>
      {reveal ? (
        <button
          type="button"
          tabIndex={reveal.open ? 0 : -1}
          aria-hidden={!reveal.open}
          onClick={reveal.onDelete}
          className="absolute inset-y-0 right-0 flex flex-col items-center justify-center gap-0.5 bg-red-600 text-xs font-bold text-white"
          style={{ width: BUTTON }}
        >
          <Icon name="delete" className="text-[22px]" />
          Sil
        </button>
      ) : (
        x !== 0 && (
          <div
            aria-hidden
            className={cx(
              "absolute inset-0 flex items-center bg-red-950 px-5 text-red-300",
              x > 0 ? "justify-start" : "justify-end",
              Math.abs(x) >= THRESHOLD && "bg-red-900 text-red-100",
            )}
          >
            <Icon name="delete" className="text-[22px]" />
          </div>
        )
      )}
      <div
        className={cx("relative touch-pan-y", mode === "dismiss" && "bg-surface-container", dx === null && "transition-transform duration-200")}
        style={x ? { transform: `translateX(${x}px)` } : undefined}
        onPointerDown={(e) => {
          swiped.current = false;
          if (e.pointerType === "mouse" && (!reveal || e.button !== 0)) return;
          start.current = { x: e.clientX, y: e.clientY, base: rest, width: e.currentTarget.offsetWidth };
        }}
        onPointerMove={(e) => {
          const st = start.current;
          if (!st) return;
          const mx = e.clientX - st.x;
          if (!dragging.current) {
            if (Math.abs(mx) < 10 || Math.abs(mx) < Math.abs(e.clientY - st.y)) return;
            dragging.current = true;
            swiped.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          setDx(reveal ? Math.max(-BUTTON * 1.3, Math.min(0, st.base + mx)) : mx);
        }}
        onPointerUp={() => release(true)}
        onPointerCancel={() => release(false)}
        onClickCapture={(e) => {
          // Kaydırma sonrası tıklama bağlantıyı açmasın; açık satıra dokunmak önce kapatır
          if (!swiped.current && !reveal?.open) return;
          e.preventDefault();
          e.stopPropagation();
          if (!swiped.current) reveal?.onOpenChange(false);
          swiped.current = false;
        }}
      >
        {children}
      </div>
    </div>
  );
}
