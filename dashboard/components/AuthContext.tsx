"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { User, AwsAccountConnection } from "@/lib/types";

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  login: (email: string, password?: string) => Promise<boolean>;
  signup: (email: string, password?: string, name?: string) => Promise<boolean>;
  loginWithSocial: (
    provider: "google" | "github",
    profile?: { name: string; email: string; avatarUrl?: string }
  ) => Promise<boolean>;
  logout: () => void;
  awsConnection: AwsAccountConnection | null;
  saveAwsConnection: (conn: AwsAccountConnection) => void;
  disconnectAws: () => void;
}

const DEFAULT_USER: User = {
  id: "usr-001",
  email: "bhargav@costpilot.io",
  name: "Bhargav Sai",
  role: "finops_lead",
  provider: "email",
  awsConnected: true,
  connectedAccountId: "128949014901",
  azureDbConnected: true,
};

const DEFAULT_AWS_CONN: AwsAccountConnection = {
  accountId: "128949014901",
  accountName: "Production-FinOps-Hub",
  roleArn: "arn:aws:iam::128949014901:role/CostPilotReadOnlyScanner",
  region: "us-east-1",
  aiEngine: "bedrock",
  azureDbUrl: "postgresql://costpilot:***@costpilot-azure.postgres.database.azure.com:5432/costpilot",
  connectedAt: "2024-11-20T06:00:00Z",
  lastScanAt: "2024-11-24T06:00:00Z",
  status: "connected",
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [awsConnection, setAwsConnection] = useState<AwsAccountConnection | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const savedUser = localStorage.getItem("costpilot_user");
    const savedAws = localStorage.getItem("costpilot_aws");

    if (savedUser) {
      try {
        setUser(JSON.parse(savedUser));
      } catch (e) {
        setUser(DEFAULT_USER);
      }
    } else {
      // Default to demo user for seamless instant evaluation
      setUser(DEFAULT_USER);
    }

    if (savedAws) {
      try {
        setAwsConnection(JSON.parse(savedAws));
      } catch (e) {
        setAwsConnection(DEFAULT_AWS_CONN);
      }
    } else {
      setAwsConnection(DEFAULT_AWS_CONN);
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
      connectedAccountId: awsConnection?.accountId || "128949014901",
      azureDbConnected: true,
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
      awsConnected: true,
      connectedAccountId: awsConnection?.accountId || "128949014901",
      azureDbConnected: true,
    };
    setUser(newUser);
    localStorage.setItem("costpilot_user", JSON.stringify(newUser));
    return true;
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem("costpilot_user");
  };

  const saveAwsConnection = (conn: AwsAccountConnection) => {
    setAwsConnection(conn);
    localStorage.setItem("costpilot_aws", JSON.stringify(conn));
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
    localStorage.removeItem("costpilot_aws");
    if (user) {
      const updatedUser = { ...user, awsConnected: false, connectedAccountId: undefined };
      setUser(updatedUser);
      localStorage.setItem("costpilot_user", JSON.stringify(updatedUser));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        login,
        signup,
        loginWithSocial,
        logout,
        awsConnection,
        saveAwsConnection,
        disconnectAws,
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
