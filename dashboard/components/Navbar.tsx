"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Compass,
  Menu,
  X,
  Cloud,
  LogOut,
  ChevronDown,
  Play,
  BookOpen,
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
    { label: "Overview", href: "/" },
    { label: "Findings", href: "/findings" },
    { label: "Redesign", href: "/architecture" },
    { label: "Pull Requests", href: "/pull-requests" },
    { label: "Audit Log", href: "/audit-log" },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-zinc-800/80 bg-[#09090b]/90 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Minimal Brand */}
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center">
              <Compass className="w-4 h-4 text-zinc-100" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-zinc-100">
              CostPilot
            </span>
          </Link>

          {/* Navigation Links (Only shown when signed in & connected, keeping guest view ultra-clean) */}
          {user && (
            <nav className="hidden lg:flex items-center gap-1">
              {navItems.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      isActive
                        ? "bg-zinc-900 text-zinc-100"
                        : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          )}

          {/* Right Controls */}
          <div className="hidden md:flex items-center gap-2">
            {user ? (
              <>
                <button
                  onClick={() => setConnectAwsOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      awsConnection ? "bg-emerald-400" : "bg-zinc-500"
                    }`}
                  />
                  <span>
                    {awsConnection
                      ? `AWS · ${awsConnection.accountId.slice(-4)}`
                      : "Connect AWS"}
                  </span>
                </button>

                {awsConnection && (
                  <button
                    onClick={() => setSimulatorOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-colors"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>Run Scan</span>
                  </button>
                )}

                {/* User Menu */}
                <div className="relative">
                  <button
                    onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                    className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-lg hover:bg-zinc-900 text-xs font-medium text-zinc-300 transition-colors"
                  >
                    <div className="w-6 h-6 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-[11px] font-semibold text-zinc-200 overflow-hidden">
                      {user.avatarUrl ? (
                        <img src={user.avatarUrl} alt={user.name} className="w-full h-full object-cover" />
                      ) : (
                        user.name.charAt(0).toUpperCase()
                      )}
                    </div>
                    <span className="max-w-[90px] truncate">{user.name.split(" ")[0]}</span>
                    <ChevronDown className="w-3 h-3 text-zinc-500" />
                  </button>

                  {userDropdownOpen && (
                    <div className="absolute right-0 mt-2 w-56 p-1.5 rounded-xl border border-zinc-800 bg-[#111114] shadow-xl space-y-1 text-xs">
                      <div className="px-2.5 py-2 border-b border-zinc-800/80">
                        <p className="font-medium text-zinc-100 truncate">{user.name}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{user.email}</p>
                      </div>

                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          setConnectAwsOpen(true);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-300 hover:bg-zinc-900 transition-colors text-left"
                      >
                        <Cloud className="w-3.5 h-3.5 text-zinc-400" />
                        <span>{awsConnection ? "AWS & Database Settings" : "Connect AWS Account"}</span>
                      </button>

                      <Link
                        href="/how-it-works"
                        onClick={() => setUserDropdownOpen(false)}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-300 hover:bg-zinc-900 transition-colors text-left"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-zinc-400" />
                        <span>How CostPilot Works</span>
                      </Link>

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
                  href="/how-it-works"
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  How it works
                </Link>
                <Link
                  href="/login"
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-colors"
                >
                  Sign In
                </Link>
              </div>
            )}
          </div>

          {/* Mobile Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-1.5 text-zinc-400 hover:text-white"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-zinc-800 bg-[#09090b] px-4 py-3 space-y-1.5">
            {user ? (
              <>
                {navItems.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`block px-3 py-2 rounded-lg text-xs font-medium ${
                      pathname === item.href
                        ? "bg-zinc-900 text-zinc-100"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
                <div className="pt-2 flex gap-2">
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setConnectAwsOpen(true);
                    }}
                    className="flex-1 py-2 rounded-lg text-xs font-medium text-zinc-200 bg-zinc-900 border border-zinc-800"
                  >
                    {awsConnection ? "AWS Settings" : "Connect AWS"}
                  </button>
                  <button
                    onClick={() => {
                      logout();
                      setMobileMenuOpen(false);
                    }}
                    className="px-4 py-2 rounded-lg text-xs text-zinc-400 bg-zinc-900 border border-zinc-800"
                  >
                    Sign Out
                  </button>
                </div>
              </>
            ) : (
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full text-center py-2 rounded-lg text-xs font-medium text-zinc-900 bg-zinc-100"
              >
                Sign In
              </Link>
            )}
          </div>
        )}
      </header>

      <ScanSimulatorModal
        isOpen={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
        onOpenConnect={() => {
          setSimulatorOpen(false);
          setConnectAwsOpen(true);
        }}
      />
      <ConnectAwsModal isOpen={connectAwsOpen} onClose={() => setConnectAwsOpen(false)} />
    </>
  );
}
