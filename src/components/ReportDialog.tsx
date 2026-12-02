"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, cx } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { REPORT_DETAILS_MAX, REPORT_REASON_LABEL, REPORT_REASONS, type ReportReason, type ReportTarget } from "@/lib/reports";

const TITLE: Record<ReportTarget, string> = {
  user: "Oyuncuyu şikayet et",
  group: "Şikayet et",
  group_message: "Mesajı şikayet et",
  dm_message: "Mesajı şikayet et",
};

/** Şikayet penceresi (denetimli): gerekçe + isteğe bağlı açıklama, submit_report RPC'si. Sohbet mesajı menüsü bunu açar. */
export function ReportDialog({ type, target, open, onClose }: { type: ReportTarget; target: string; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setReason(null);
      setDetails("");
      setError(null);
      setDone(false);
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) return setError("Bir gerekçe seç");
    if (reason === "diger" && details.trim().length < 5) return setError('"Diğer" için ne olduğunu kısaca yaz');
    setBusy(true);
    setError(null);
    const { error: err } = await createClient().rpc("submit_report", {
      p_type: type,
      p_target: target,
      p_reason: reason,
      p_details: details.trim() || null,
    });
    setBusy(false);
    // P0001: veritabanındaki Türkçe kural mesajı (zaten şikayet ettin, günlük sınır…)
    if (err) setError(err.code === "P0001" && err.message ? err.message : "Şikayet gönderilemedi, tekrar dene");
    else setDone(true);
  }

  return (
    // Dışına (karartmaya) dokununca da kapanır; Esc ile kapanınca da onClose
    <dialog
      ref={ref}
      aria-label={TITLE[type]}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-pitch-950 p-0 text-on-surface backdrop:bg-black/70"
    >
      <div className="relative space-y-4 p-5">
        <button type="button" onClick={() => ref.current?.close()} aria-label="Kapat" className="absolute right-2 top-2 flex min-h-10 min-w-10 items-center justify-center text-muted">
          <Icon name="close" className="text-[22px]" />
        </button>
        {done ? (
          <div className="space-y-3 py-2 text-center">
            <Icon name="check_circle" fill className="text-[44px] text-primary" />
            <div className="font-display text-xl font-bold">Şikayetin alındı</div>
            <p className="text-sm text-on-surface-variant">Yönetim inceleyecek. Kimin şikayet ettiği hiç kimseye gösterilmez.</p>
            <Button type="button" variant="secondary" className="w-full" onClick={() => ref.current?.close()}>
              Kapat
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="pr-8">
              <div className="font-display text-xl font-bold">{TITLE[type]}</div>
              <p className="mt-1 text-xs text-on-surface-variant">Kimin şikayet ettiği hiç kimseye gösterilmez.</p>
            </div>
            <fieldset className="space-y-1.5">
              <legend className="sr-only">Gerekçe</legend>
              {REPORT_REASONS[type].map((r) => (
                <label
                  key={r}
                  className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-pitch-900 px-3 py-2.5 text-sm has-checked:border-primary has-checked:bg-primary/10"
                >
                  <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-[var(--color-primary)]" />
                  {REPORT_REASON_LABEL[r]}
                </label>
              ))}
            </fieldset>
            <div>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                maxLength={REPORT_DETAILS_MAX}
                rows={3}
                aria-label="Açıklama"
                placeholder={reason === "diger" ? "Ne oldu? (zorunlu)" : "Açıklama (isteğe bağlı)"}
                className="w-full rounded-xl border border-line bg-pitch-900 px-3 py-2 text-sm"
              />
              <div className="text-right text-[11px] text-muted">
                {details.length}/{REPORT_DETAILS_MAX}
              </div>
            </div>
            {error && <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-error">{error}</p>}
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "Gönderiliyor…" : "Şikayeti gönder"}
            </Button>
          </form>
        )}
      </div>
    </dialog>
  );
}

/** Sayfalardaki "… şikayet et" bağlantısı (profil, takım/grup sayfası): pencereyi kendisi açar */
export function ReportButton({ type, target, children, className }: { type: ReportTarget; target: string; children: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cx("text-xs text-muted underline", className)}>
        {children}
      </button>
      <ReportDialog type={type} target={target} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
