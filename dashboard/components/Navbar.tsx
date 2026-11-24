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
  Cloud,
  Zap,
  User as UserIcon,
  LogOut,
  ChevronDown,
} from "lucide-react";
import ScanSimulatorModal from "./ScanSimulatorModal";
import ConnectAwsModal from "./ConnectAwsModal";
import { useAuth } from "./AuthContext";

export default function Navbar() {
  const pathname = usePathname();
  const { user, logout, awsConnection } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [connectAwsOpen, setConnectAwsOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);

  const navItems = [
    { label: "Overview", href: "/", icon: Compass },
    { label: "Architecture & Advisor", href: "/architecture", icon: Zap },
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
            <Link href="/" className="flex items-center gap-3 group shrink-0">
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
            <div className="hidden xl:flex items-center gap-1 bg-white/[0.04] p-1.5 rounded-full border border-white/[0.08]">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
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
            <div className="hidden md:flex items-center gap-2.5">
              {/* Connect AWS / Plugin Button */}
              <button
                onClick={() => setConnectAwsOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-200 bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 transition-colors"
                title="Manage AWS Account & Azure Database Connection"
              >
                <Cloud className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  {awsConnection
                    ? `AWS: ${awsConnection.accountId.slice(0, 4)}...`
                    : "Plugin AWS"}
                </span>
              </button>

              {/* Simulate Scan Button */}
              <button
                onClick={() => setSimulatorOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 transition-all shadow-md shadow-purple-600/20 active:scale-95"
              >
                <Sparkles className="w-3.5 h-3.5 text-cyan-200" />
                <span>Simulate Scan</span>
              </button>

              {/* User Profile / Auth State */}
              {user ? (
                <div className="relative">
                  <button
                    onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-200 transition-all"
                  >
                    <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-purple-500 to-cyan-400 flex items-center justify-center text-[10px] font-black text-white">
                      {user.name.charAt(0).toUpperCase()}
                    </div>
                    <span className="max-w-[80px] truncate">{user.name.split(" ")[0]}</span>
                    <ChevronDown className="w-3 h-3 text-slate-400" />
                  </button>

                  {userDropdownOpen && (
                    <div className="absolute right-0 mt-2 w-56 glass p-2 rounded-2xl border border-white/15 bg-slate-950/95 shadow-2xl space-y-1 text-xs">
                      <div className="p-2 border-b border-white/10">
                        <p className="font-bold text-white truncate">{user.name}</p>
                        <p className="text-[11px] font-mono text-slate-400 truncate">{user.email}</p>
                        <span className="glass-pill text-[9px] uppercase font-mono text-cyan-300 mt-1 inline-block">
                          Role: {user.role.replace("_", " ")}
                        </span>
                      </div>

                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          setConnectAwsOpen(true);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors text-left"
                      >
                        <Cloud className="w-3.5 h-3.5 text-cyan-400" />
                        <span>AWS & Azure Settings</span>
                      </button>

                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          logout();
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-rose-300 hover:bg-rose-500/10 transition-colors text-left"
                      >
                        <LogOut className="w-3.5 h-3.5 text-rose-400" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <Link
                  href="/login"
                  className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 transition-all"
                >
                  Sign In
                </Link>
              )}
            </div>

            {/* Mobile Menu Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="xl:hidden p-2 text-slate-400 hover:text-white"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </nav>

          {/* Mobile Dropdown Menu */}
          {mobileMenuOpen && (
            <div className="xl:hidden mt-2 glass p-4 space-y-2 border border-white/10">
              <div className="grid grid-cols-2 gap-2 mb-3">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setConnectAwsOpen(true);
                  }}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-200 bg-white/[0.08]"
                >
                  <Cloud className="w-4 h-4 text-cyan-400" />
                  <span>Plugin AWS</span>
                </button>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSimulatorOpen(true);
                  }}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-purple-600 to-cyan-500"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Scan</span>
                </button>
              </div>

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

              <div className="pt-2 border-t border-white/10">
                {user ? (
                  <button
                    onClick={() => {
                      logout();
                      setMobileMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs text-rose-300 bg-rose-500/10"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out ({user.name})</span>
                  </button>
                ) : (
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-cyan-300 bg-cyan-500/10"
                  >
                    <span>Sign In to Account</span>
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      <ScanSimulatorModal
        isOpen={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
      />

      <ConnectAwsModal
        isOpen={connectAwsOpen}
        onClose={() => setConnectAwsOpen(false)}
      />
    </>
  );
}
