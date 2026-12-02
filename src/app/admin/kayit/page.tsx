import { requireAdmin } from "@/lib/admin";
import { AuditList, loadAudit } from "../audit";

/** Denetim kaydı: panelden yapılan son 200 işlem */
export default async function AdminAuditPage() {
  const { db } = await requireAdmin();
  const rows = await loadAudit(db, 200);
  return <AuditList rows={rows} />;
}
