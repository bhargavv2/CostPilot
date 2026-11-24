import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import DemoBanner from "@/components/DemoBanner";
import { AuthProvider } from "@/components/AuthContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "CostPilot — Autonomous AWS Cost Optimization",
  description:
    "CostPilot scans AWS accounts for wasteful resources, uses Amazon Bedrock AI to diagnose safe removals, and submits deterministic Terraform PRs with continuous CI/CD verification.",
  openGraph: {
    title: "CostPilot — Autonomous AWS Cost Optimization",
    description: "Scan AWS waste, let Bedrock decide, apply deterministic Terraform fixes via GitHub Actions.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen text-slate-100 flex flex-col font-sans antialiased selection:bg-purple-500/30 selection:text-cyan-200">
        <AuthProvider>
          <Navbar />
          <DemoBanner />
          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6">
            {children}
          </main>
          <footer className="w-full border-t border-white/[0.08] mt-12 py-6 text-center text-xs text-slate-400">
            <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <p className="font-mono text-slate-400">
                CostPilot © 2024 • Guardrails in Code, LLM for Reasoning • Zero Risk FinOps
              </p>
              <div className="flex items-center gap-4 text-slate-400">
                <span>Terraform</span>
                <span>•</span>
                <span>Amazon Bedrock</span>
                <span>•</span>
                <span>Kubernetes</span>
                <span>•</span>
                <span>Next.js</span>
              </div>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
