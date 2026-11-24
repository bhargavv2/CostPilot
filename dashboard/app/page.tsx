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
  const [stats, findings, prs, savingsByType, savingsByTeam, savingsTrend] =
    await Promise.all([
      getDashboardStats(),
      getFindings(),
      getPullRequests(),
      getSavingsByType(),
      getSavingsByTeam(),
      getSavingsTrend(),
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
