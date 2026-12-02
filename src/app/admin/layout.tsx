import { requireAdmin } from "@/lib/admin";
import { Header } from "@/components/ui";
import { AdminNav } from "./AdminNav";

/** /admin: yalnızca uygulama adminleri (değilse 404) */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <>
      <Header title="Admin paneli" back="/" />
      <AdminNav />
      <div className="mt-4">{children}</div>
    </>
  );
}
