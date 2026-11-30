import { ImageResponse } from "next/og";

// Paylaşım önizlemesi (inceleme 3.5): WhatsApp/Telegram'da bağlantı görselli kartla açılır.
// Derleme sırasında bir kez üretilir; tüm sayfalar devralır (davet linkleri girişe yönlendiği için orada da bu görünür).
export const alt = "Halısaha · Maçını kur, puanlan, kartını büyüt";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const TITLE = "Halısaha";
const LINE = "Maçını kur, puanlan, kartını büyüt";
const CHIPS = ["Maç sonrası puanlama", "FIFA tarzı kart", "Dengeli takım"];

/** Türkçe harfler (ı, ş, ğ) varsayılan fontta olmadığı için yazı tipi Google Fonts'tan yalnızca gereken harflerle alınır */
async function loadFont(weight: number, text: string): Promise<ArrayBuffer | null> {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@${weight}&text=${encodeURIComponent(text)}`)).text();
    const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null; // ağ yoksa varsayılan fontla çizilir
  }
}

export default async function OpenGraphImage() {
  const text = TITLE + LINE + CHIPS.join("") + "PUAN 87 FV";
  const [bold, medium] = await Promise.all([loadFont(700, text), loadFont(500, text)]);
  const fonts = [
    ...(bold ? [{ name: "Grotesk", data: bold, weight: 700 as const, style: "normal" as const }] : []),
    ...(medium ? [{ name: "Grotesk", data: medium, weight: 500 as const, style: "normal" as const }] : []),
  ];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 90px",
          background: "radial-gradient(circle at 75% 40%, #0f3b25 0%, #051424 60%)",
          color: "#e6edf5",
          fontFamily: "Grotesk",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", maxWidth: 640 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
            <div style={{ width: 84, height: 84, borderRadius: 22, background: "#4be277", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <div style={{ width: 46, height: 46, borderRadius: 999, border: "7px solid #051424", display: "flex" }} />
            </div>
            <div style={{ fontSize: 84, fontWeight: 700, letterSpacing: -2 }}>{TITLE}</div>
          </div>
          <div style={{ marginTop: 30, fontSize: 46, fontWeight: 700, lineHeight: 1.15 }}>{LINE}</div>
          <div style={{ marginTop: 34, display: "flex", flexWrap: "wrap", gap: 14 }}>
            {CHIPS.map((c) => (
              <div key={c} style={{ display: "flex", padding: "10px 20px", borderRadius: 999, background: "rgba(75,226,119,0.14)", color: "#4be277", fontSize: 26, fontWeight: 500 }}>
                {c}
              </div>
            ))}
          </div>
        </div>
        {/* Örnek oyuncu kartı */}
        <div
          style={{
            width: 270,
            height: 370,
            borderRadius: 28,
            background: "linear-gradient(160deg, #f6d77a 0%, #c79a2e 100%)",
            color: "#3b2a05",
            display: "flex",
            flexDirection: "column",
            padding: "28px 30px",
            boxShadow: "0 20px 60px rgba(0,0,0,0.45)",
          }}
        >
          <div style={{ fontSize: 96, fontWeight: 700, lineHeight: 1 }}>87</div>
          {/* Uygulamadaki kartla aynı adlar: mevki FV, genel puan "PUAN" (test turu 6.6) */}
          <div style={{ fontSize: 34, fontWeight: 700 }}>FV</div>
          <div style={{ flex: 1, display: "flex" }} />
          <div style={{ height: 6, borderRadius: 3, background: "rgba(59,42,5,0.35)", display: "flex" }} />
          <div style={{ marginTop: 16, fontSize: 30, fontWeight: 700 }}>PUAN</div>
        </div>
      </div>
    ),
    { ...size, fonts: fonts.length ? fonts : undefined },
  );
}
