import { ErrorNote } from "@/components/ui";
import { Icon } from "@/components/Icon";

/** Panel işlemlerinin sonucu (Server Action'lar `?ok=` / `?error=` ile döner) */
export function Flash({ ok, error }: { ok?: string; error?: string }) {
  if (error) return <div className="-mt-3 mb-4"><ErrorNote message={error} /></div>;
  if (!ok) return null;
  return (
    <p className="mb-4 flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-sm">
      <Icon name="check_circle" className="mt-0.5 text-[18px] text-primary" />
      <span className="min-w-0">{ok}</span>
    </p>
  );
}

/** Auth ban bitişi gelecekte mi */
export const isSuspended = (bannedUntil: string | null | undefined) => !!bannedUntil && new Date(bannedUntil).getTime() > Date.now();

export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "2-digit", timeZone: "Europe/Istanbul" });

export const longDate = (iso: string) =>
  new Date(iso).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" });
