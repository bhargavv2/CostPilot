"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Compass,
  GitPullRequest,
  ShieldCheck,
  Terminal,
  Layers,
  Menu,
  X,
  ExternalLink,
  Play,
  Sparkles,
} from "lucide-react";
import ScanSimulatorModal from "./ScanSimulatorModal";

export default function Navbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [simulatorOpen, setSimulatorOpen] = useState(false);

  const navItems = [
    { label: "Overview", href: "/", icon: Compass },
    { label: "Findings", href: "/findings", icon: ShieldCheck },
    { label: "Pull Requests", href: "/pull-requests", icon: GitPullRequest },
    { label: "Audit Log", href: "/audit-log", icon: Terminal },
    { label: "How It Works", href: "/how-it-works", icon: Layers },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 w-full px-4 sm:px-8 py-3">
        <div className="mx-auto max-w-7xl">
          <nav className="glass px-5 py-3 flex items-center justify-between border border-white/10 shadow-2xl backdrop-blur-xl">
            {/* Brand Logo */}
            <Link href="/" className="flex items-center gap-3 group">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-500 to-cyan-400 p-[1px] shadow-lg shadow-indigo-500/20 group-hover:scale-105 transition-transform">
                <div className="w-full h-full bg-[#07090e] rounded-2xl flex items-center justify-center backdrop-blur-sm">
                  <Compass className="w-5 h-5 text-cyan-300" />
                </div>
              </div>
              <div>
                <span className="text-lg font-black tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white via-slate-200 to-cyan-300">
                  CostPilot
                </span>
                <span className="block text-[10px] uppercase font-mono tracking-wider text-purple-300/80 -mt-1 font-semibold">
                  AWS Autonomous FinOps
                </span>
              </div>
            </Link>

            {/* Desktop Navigation Links */}
            <div className="hidden md:flex items-center gap-1.5 bg-white/[0.04] p-1.5 rounded-full border border-white/[0.08]">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      isActive
                        ? "bg-gradient-to-r from-purple-500/30 to-cyan-500/30 text-white shadow-inner border border-white/20 shadow-purple-500/20"
                        : "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 ${
                        isActive ? "text-cyan-300" : "text-slate-400"
                      }`}
                    />
                    {item.label}
                  </Link>
                );
              })}
            </div>

            {/* Right Action Buttons */}
            <div className="hidden md:flex items-center gap-3">
              <button
                onClick={() => setSimulatorOpen(true)}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold text-white bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 transition-all shadow-md shadow-purple-600/20 active:scale-95"
              >
                <Sparkles className="w-3.5 h-3.5 text-cyan-200" />
                <span>Simulate Scan</span>
              </button>

              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Live Demo
              </span>

              <a
                href="https://github.com"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-300 bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 transition-colors"
              >
                <span>GitHub</span>
                <ExternalLink className="w-3 h-3 opacity-70" />
              </a>
            </div>

            {/* Mobile Menu Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 text-slate-400 hover:text-white"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </nav>

          {/* Mobile Dropdown Menu */}
          {mobileMenuOpen && (
            <div className="md:hidden mt-2 glass p-4 space-y-2 border border-white/10">
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  setSimulatorOpen(true);
                }}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-purple-600 to-cyan-500 mb-3"
              >
                <Sparkles className="w-4 h-4" />
                <span>Trigger Live Cloud Scan</span>
              </button>

              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-semibold ${
                      isActive
                        ? "bg-purple-600/30 text-white border border-purple-500/30"
                        : "text-slate-300 hover:bg-white/[0.06]"
                    }`}
                  >
                    <Icon className="w-4 h-4 text-cyan-300" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </header>

      <ScanSimulatorModal
        isOpen={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
      />
    </>
  );
}
