"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "./Icon";

/** Liste önce `initial` satır gösterir, "Daha fazla göster" her basışta `step` satır açar (satırlar sunucuda çizilir) */
export function ShowMoreList({ items, initial = 3, step = 5, className }: { items: ReactNode[]; initial?: number; step?: number; className?: string }) {
  const [count, setCount] = useState(initial);
  const rest = items.length - count;
  return (
    <>
      <ul className={className}>{items.slice(0, count)}</ul>
      {rest > 0 && (
        <button
          type="button"
          onClick={() => setCount((c) => c + step)}
          className="mt-2 flex w-full items-center justify-center gap-1 rounded-full py-2 text-sm font-semibold text-on-surface-variant transition hover:bg-surface-high"
        >
          Daha fazla göster ({rest})
          <Icon name="expand_more" className="text-[20px]" />
        </button>
      )}
    </>
  );
}
