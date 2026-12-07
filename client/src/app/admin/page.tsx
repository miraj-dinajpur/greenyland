import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/server-api";
import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getServerSession();
  const user = session?.user as { id: string; role?: string } | undefined;

  if (!user) {
    redirect("/login?redirect=/admin");
  }
  if (user.role !== "ADMIN") {
    redirect("/");
  }

  return <AdminDashboardClient />;
}
