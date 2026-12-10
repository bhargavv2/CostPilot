"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { SessionProvider, signIn, signOut, useSession } from "next-auth/react";
import { User, AwsAccountConnection } from "@/lib/types";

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
  isSandboxMode: boolean;
  oauthEnabled: OAuthAvailability;
  login: (email: string, password?: string) => Promise<boolean>;
  signup: (email: string, password?: string, name?: string) => Promise<boolean>;
  loginWithSocial: (
    provider: "google" | "github",
    profile?: { name: string; email: string; avatarUrl?: string }
  ) => Promise<boolean>;
  requestPasswordReset: (
    email: string
  ) => Promise<{
    success: boolean;
    resetLink: string;
    token: string;
    delivered?: boolean;
    gmailInboxUrl?: string;
  }>;
  resetPassword: (email: string, token: string, newPassword: string) => Promise<boolean>;
  logout: () => void;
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

function AuthStateProvider({ children }: { children: React.ReactNode }) {
  const { data: session, status: sessionStatus } = useSession();
  const [user, setUser] = useState<User | null>(null);
  const [awsConnection, setAwsConnection] = useState<AwsAccountConnection | null>(null);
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

  // Load persisted AWS & user state from localStorage
  useEffect(() => {
    const savedUser = localStorage.getItem("costpilot_user");
    const savedAws = localStorage.getItem("costpilot_aws");
    const savedSandbox = localStorage.getItem("costpilot_sandbox");

    if (savedUser) {
      try {
        setUser(JSON.parse(savedUser));
      } catch {
        setUser(null);
      }
    }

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
    const provider: "google" | "github" | "email" =
      sessionUser.provider === "google"
        ? "google"
        : sessionUser.provider === "github"
        ? "github"
        : "email";

    const hydratedUser: User = {
      id: `usr-${provider}-${sessionUser.email?.slice(0, 4) || "auth"}`,
      email: sessionUser.email || "",
      name: sessionUser.name || sessionUser.email?.split("@")[0] || "FinOps User",
      role: "finops_lead",
      provider,
      avatarUrl: sessionUser.image || undefined,
      awsConnected: !!awsConnection,
      connectedAccountId: awsConnection?.accountId,
      azureDbConnected: !!awsConnection?.azureDbUrl,
    };

    setUser(hydratedUser);
    localStorage.setItem("costpilot_user", JSON.stringify(hydratedUser));
  }, [sessionStatus, session, awsConnection]);

  const login = async (email: string): Promise<boolean> => {
    const newUser: User = {
      id: `usr-${Date.now().toString().slice(-4)}`,
      email,
      name: email.split("@")[0].replace(".", " "),
      role: "finops_lead",
      provider: "email",
      awsConnected: !!awsConnection,
      connectedAccountId: awsConnection?.accountId,
      azureDbConnected: !!awsConnection?.azureDbUrl,
    };
    setUser(newUser);
    localStorage.setItem("costpilot_user", JSON.stringify(newUser));
    return true;
  };

  const signup = async (email: string, _pass?: string, name?: string): Promise<boolean> => {
    const newUser: User = {
      id: `usr-${Date.now().toString().slice(-4)}`,
      email,
      name: name || email.split("@")[0],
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
  ): Promise<boolean> => {
    // Use real NextAuth OAuth redirect when credentials are configured and no explicit demo profile was selected
    if (!profile && oauthEnabled[provider]) {
      await signIn(provider, { callbackUrl: "/" });
      return true;
    }

    const defaultEmail =
      provider === "google" ? "bhargav.sai.cloud@gmail.com" : "bhargavv2@github.com";
    const defaultName = provider === "google" ? "Bhargav Sai" : "bhargavv2";

    const newUser: User = {
      id: `usr-${provider}-${Date.now().toString().slice(-4)}`,
      email: profile?.email || defaultEmail,
      name: profile?.name || defaultName,
      role: "finops_lead",
      provider,
      avatarUrl: profile?.avatarUrl,
      awsConnected: !!awsConnection,
      connectedAccountId: awsConnection?.accountId,
      azureDbConnected: !!awsConnection?.azureDbUrl,
    };
    setUser(newUser);
    localStorage.setItem("costpilot_user", JSON.stringify(newUser));
    return true;
  };

  const requestPasswordReset = async (
    email: string
  ): Promise<{
    success: boolean;
    resetLink: string;
    token: string;
    delivered?: boolean;
    gmailInboxUrl?: string;
  }> => {
    const token = `rst_${Math.random().toString(36).substring(2, 10)}${Date.now().toString(36)}`;
    const expiresAt = Date.now() + 60 * 60 * 1000;

    const saved = localStorage.getItem("costpilot_reset_tokens");
    const tokens: Record<string, PasswordResetRequest> = saved ? JSON.parse(saved) : {};
    tokens[token] = { email, token, expiresAt };
    localStorage.setItem("costpilot_reset_tokens", JSON.stringify(tokens));

    const resetLink = `/reset-password?token=${token}&email=${encodeURIComponent(email)}`;

    try {
      const res = await fetch("/api/auth/send-reset-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, token }),
      });
      const data = await res.json();
      return {
        success: true,
        resetLink,
        token,
        delivered: data.delivered,
        gmailInboxUrl: data.gmailInboxUrl || "https://mail.google.com",
      };
    } catch {
      return {
        success: true,
        resetLink,
        token,
        delivered: false,
        gmailInboxUrl: "https://mail.google.com",
      };
    }
  };

  const resetPassword = async (
    email: string,
    token: string,
    _newPassword: string
  ): Promise<boolean> => {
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
    setUser(null);
    setAwsConnection(null);
    setIsSandboxMode(false);
    localStorage.removeItem("costpilot_user");
    localStorage.removeItem("costpilot_aws");
    localStorage.removeItem("costpilot_sandbox");
    if (sessionStatus === "authenticated") {
      void signOut({ redirect: false });
    }
  };

  const saveAwsConnection = (conn: AwsAccountConnection) => {
    setAwsConnection(conn);
    setIsSandboxMode(false);
    localStorage.setItem("costpilot_aws", JSON.stringify(conn));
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

  const disconnectAws = () => {
    setAwsConnection(null);
    setIsSandboxMode(false);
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
    setAwsConnection(SANDBOX_AWS_CONN);
    setIsSandboxMode(true);
    localStorage.setItem("costpilot_aws", JSON.stringify(SANDBOX_AWS_CONN));
    localStorage.setItem("costpilot_sandbox", "true");
    if (user) {
      const updatedUser = {
        ...user,
        awsConnected: true,
        connectedAccountId: SANDBOX_AWS_CONN.accountId,
        azureDbConnected: true,
      };
      setUser(updatedUser);
      localStorage.setItem("costpilot_user", JSON.stringify(updatedUser));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        awsConnection,
        isSandboxMode,
        oauthEnabled,
        login,
        signup,
        loginWithSocial,
        requestPasswordReset,
        resetPassword,
        logout,
        saveAwsConnection,
        disconnectAws,
        loadSandboxData,
      }}
    >
      {mounted ? children : <div className="min-h-screen bg-[#07090e]" />}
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
