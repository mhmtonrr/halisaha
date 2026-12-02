import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { Card, SectionTitle } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { AuditList, loadAudit } from "./audit";

function Stat({ label, value, sub, icon }: { label: string; value: number; sub?: string; icon: string }) {
  return (
    <Card className="flex flex-col gap-1">
      <span className="flex items-center gap-1.5 text-xs text-on-surface-variant">
        <Icon name={icon} className="text-[16px]" />
        {label}
      </span>
      <span className="font-display text-2xl font-bold tabular-nums">{value.toLocaleString("tr-TR")}</span>
      {sub && <span className="text-xs text-muted">{sub}</span>}
    </Card>
  );
}

export default async function AdminHome() {
  const { db } = await requireAdmin();
  const week = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const head = { count: "exact" as const, head: true };

  const [users, newUsers, teams, groups, upcoming, voting, weekMatches, feedback, reports, audit] = await Promise.all([
    db.from("profiles").select("id", head),
    db.from("profiles").select("id", head).gte("created_at", week),
    db.from("groups").select("id", head).eq("kind", "team").eq("is_temporary", false).is("archived_at", null),
    db.from("groups").select("id", head).eq("kind", "community").is("archived_at", null),
    db.from("matches").select("id", head).in("status", ["gathering", "planned"]),
    db.from("matches").select("id", head).eq("status", "voting"),
    db.from("matches").select("id", head).gte("created_at", week),
    db.from("feedback").select("id", head).eq("status", "yeni"),
    db.from("reports").select("id", head).eq("status", "yeni"),
    loadAudit(db, 5),
  ]);
  const n = (r: { count: number | null }) => r.count ?? 0;

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Stat icon="group" label="Kullanıcı" value={n(users)} sub={`son 7 gün +${n(newUsers)}`} />
        <Stat icon="shield" label="Takım" value={n(teams)} sub={`${n(groups)} grup`} />
        <Stat icon="sports_soccer" label="Yaklaşan maç" value={n(upcoming)} sub={`${n(voting)} oylamada`} />
        <Stat icon="calendar_month" label="Son 7 gün açılan maç" value={n(weekMatches)} />
        <Link href="/admin/geri-bildirim" className="block rounded-2xl hover:opacity-90">
          <Stat icon="feedback" label="Yeni geri bildirim" value={n(feedback)} />
        </Link>
        <Link href="/admin/sikayetler" className="block rounded-2xl hover:opacity-90">
          <Stat icon="flag" label="Açık şikayet" value={n(reports)} />
        </Link>
      </div>

      <SectionTitle
        action={
          <Link href="/admin/kayit" className="text-sm text-primary">
            Tümü
          </Link>
        }
      >
        Son işlemler
      </SectionTitle>
      <AuditList rows={audit} />
    </>
  );
}
