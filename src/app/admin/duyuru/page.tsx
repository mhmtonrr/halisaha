import { audienceCount, requireAdmin } from "@/lib/admin";
import { adminSendAnnouncement } from "@/lib/admin-actions";
import { one } from "@/lib/data";
import { canonicalDistrict, formatRegion, isProvince } from "@/lib/regions";
import { Card, Input, Label, SectionTitle } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { RegionSelect } from "@/components/RegionSelect";
import { ConfirmButton } from "@/components/settings/Interactive";
import { Flash, longDate } from "../flash";

interface Row {
  id: string;
  title: string;
  body: string;
  url: string;
  city: string | null;
  district: string | null;
  recipients: number;
  created_at: string;
  admin: { display_name: string } | { display_name: string }[] | null;
}

const textareaCls =
  "w-full rounded-xl border border-line bg-surface-low px-3 py-2 text-sm text-on-surface outline-none focus:border-primary";

/** Duyuru: 1) hedef (GET: il/ilçe, alıcı sayısı) 2) içerik ve gönderim 3) geçmiş duyurular */
export default async function AdminAnnouncementPage({
  searchParams,
}: {
  searchParams: Promise<{ il?: string; ilce?: string; ok?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const city = sp.il && isProvince(sp.il) ? sp.il : null;
  const district = city ? canonicalDistrict(city, sp.ilce) : null;
  const { db } = await requireAdmin();
  const [count, { data }] = await Promise.all([
    audienceCount(db, { city, district }),
    db
      .from("announcements")
      .select("id, title, body, url, city, district, recipients, created_at, admin:profiles(display_name)")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const history = (data ?? []) as Row[];
  const where = city ? formatRegion(city, district) : "Tüm Türkiye";

  return (
    <>
      <Flash ok={sp.ok} error={sp.error} />

      <SectionTitle>Kime</SectionTitle>
      <Card className="space-y-3">
        <form>
          <RegionSelect
            key={`${city ?? ""}|${district ?? ""}`}
            defaultCity={city}
            defaultDistrict={district}
            cityName="il"
            districtName="ilce"
            requireCity={false}
            anyLabel={{ city: "Tüm Türkiye", district: "Tüm ilçeler" }}
            onChangeSubmit
          />
        </form>
        <p className="flex items-center gap-2 text-sm">
          <Icon name="group" className="text-[18px] text-primary" />
          <span>
            <b>{where}</b>: {count.toLocaleString("tr-TR")} kişi
          </span>
        </p>
        <p className="text-xs text-muted">
          Profilindeki bölgeye göre; dondurulmuş hesaplar hariç. Duyuru bildirim tercihine bağlı değil, herkese gider (push izni olanlara telefona da).
        </p>
      </Card>

      <SectionTitle>Duyuru</SectionTitle>
      <Card>
        <form action={adminSendAnnouncement} className="space-y-3">
          {city && <input type="hidden" name="city" value={city} />}
          {district && <input type="hidden" name="district" value={district} />}
          <input type="hidden" name="expected" value={count} />
          <label className="block">
            <Label hint="3-80 karakter">Başlık</Label>
            <Input name="title" required minLength={3} maxLength={80} autoComplete="off" />
          </label>
          <label className="block">
            <Label hint="3-300 karakter">Metin</Label>
            <textarea name="body" required minLength={3} maxLength={300} rows={4} className={textareaCls} />
          </label>
          <label className="block">
            <Label hint="isteğe bağlı; boşsa ana sayfa">Bağlantı</Label>
            <Input name="url" placeholder="/kesfet" maxLength={200} autoComplete="off" />
          </label>
          <ConfirmButton
            message={`Duyuru ${where} için ${count.toLocaleString("tr-TR")} kişiye gönderilsin mi? Geri alınamaz.`}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 font-display text-sm font-bold text-on-primary disabled:opacity-50"
          >
            <Icon name="campaign" className="text-[18px]" />
            {count ? `${count.toLocaleString("tr-TR")} kişiye gönder` : "Alıcı yok"}
          </ConfirmButton>
        </form>
      </Card>

      <SectionTitle>{`Gönderilenler (${history.length}${history.length === 20 ? "+" : ""})`}</SectionTitle>
      {!history.length ? (
        <Card className="text-center text-sm text-muted">Henüz duyuru gönderilmedi.</Card>
      ) : (
        <Card className="divide-y divide-line p-0">
          {history.map((a) => (
            <div key={a.id} className="px-4 py-3 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">{a.title}</span>
                <span className="shrink-0 text-xs text-muted">{longDate(a.created_at)}</span>
              </div>
              <p className="mt-0.5 whitespace-pre-wrap break-words text-on-surface-variant">{a.body}</p>
              <p className="mt-1 text-xs text-muted">
                {a.city ? formatRegion(a.city, a.district) : "Tüm Türkiye"} · {a.recipients.toLocaleString("tr-TR")} kişi
                {a.url !== "/" && ` · ${a.url}`} · {one(a.admin)?.display_name ?? "silinmiş admin"}
              </p>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}
