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
          <nav className="glass px-5 py-2.5 flex items-center justify-between border border-white/[0.08] shadow-sm">
            {/* Brand Logo - Clean Monochrome */}
            <Link href="/" className="flex items-center gap-2.5 group shrink-0">
              <div className="w-8 h-8 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center">
                <Compass className="w-4 h-4 text-zinc-100" />
              </div>
              <div>
                <span className="text-base font-bold tracking-tight text-zinc-100">
                  CostPilot
                </span>
                <span className="block text-[10px] uppercase font-mono tracking-wider text-zinc-400 -mt-0.5">
                  AWS FinOps
                </span>
              </div>
            </Link>

            {/* Desktop Navigation Links */}
            <div className="hidden xl:flex items-center gap-1 bg-zinc-900/60 p-1 rounded-xl border border-zinc-800">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      isActive
                        ? "bg-zinc-800 text-zinc-100 border border-zinc-700"
                        : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 transition-colors"
                title="Manage AWS Account & Database Connection"
              >
                <Cloud className="w-3.5 h-3.5 text-zinc-400" />
                <span>
                  {awsConnection
                    ? `AWS: ${awsConnection.accountId.slice(0, 4)}...`
                    : "Plugin AWS"}
                </span>
              </button>

              {/* Simulate Scan Button */}
              <button
                onClick={() => setSimulatorOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-zinc-900 bg-zinc-100 hover:bg-white transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Simulate Scan</span>
              </button>

              {/* User Profile / Auth State */}
              {user ? (
                <div className="relative">
                  <button
                    onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-xs font-medium text-zinc-200 transition-colors"
                  >
                    <div className="w-5 h-5 rounded-md bg-zinc-800 border border-zinc-700 flex items-center justify-center text-[10px] font-bold text-zinc-200">
                      {user.name.charAt(0).toUpperCase()}
                    </div>
                    <span className="max-w-[80px] truncate">{user.name.split(" ")[0]}</span>
                    <ChevronDown className="w-3 h-3 text-zinc-500" />
                  </button>

                  {userDropdownOpen && (
                    <div className="absolute right-0 mt-2 w-52 glass p-1.5 rounded-xl border border-zinc-800 bg-zinc-950 shadow-xl space-y-1 text-xs">
                      <div className="p-2 border-b border-zinc-800">
                        <p className="font-semibold text-zinc-100 truncate">{user.name}</p>
                        <p className="text-[11px] font-mono text-zinc-400 truncate">{user.email}</p>
                      </div>

                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          setConnectAwsOpen(true);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-300 hover:bg-zinc-900 transition-colors text-left"
                      >
                        <Cloud className="w-3.5 h-3.5 text-zinc-400" />
                        <span>AWS & Azure Settings</span>
                      </button>

                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          logout();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors text-left"
                      >
                        <LogOut className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <Link
                  href="/login"
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 transition-colors"
                >
                  Sign In
                </Link>
              )}
            </div>

            {/* Mobile Menu Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="xl:hidden p-2 text-zinc-400 hover:text-white"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </nav>

          {/* Mobile Dropdown Menu */}
          {mobileMenuOpen && (
            <div className="xl:hidden mt-2 glass p-3 space-y-2 border border-zinc-800">
              <div className="grid grid-cols-2 gap-2 mb-2">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setConnectAwsOpen(true);
                  }}
                  className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-zinc-200 bg-zinc-900 border border-zinc-800"
                >
                  <Cloud className="w-4 h-4 text-zinc-400" />
                  <span>Plugin AWS</span>
                </button>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSimulatorOpen(true);
                  }}
                  className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-zinc-900 bg-zinc-100"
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
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium ${
                      isActive
                        ? "bg-zinc-800 text-zinc-100"
                        : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </Link>
                );
              })}

              <div className="pt-2 border-t border-zinc-800">
                {user ? (
                  <button
                    onClick={() => {
                      logout();
                      setMobileMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs text-zinc-400 hover:text-zinc-200 bg-zinc-900"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out ({user.name})</span>
                  </button>
                ) : (
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-zinc-200 bg-zinc-900 border border-zinc-800"
                  >
                    <span>Sign In</span>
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
