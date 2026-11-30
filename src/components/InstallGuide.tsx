"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { Button, Card } from "./ui";
import { isIos, isStandalone } from "@/lib/push-client";

const DISMISS_KEY = "hs-install-dismissed";
const DISMISS_DAYS = 30;

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Android/Chrome yükleme olayı sayfa açılır açılmaz gelebilir; bileşen sonradan bağlansa da kaçmasın diye modülde yakalanır
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    listeners.forEach((l) => l());
  });
}

/**
 * "Ana ekrana ekle" rehberi (inceleme 3.3): iPhone'da web push yalnızca ana ekrana eklenmiş uygulamada çalışır.
 * iPhone'da adım adım anlatır; Android/Chrome'da tarayıcının yükleme penceresini açar. Uygulama içinden açıldıysa görünmez.
 */
export function InstallGuide({ className }: { className?: string }) {
  const [mode, setMode] = useState<"hidden" | "ios" | "prompt">("hidden");

  useEffect(() => {
    if (isStandalone()) return;
    try {
      if (Date.now() - Number(localStorage.getItem(DISMISS_KEY) ?? 0) < DISMISS_DAYS * 86400_000) return;
    } catch {
      // depolama kapalıysa her açılışta gösterilir
    }
    if (isIos()) return setMode("ios");
    const update = () => setMode(deferred ? "prompt" : "hidden");
    update();
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  if (mode === "hidden") return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // yalnızca bu sayfada gizle
    }
    setMode("hidden");
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null;
    if (outcome === "accepted") setMode("hidden");
    else dismiss();
  };

  return (
    <Card className={className}>
      <div className="flex items-start gap-3">
        <Icon name="install_mobile" className="text-[26px] text-primary" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold">Halısaha&apos;yı ana ekrana ekle</div>
          <p className="mt-0.5 text-xs text-muted">
            {mode === "ios"
              ? "iPhone'da maç, oylama ve çağrı bildirimleri ancak uygulama ana ekrandan açılınca gelir."
              : "Uygulama gibi tek dokunuşla açılır, bildirimler daha güvenilir gelir."}
          </p>
        </div>
        <button type="button" onClick={dismiss} aria-label="Kapat" className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:text-on-surface">
          <Icon name="close" className="text-[20px]" />
        </button>
      </div>
      {mode === "ios" ? (
        <ol className="mt-3 space-y-2 text-sm">
          <Step n={1}>
            Safari&apos;de alttaki <strong>Paylaş</strong> düğmesine dokun <Icon name="ios_share" className="align-[-3px] text-[18px] text-primary" />
          </Step>
          <Step n={2}>
            Listeyi kaydırıp <strong>Ana Ekrana Ekle</strong>&apos;yi seç <Icon name="add_box" className="align-[-3px] text-[18px] text-primary" />
          </Step>
          <Step n={3}>
            Ana ekrandaki <strong>Halısaha</strong> simgesinden aç, profilinden bildirimleri aç
          </Step>
        </ol>
      ) : (
        <Button className="mt-3 min-h-10 w-full text-sm" onClick={install} type="button">
          <Icon name="download" className="text-[18px]" />
          Uygulamayı yükle
        </Button>
      )}
    </Card>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 font-display text-xs font-bold text-primary">{n}</span>
      <span>{children}</span>
    </li>
  );
}
