import { redirect } from "next/navigation";
import { currentSession } from "@/lib/current-session";
import AgricultureDashboard from "@/components/agriculture-dashboard";

export const dynamic = "force-dynamic";
export default async function AdminPage() {
  const session = await currentSession();
  if (!session || session.role !== "admin") redirect("/login");
  return <AgricultureDashboard />;
}
