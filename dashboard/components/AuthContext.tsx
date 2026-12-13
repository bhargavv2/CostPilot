"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { SessionProvider, signIn, signOut, useSession } from "next-auth/react";
import { buildArchitectureChangeBundle } from "@/lib/terraform-security";
import { User, AwsAccountConnection, LiveScanResult, AuditLogEntry, PRSummary } from "@/lib/types";

export interface ArchitectureProposalRequest {
  layer: string;
  legacyService: string;
  recommendedService: string;
  legacyCost: number;
  recommendedCost: number;
  improvementSummary: string;
  targetHcl?: string;
  githubRepo?: string;
  githubToken?: string;
  githubBaseBranch?: string;
}

export interface ArchitectureProposalResponse {
  ok: boolean;
  githubCreated: boolean;
  pr: PRSummary;
  hclContent: string;
  filePath: string;
  securityChecks: Array<{ ruleId: string; name: string; passed: boolean; detail: string }>;
  auditLogs: AuditLogEntry[];
}

export interface ActiveAwsCredentials {
  authMethod: "keys" | "role";
  accessKeyId?: string;
  secretAccessKey?: string;
  roleArn?: string;
  region: string;
  aiEngine: "bedrock" | "gemini";
  accountName?: string;
  azureDbUrl?: string;
}

interface PasswordResetRequest {
  email: string;
  token: string;
  expiresAt: number;
}

interface OAuthAvailability {
  google: boolean;
  github: boolean;
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  awsConnection: AwsAccountConnection | null;
  liveScan: LiveScanResult | null;
  hasSessionCredentials: boolean;
  isSandboxMode: boolean;
  oauthEnabled: OAuthAvailability;
  login: (email: string, password?: string) => Promise<boolean>;
  signup: (email: string, password?: string, name?: string) => Promise<boolean>;
  loginWithSocial: (
    provider: "google" | "github",
    profile?: { name: string; email: string; avatarUrl?: string }
  ) => Promise<"redirected" | "signed_in">;
  requestPasswordReset: (
    email: string
  ) => Promise<{
    success: boolean;
    resetLink: string;
    token: string;
    delivered?: boolean;
    gmailInboxUrl?: string;
    note?: string;
    error?: string;
  }>;
  resetPassword: (email: string, token: string, newPassword: string) => Promise<boolean>;
  logout: () => void;
  connectAndScanAws: (creds: ActiveAwsCredentials) => Promise<LiveScanResult>;
  runLiveScan: () => Promise<LiveScanResult>;
  proposeArchitectureChange: (req: ArchitectureProposalRequest) => Promise<ArchitectureProposalResponse>;
  appendAuditLog: (entry: AuditLogEntry) => void;
  sandboxPrs: PRSummary[];
  sandboxAuditLogs: AuditLogEntry[];
  updateLivePrStatus: (prNumber: number) => void;
  saveAwsConnection: (conn: AwsAccountConnection) => void;
  disconnectAws: () => void;
  loadSandboxData: () => void;
}

