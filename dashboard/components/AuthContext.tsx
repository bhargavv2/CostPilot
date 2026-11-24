"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { User, AwsAccountConnection } from "@/lib/types";

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  awsConnection: AwsAccountConnection | null;
  isSandboxMode: boolean;
  login: (email: string, password?: string) => Promise<boolean>;
  signup: (email: string, password?: string, name?: string) => Promise<boolean>;
  loginWithSocial: (
    provider: "google" | "github",
    profile?: { name: string; email: string; avatarUrl?: string }
  ) => Promise<boolean>;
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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [awsConnection, setAwsConnection] = useState<AwsAccountConnection | null>(null);
  const [isSandboxMode, setIsSandboxMode] = useState<boolean>(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // Read from localStorage without auto-populating fake data
    const savedUser = localStorage.getItem("costpilot_user");
    const savedAws = localStorage.getItem("costpilot_aws");
    const savedSandbox = localStorage.getItem("costpilot_sandbox");

    if (savedUser) {
      try {
        setUser(JSON.parse(savedUser));
      } catch (e) {
        setUser(null);
      }
    } else {
      setUser(null); // Fresh visitor starts unauthenticated
    }

    if (savedAws) {
      try {
        setAwsConnection(JSON.parse(savedAws));
      } catch (e) {
        setAwsConnection(null);
      }
    } else {
      setAwsConnection(null); // Fresh user starts without connected AWS account
    }

    if (savedSandbox === "true") {
      setIsSandboxMode(true);
    }

    setMounted(true);
  }, []);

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

  const logout = () => {
    setUser(null);
    setAwsConnection(null);
    setIsSandboxMode(false);
    localStorage.removeItem("costpilot_user");
    localStorage.removeItem("costpilot_aws");
    localStorage.removeItem("costpilot_sandbox");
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
        login,
        signup,
        loginWithSocial,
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

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
