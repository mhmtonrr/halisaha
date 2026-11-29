/** Mesajlaşma ekranlarının (grup ve birebir) ortak tarih/metin yardımcıları */
const TZ = "Europe/Istanbul";

export const dayKey = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { timeZone: TZ });
export const time = (iso: string) => new Date(iso).toLocaleTimeString("tr-TR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

export function dayLabel(iso: string) {
  const d = dayKey(iso);
  if (d === dayKey(new Date().toISOString())) return "Bugün";
  if (d === dayKey(new Date(Date.now() - 86400000).toISOString())) return "Dün";
  return new Date(iso).toLocaleDateString("tr-TR", { timeZone: TZ, day: "numeric", month: "long", weekday: "long" });
}

type Grouped = { author_id: string | null; kind: string; created_at: string };

/** Aynı kişinin aynı gün, 5 dk içinde art arda yazdığı mesajlar gruplanır */
export const isContinued = (prev: Grouped | undefined, m: Grouped) =>
  !!prev &&
  prev.kind === "text" &&
  m.kind === "text" &&
  prev.author_id === m.author_id &&
  dayKey(prev.created_at) === dayKey(m.created_at) &&
  new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60000;

/** Mesajdaki linkleri tıklanabilir yap */
export function Linkify({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow" className="underline">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}
