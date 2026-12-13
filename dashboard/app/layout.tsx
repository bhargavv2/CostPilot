import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import CostPilotChatbot from "@/components/CostPilotChatbot";
import { DemoBanner } from "@/components/Onboarding";
import { AuthProvider } from "@/components/AuthContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "CostPilot — AWS Cost Optimization",
  description:
    "Find idle AWS resources, review architecture improvements, and approve safe Terraform fixes.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen text-zinc-100 flex flex-col font-sans antialiased selection:bg-zinc-800 selection:text-zinc-100 bg-[#09090b]">
        <AuthProvider>
          <Navbar />
          <DemoBanner />
          <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
            {children}
          </main>
          <footer className="w-full border-t border-zinc-800/80 py-5 text-xs text-zinc-500">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
              <p>CostPilot · Safe AWS FinOps &amp; Terraform Automation</p>
              <p className="text-zinc-600">Read-only scanning · Human-approved changes</p>
            </div>
          </footer>
          <CostPilotChatbot />
        </AuthProvider>
      </body>
    </html>
  );
}
