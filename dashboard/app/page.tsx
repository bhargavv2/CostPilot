import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth-options";
import {
  getDashboardStats,
  getFindings,
  getPullRequests,
  getSavingsByType,
  getSavingsByTeam,
  getSavingsTrend,
} from "@/lib/db";
import DashboardOverviewClient from "@/components/DashboardOverviewClient";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const session = await getServerSession(authOptions).catch(() => null);
  const ownerEmail = session?.user?.email ?? null;

  const [stats, findings, prs, savingsByType, savingsByTeam, savingsTrend] =
    await Promise.all([
      getDashboardStats(ownerEmail),
      getFindings(ownerEmail),
      getPullRequests(ownerEmail),
      getSavingsByType(ownerEmail),
      getSavingsByTeam(ownerEmail),
      getSavingsTrend(ownerEmail),
    ]);

  return (
    <DashboardOverviewClient
      initialStats={stats}
      initialFindings={findings}
      initialPRs={prs}
      initialSavingsByType={savingsByType}
      initialSavingsByTeam={savingsByTeam}
      initialSavingsTrend={savingsTrend}
    />
  );
}
