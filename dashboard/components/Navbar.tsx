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
  const { user, logout, awsConnection, disconnectAws } = useAuth();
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
              {user ? (
                <>
                  {/* Connect AWS / Plugin Button */}
                  <button
                    onClick={() => setConnectAwsOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 transition-colors"
                    title="Manage AWS Account & Database Connection"
                  >
                    <Cloud className="w-3.5 h-3.5 text-zinc-400" />
                    <span>
                      {awsConnection
                        ? `AWS: #${awsConnection.accountId.slice(0, 4)}...`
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

                  {/* User Profile Dropdown */}
                  <div className="relative">
                    <button
                      onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-xs font-medium text-zinc-200 transition-colors"
                    >
                      <div className="w-5 h-5 rounded-md bg-zinc-800 border border-zinc-700 flex items-center justify-center text-[10px] font-bold text-zinc-200 overflow-hidden">
                        {user.avatarUrl ? (
                          <img src={user.avatarUrl} alt={user.name} className="w-full h-full object-cover" />
                        ) : (
                          user.name.charAt(0).toUpperCase()
                        )}
                      </div>
                      <span className="max-w-[80px] truncate">{user.name.split(" ")[0]}</span>
                      <ChevronDown className="w-3 h-3 text-zinc-500" />
                    </button>

                    {userDropdownOpen && (
                      <div className="absolute right-0 mt-2 w-56 glass p-1.5 rounded-xl border border-zinc-800 bg-zinc-950 shadow-xl space-y-1 text-xs">
                        <div className="p-2 border-b border-zinc-800">
                          <p className="font-semibold text-zinc-100 truncate">{user.name}</p>
                          <p className="text-[11px] font-mono text-zinc-400 truncate">{user.email}</p>
                          {user.provider === "google" && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-zinc-400 mt-1 font-mono">
                              <svg className="w-3 h-3" viewBox="0 0 24 24">
                                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                              </svg>
                              Google Authenticated
                            </span>
                          )}
                          {user.provider === "github" && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-zinc-400 mt-1 font-mono">
                              <span className="w-2 h-2 rounded-full bg-emerald-400" />
                              GitHub Authenticated
                            </span>
                          )}
                        </div>

                        <button
                          onClick={() => {
                            setUserDropdownOpen(false);
                            setConnectAwsOpen(true);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-300 hover:bg-zinc-900 transition-colors text-left"
                        >
                          <Cloud className="w-3.5 h-3.5 text-zinc-400" />
                          <span>{awsConnection ? "AWS & Azure Settings" : "Plugin AWS Account"}</span>
                        </button>

                        {awsConnection && (
                          <button
                            onClick={() => {
                              setUserDropdownOpen(false);
                              disconnectAws();
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors text-left"
                          >
                            <Cloud className="w-3.5 h-3.5 text-zinc-500" />
                            <span>Disconnect AWS</span>
                          </button>
                        )}

                        <button
                          onClick={() => {
                            setUserDropdownOpen(false);
                            logout();
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors text-left border-t border-zinc-800/80 pt-1.5"
                        >
                          <LogOut className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <Link
                    href="/login"
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white transition-colors"
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/login"
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-zinc-900 bg-zinc-100 hover:bg-white transition-colors shadow-sm"
                  >
                    Sign Up
                  </Link>
                </div>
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
              {user && (
                <div className="grid grid-cols-2 gap-2 mb-2">
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setConnectAwsOpen(true);
                    }}
                    className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-zinc-200 bg-zinc-900 border border-zinc-800"
                  >
                    <Cloud className="w-4 h-4 text-zinc-400" />
                    <span>{awsConnection ? "AWS Connected" : "Plugin AWS"}</span>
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
              )}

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
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-zinc-900 bg-zinc-100"
                  >
                    <span>Sign In to CostPilot</span>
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
