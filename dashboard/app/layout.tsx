import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import { DemoBanner } from "@/components/Onboarding";
import { AuthProvider } from "@/components/AuthContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "CostPilot — Autonomous AWS Cost Optimization",
  description:
    "CostPilot scans AWS accounts for wasteful resources, uses Bedrock / Gemini AI to diagnose safe removals, and submits deterministic Terraform PRs with continuous CI/CD verification.",
  openGraph: {
    title: "CostPilot — Autonomous AWS Cost Optimization",
    description: "Scan AWS waste, let AI decide, apply deterministic Terraform fixes via GitHub Actions.",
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
      <body className="min-h-screen text-zinc-100 flex flex-col font-sans antialiased selection:bg-zinc-800 selection:text-zinc-100 bg-[#090a0d]">
        <AuthProvider>
          <Navbar />
          <DemoBanner />
          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6">
            {children}
          </main>
          <footer className="w-full border-t border-zinc-800 mt-12 py-6 text-center text-xs text-zinc-500">
            <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <p className="font-mono text-zinc-500">
                CostPilot FinOps • Guardrails in Code, LLM for Reasoning • AWS Well-Architected Framework
              </p>
              <div className="flex items-center gap-3 text-zinc-500 font-mono text-[11px]">
                <span>Terraform</span>
                <span>•</span>
                <span>Bedrock & Gemini</span>
                <span>•</span>
                <span>Azure Data Studio</span>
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