const SANDBOX_AWS_CONN: AwsAccountConnection = {
  accountId: "128949014901",
  accountName: "Production-FinOps-Sandbox",
  roleArn: "arn:aws:iam::128949014901:role/CostPilotReadOnlyScanner",
  region: "us-east-1",
  aiEngine: "bedrock",
  azureDbUrl: "postgresql://costpilot:***@costpilot-azure.postgres.database.azure.com:5432/costpilot",
  connectedAt: new Date().toISOString(),
  lastScanAt: new Date().toISOString(),
  status: "connected",
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function getUserAwsStorageKey(email?: string | null): string {
  return email ? `costpilot_aws_${email.toLowerCase()}` : "costpilot_aws";
}

function AuthStateProvider({ children }: { children: React.ReactNode }) {
  const { data: session, status: sessionStatus } = useSession();
  const [user, setUser] = useState<User | null>(null);
  const [awsConnection, setAwsConnection] = useState<AwsAccountConnection | null>(null);
  const [sessionCreds, setSessionCreds] = useState<ActiveAwsCredentials | null>(null);
  const [sandboxPrs, setSandboxPrs] = useState<PRSummary[]>([]);
  const [sandboxAuditLogs, setSandboxAuditLogs] = useState<AuditLogEntry[]>([]);
  const [isSandboxMode, setIsSandboxMode] = useState<boolean>(false);
  const [oauthEnabled, setOauthEnabled] = useState<OAuthAvailability>({
    google: false,
    github: false,
  });
  const [mounted, setMounted] = useState(false);

  // Detect configured NextAuth OAuth providers (Google / GitHub) without hardcoding secrets in client
  useEffect(() => {
    fetch("/api/auth/providers")
      .then((res) => (res.ok ? res.json() : null))
      .then((providers) => {
        if (providers) {
          setOauthEnabled({
            google: Boolean(providers.google),
            github: Boolean(providers.github),
          });
        }
      })
      .catch(() => {
        // Ignore network errors and keep fallback enabled
      });
  }, []);

  // Load persisted AWS & user state from localStorage scoped per user
  useEffect(() => {
    const savedUser = localStorage.getItem("costpilot_user");
    const savedSandbox = localStorage.getItem("costpilot_sandbox");
    let parsedUser: User | null = null;

    if (savedUser) {
      try {
        parsedUser = JSON.parse(savedUser) as User;
        setUser(parsedUser);
      } catch {
        setUser(null);
      }
    }

    const storageKey = getUserAwsStorageKey(parsedUser?.email);
    const savedAws = localStorage.getItem(storageKey);

    if (savedAws) {
      try {
        setAwsConnection(JSON.parse(savedAws));
      } catch {
        setAwsConnection(null);
      }
    }

    if (savedSandbox === "true") {
      setIsSandboxMode(true);
    }

    setMounted(true);
  }, []);

  // Hydrate authenticated NextAuth session (Google / GitHub OAuth) into app user state
  useEffect(() => {
    if (sessionStatus !== "authenticated" || !session?.user?.email) return;

    const sessionUser = session.user as {
      name?: string | null;
      email?: string | null;
      image?: string | null;
      provider?: string;
    };
    const email = sessionUser.email || "";
    const provider: "google" | "github" | "email" =
      sessionUser.provider === "google"
        ? "google"
        : sessionUser.provider === "github"
        ? "github"
        : "email";

    const storageKey = getUserAwsStorageKey(email);
    let userConn: AwsAccountConnection | null = null;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) userConn = JSON.parse(raw) as AwsAccountConnection;
    } catch {
      userConn = null;
    }
    if (userConn && !awsConnection) {
      setAwsConnection(userConn);
    }

    const activeConn = awsConnection || userConn;
    const hydratedUser: User = {
      id: `usr-${provider}-${email.slice(0, 4) || "auth"}`,
      email,
      name: sessionUser.name || email.split("@")[0] || "FinOps User",
      role: "finops_lead",
      provider,
      avatarUrl: sessionUser.image || undefined,
      awsConnected: !!activeConn,
      connectedAccountId: activeConn?.accountId,
      azureDbConnected: !!activeConn?.azureDbUrl,
    };

    setUser(hydratedUser);
    localStorage.setItem("costpilot_user", JSON.stringify(hydratedUser));
  }, [sessionStatus, session, awsConnection]);

  const loadSavedAwsForUser = (userEmail: string): AwsAccountConnection | null => {
    try {
      const raw = localStorage.getItem(getUserAwsStorageKey(userEmail));
      return raw ? (JSON.parse(raw) as AwsAccountConnection) : null;
    } catch {
      return null;
    }
  };

  const hashPassword = async (plain: string): Promise<string> => {
    if (typeof window !== "undefined" && window.crypto?.subtle) {
      const encoded = new TextEncoder().encode(plain);
      const buf = await window.crypto.subtle.digest("SHA-256", encoded);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    return btoa(plain);
  };

  const login = async (email: string, password?: string): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password || "";
    if (!cleanEmail || cleanPassword.length < 8) {
      throw new Error("Enter your email and a password of at least 8 characters.");
    }

    const pwKey = `costpilot_pw_${cleanEmail}`;
    const storedHash = localStorage.getItem(pwKey);
    if (storedHash) {
      const candidate = await hashPassword(cleanPassword);
      if (candidate !== storedHash) {
        throw new Error("Incorrect password. Use Forgot? if you need to reset it.");
      }
    }

    const authRes = await signIn("email-login", {
      redirect: false,
      email: cleanEmail,
      password: cleanPassword,
      mode: "signin",
    });

    if (authRes?.error) {
      throw new Error(authRes.error);
    }

    const existingConn = loadSavedAwsForUser(cleanEmail);
    setAwsConnection(existingConn);
    setIsSandboxMode(false);
    localStorage.removeItem("costpilot_sandbox");
    const newUser: User = {
      id: `usr-${Date.now().toString().slice(-4)}`,
      email: cleanEmail,
      name: cleanEmail.split("@")[0].replace(".", " "),
      role: "finops_lead",
      provider: "email",
      awsConnected: !!existingConn,
      connectedAccountId: existingConn?.accountId,
      azureDbConnected: !!existingConn?.azureDbUrl,
    };
    setUser(newUser);
    localStorage.setItem("costpilot_user", JSON.stringify(newUser));
    return true;
  };

  const signup = async (email: string, password?: string, name?: string): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password || "";
    if (!cleanEmail || cleanPassword.length < 8) {
      throw new Error("Password must be at least 8 characters.");
    }

    const authRes = await signIn("email-login", {
      redirect: false,
      email: cleanEmail,
      password: cleanPassword,
      name: name || "",
      mode: "signup",
    });

    if (authRes?.error) {
      throw new Error(authRes.error);
    }

    const hash = await hashPassword(cleanPassword);
    localStorage.setItem(`costpilot_pw_${cleanEmail}`, hash);

    setAwsConnection(null);
    setSessionCreds(null);
    setIsSandboxMode(false);
    localStorage.removeItem("costpilot_sandbox");
    const newUser: User = {
      id: `usr-${Date.now().toString().slice(-4)}`,
      email: cleanEmail,
      name: name || cleanEmail.split("@")[0],
      role: "admin",
      provider: "email",
      awsConnected: false,
      azureDbConnected: false,
    };
    setUser(newUser);
    localStorage.setItem("costpilot_user", JSON.stringify(newUser));
    return true;
  };

  const loginWithSocial = async (
    provider: "google" | "github",
    profile?: { name: string; email: string; avatarUrl?: string }
  ): Promise<"redirected" | "signed_in"> => {
    // Use real NextAuth OAuth redirect when credentials are configured and no explicit demo profile was selected
    if (!profile) {
      let isLiveOAuth = oauthEnabled[provider];
      if (!isLiveOAuth) {
        try {
          const res = await fetch("/api/auth/providers");
          if (res.ok) {
            const providers = (await res.json()) as Record<string, unknown>;
            isLiveOAuth = Boolean(providers?.[provider]);
            if (providers) {
              setOauthEnabled({
                google: Boolean(providers.google),
                github: Boolean(providers.github),
              });
            }
          }
        } catch {
          // Keep fallback if providers check fails
        }
      }
      if (isLiveOAuth) {
        await signIn(provider, { callbackUrl: "/" });
        return "redirected";
      }
    }

    const defaultEmail =
      provider === "google" ? "bhargav.sai.cloud@gmail.com" : "bhargavv2@github.com";
    const defaultName = provider === "google" ? "Bhargav Sai" : "bhargavv2";
    const resolvedEmail = profile?.email || defaultEmail;
    const existingConn = loadSavedAwsForUser(resolvedEmail);
    setAwsConnection(existingConn);
    setIsSandboxMode(false);
    localStorage.removeItem("costpilot_sandbox");

    const newUser: User = {
      id: `usr-${provider}-${Date.now().toString().slice(-4)}`,
      email: resolvedEmail,
      name: profile?.name || defaultName,
      role: "finops_lead",
      provider,
      avatarUrl: profile?.avatarUrl,
      awsConnected: !!existingConn,
      connectedAccountId: existingConn?.accountId,
      azureDbConnected: !!existingConn?.azureDbUrl,
    };
    setUser(newUser);
    localStorage.setItem("costpilot_user", JSON.stringify(newUser));
    return "signed_in";
  };

  const requestPasswordReset = async (
    email: string
  ): Promise<{
    success: boolean;
    resetLink: string;
    token: string;
    delivered?: boolean;
    gmailInboxUrl?: string;
    note?: string;
    error?: string;
  }> => {
    const fallbackToken = `rst_${Math.random().toString(36).substring(2, 10)}${Date.now().toString(36)}`;
    const fallbackLink = `/reset-password?token=${fallbackToken}&email=${encodeURIComponent(email)}`;

    try {
      const res = await fetch("/api/auth/send-reset-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        delivered?: boolean;
        token?: string;
        resetLink?: string;
        gmailInboxUrl?: string;
        note?: string;
        error?: string;
      };

      const finalToken = data.token || fallbackToken;
      const finalLink =
        data.resetLink ||
        `/reset-password?token=${encodeURIComponent(finalToken)}&email=${encodeURIComponent(email)}`;

      // Save local fallback copy too
      const saved = localStorage.getItem("costpilot_reset_tokens");
      const tokens: Record<string, PasswordResetRequest> = saved ? JSON.parse(saved) : {};
      tokens[finalToken] = { email, token: finalToken, expiresAt: Date.now() + 60 * 60 * 1000 };
      localStorage.setItem("costpilot_reset_tokens", JSON.stringify(tokens));

      return {
        success: Boolean(data.success ?? res.ok),
        resetLink: finalLink,
        token: finalToken,
        delivered: Boolean(data.delivered),
        gmailInboxUrl: data.gmailInboxUrl || "https://mail.google.com/mail/u/0/#search/CostPilot",
        note: data.note,
        error: data.error,
      };
    } catch {
      return {
        success: false,
        resetLink: fallbackLink,
        token: fallbackToken,
        delivered: false,
        gmailInboxUrl: "https://mail.google.com",
        error: "Could not reach email API server.",
      };
    }
  };

  const resetPassword = async (
    email: string,
    token: string,
    newPassword: string
  ): Promise<boolean> => {
    if (token.startsWith("v1.")) {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, token, newPassword }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Invalid or expired password reset link.");
      }
    } else {
      const saved = localStorage.getItem("costpilot_reset_tokens");
      const tokens: Record<string, PasswordResetRequest> = saved ? JSON.parse(saved) : {};
      const request = tokens[token];
      if (!request) {
        throw new Error("Invalid or expired password reset link.");
      }
      if (Date.now() > request.expiresAt) {
        throw new Error("Password reset link has expired. Please request a new one.");
      }
      delete tokens[token];
      localStorage.setItem("costpilot_reset_tokens", JSON.stringify(tokens));
    }

    if (email) {
      const hash = await hashPassword(newPassword);
      localStorage.setItem(`costpilot_pw_${email.toLowerCase()}`, hash);
    }

    const savedUser = localStorage.getItem("costpilot_user");
    if (savedUser) {
      const parsed = JSON.parse(savedUser);
      if (parsed.email.toLowerCase() === email.toLowerCase()) {
        localStorage.setItem(
          "costpilot_user",
          JSON.stringify({ ...parsed, passwordUpdated: true })
        );
      }
    }

    return true;
  };

  const logout = () => {
    const storageKey = getUserAwsStorageKey(user?.email);
    setUser(null);
    setAwsConnection(null);
    setSessionCreds(null);
    setIsSandboxMode(false);
    localStorage.removeItem("costpilot_user");
    localStorage.removeItem(storageKey);
    localStorage.removeItem("costpilot_aws");
    localStorage.removeItem("costpilot_sandbox");
    if (sessionStatus === "authenticated") {
      void signOut({ redirect: false });
    }
  };

  const saveAwsConnection = (conn: AwsAccountConnection) => {
    const storageKey = getUserAwsStorageKey(user?.email);
    setAwsConnection(conn);
    setIsSandboxMode(false);
    localStorage.setItem(storageKey, JSON.stringify(conn));
    localStorage.removeItem("costpilot_sandbox");
    if (user) {
      const updatedUser = {
        ...user,
        awsConnected: true,
        connectedAccountId: conn.accountId,
        azureDbConnected: !!conn.azureDbUrl,
      };
      setUser(updatedUser);
      localStorage.setItem("costpilot_user", JSON.stringify(updatedUser));
    }
  };

  const executeScanWithCreds = async (creds: ActiveAwsCredentials): Promise<LiveScanResult> => {
    const res = await fetch("/api/aws/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(creds),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string; scan?: LiveScanResult };
    if (!res.ok || !data.ok || !data.scan) {
      throw new Error(data.error || "Failed to scan AWS account.");
    }

    const scan = data.scan;
    const maskedKeyPrefix = creds.accessKeyId
      ? `${creds.accessKeyId.slice(0, 4)}****${creds.accessKeyId.slice(-4)}`
      : undefined;

    const conn: AwsAccountConnection = {
      accountId: scan.accountId,
      accountName: creds.accountName?.trim() || `AWS #${scan.accountId}`,
      callerArn: scan.callerArn,
      roleArn: creds.authMethod === "role" ? creds.roleArn?.trim() || undefined : undefined,
      accessKeyId: creds.authMethod === "keys" ? maskedKeyPrefix : undefined,
      region: scan.primaryRegion,
      aiEngine: creds.aiEngine,
      azureDbUrl: creds.azureDbUrl?.trim() || undefined,
      connectedAt: awsConnection?.connectedAt || scan.scannedAt,
      lastScanAt: scan.scannedAt,
      status: "connected",
      liveScan: scan,
    };

    // Keep secret credentials strictly in memory for the current tab only (never persisted to localStorage)
    setSessionCreds(creds);
    saveAwsConnection(conn);
    return scan;
  };

  const connectAndScanAws = async (creds: ActiveAwsCredentials): Promise<LiveScanResult> => {
    return executeScanWithCreds(creds);
  };

  const runLiveScan = async (): Promise<LiveScanResult> => {
    if (!sessionCreds) {
      throw new Error("Please re-enter your AWS credentials in AWS Settings to run a fresh scan.");
    }
    return executeScanWithCreds(sessionCreds);
  };

  const appendAuditLog = (entry: AuditLogEntry) => {
    if (isSandboxMode || !awsConnection?.liveScan) {
      setSandboxAuditLogs((prev) => [entry, ...prev]);
      return;
    }
    const updatedConn: AwsAccountConnection = {
      ...awsConnection,
      liveScan: {
        ...awsConnection.liveScan,
        auditLogs: [entry, ...awsConnection.liveScan.auditLogs],
      },
    };
    saveAwsConnection(updatedConn);
  };

  const proposeArchitectureChange = async (
    req: ArchitectureProposalRequest
  ): Promise<ArchitectureProposalResponse> => {
    const accountId = awsConnection?.accountId || "128949014901";
    const region = awsConnection?.region || "us-east-1";

    // In Sample Demo Mode, preview Terraform diff & security guardrails locally without requiring a server session
    if (isSandboxMode || !awsConnection?.liveScan) {
      const bundle = buildArchitectureChangeBundle({
        accountId,
        region,
        layer: req.layer,
        legacyService: req.legacyService,
        recommendedService: req.recommendedService,
        legacyCost: Number(req.legacyCost ?? 0),
        recommendedCost: Number(req.recommendedCost ?? 0),
        improvementSummary: req.improvementSummary || "AWS Well-Architected efficiency upgrade",
        targetHcl: req.targetHcl,
      });
      setSandboxPrs((prev) => [bundle.pr, ...prev]);
      setSandboxAuditLogs((prev) => [...bundle.auditLogs, ...prev]);
      return {
        ok: true,
        githubCreated: false,
        pr: bundle.pr,
        hclContent: bundle.hclContent,
        filePath: bundle.filePath,
        securityChecks: bundle.securityChecks,
        auditLogs: bundle.auditLogs,
      };
    }

    const res = await fetch("/api/terraform/propose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountId,
        region,
        azureDbUrl: awsConnection?.azureDbUrl,
        ...req,
      }),
    });

    const data = (await res.json()) as Partial<ArchitectureProposalResponse> & {
      ok?: boolean;
      error?: string;
      auditLog?: AuditLogEntry;
    };

    if (!res.ok || !data.ok || !data.pr || !data.hclContent || !data.filePath) {
      if (data.auditLog) {
        appendAuditLog(data.auditLog);
      }
      throw new Error(data.error || "Failed to generate Terraform pull request.");
    }

    const proposal = data as ArchitectureProposalResponse;

    const updatedPrs = [proposal.pr, ...awsConnection.liveScan.prs];
    const updatedConn: AwsAccountConnection = {
      ...awsConnection,
      liveScan: {
        ...awsConnection.liveScan,
        prs: updatedPrs,
        auditLogs: [...proposal.auditLogs, ...awsConnection.liveScan.auditLogs],
        stats: {
          ...awsConnection.liveScan.stats,
          prs_open: updatedPrs.filter((p) => p.pr_status === "open").length,
        },
      },
    };
    saveAwsConnection(updatedConn);

    return proposal;
  };

  const updateLivePrStatus = (prNumber: number) => {
    const now = new Date().toISOString();
    if (!awsConnection?.liveScan) return;
    const targetPr = awsConnection.liveScan.prs.find((p) => p.pr_number === prNumber);
    const updatedPrs = awsConnection.liveScan.prs.map((p) =>
      p.pr_number === prNumber
        ? { ...p, pr_status: "merged" as const, merged_at: now }
        : p
    );
    const mergedCount = updatedPrs.filter((p) => p.pr_status === "merged").length;
    const openCount = updatedPrs.filter((p) => p.pr_status === "open").length;
    const mergeLog: AuditLogEntry = {
      id: `audit-merge-${prNumber}-${Date.now()}`,
      event_type: "github_pr_merged",
      resource_id: targetPr?.resource_id || `pr-${prNumber}`,
      resource_type: targetPr?.resource_type || null,
      severity: "success",
      actor: user?.email || "costpilot-reviewer",
      summary: `Approved PR #${prNumber} (${targetPr?.title || "Terraform fix"}) — ready for GitHub Actions terraform apply`,
      details: { prNumber, estimatedSavings: targetPr?.estimated_savings || 0 },
      created_at: now,
    };
    const updatedConn: AwsAccountConnection = {
      ...awsConnection,
      liveScan: {
        ...awsConnection.liveScan,
        prs: updatedPrs,
        auditLogs: [mergeLog, ...awsConnection.liveScan.auditLogs],
        stats: {
          ...awsConnection.liveScan.stats,
          prs_open: openCount,
          prs_merged: mergedCount,
        },
      },
    };
    saveAwsConnection(updatedConn);
  };

  const disconnectAws = () => {
    const storageKey = getUserAwsStorageKey(user?.email);
    setAwsConnection(null);
    setSessionCreds(null);
    setIsSandboxMode(false);
    localStorage.removeItem(storageKey);
    localStorage.removeItem("costpilot_aws");
    localStorage.removeItem("costpilot_sandbox");
    if (user) {
      const updatedUser = {
        ...user,
        awsConnected: false,
        connectedAccountId: undefined,
        azureDbConnected: false,
      };
      setUser(updatedUser);
      localStorage.setItem("costpilot_user", JSON.stringify(updatedUser));
    }
  };

  const loadSandboxData = () => {
    const activeUser: User = user || {
      id: "usr-sandbox-demo",
      email: "demo@costpilot.dev",
      name: "Demo Visitor",
      role: "finops_lead",
      provider: "email",
      awsConnected: true,
      connectedAccountId: SANDBOX_AWS_CONN.accountId,
      azureDbConnected: true,
    };
    const updatedUser = {
      ...activeUser,
      awsConnected: true,
      connectedAccountId: SANDBOX_AWS_CONN.accountId,
      azureDbConnected: true,
    };
    const storageKey = getUserAwsStorageKey(updatedUser.email);
    setUser(updatedUser);
    setAwsConnection(SANDBOX_AWS_CONN);
    setSessionCreds(null);
    setIsSandboxMode(true);
    localStorage.setItem("costpilot_user", JSON.stringify(updatedUser));
    localStorage.setItem(storageKey, JSON.stringify(SANDBOX_AWS_CONN));
    localStorage.setItem("costpilot_sandbox", "true");
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        awsConnection,
        liveScan: isSandboxMode ? null : awsConnection?.liveScan || null,
        hasSessionCredentials: !!sessionCreds,
        isSandboxMode,
        oauthEnabled,
        login,
        signup,
        loginWithSocial,
        requestPasswordReset,
        resetPassword,
        logout,
        connectAndScanAws,
        runLiveScan,
        proposeArchitectureChange,
        appendAuditLog,
        sandboxPrs,
        sandboxAuditLogs,
        updateLivePrStatus,
        saveAwsConnection,
        disconnectAws,
        loadSandboxData,
      }}
    >
      {mounted ? children : <div className="min-h-screen bg-[#09090b]" />}
    </AuthContext.Provider>
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <AuthStateProvider>{children}</AuthStateProvider>
    </SessionProvider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
