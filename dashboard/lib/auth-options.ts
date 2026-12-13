import crypto from "crypto";
import { getServerSession, type NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import GitHubProvider from "next-auth/providers/github";
import CredentialsProvider from "next-auth/providers/credentials";
import {
  getPgPool,
  hashPasswordScrypt,
  hasWriteRole,
  isValidEmail,
  validatePostgresUrl,
  verifyPasswordScrypt,
} from "./security";

export type UserRole = "admin" | "finops_lead" | "viewer";

export interface AuthenticatedApiSession {
  email: string;
  name: string;
  role: UserRole;
  provider: string;
}

const providers: NextAuthOptions["providers"] = [];

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    })
  );
}

if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
  providers.push(
    GitHubProvider({
      clientId: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
    })
  );
}

let usersTableInitialized = false;

async function ensureUsersTable(dbUrl: string): Promise<void> {
  if (usersTableInitialized) return;
  const pool = getPgPool(dbUrl);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id                    UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
      email                 VARCHAR(255) NOT NULL UNIQUE,
      name                  VARCHAR(128) NOT NULL,
      password_hash         TEXT,
      role                  VARCHAR(32)  NOT NULL DEFAULT 'finops_lead',
      provider              VARCHAR(32)  NOT NULL DEFAULT 'email',
      failed_login_attempts INT          NOT NULL DEFAULT 0,
      locked_until          TIMESTAMPTZ,
      created_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
      updated_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW()
    )
  `);
  usersTableInitialized = true;
}

providers.push(
  CredentialsProvider({
    id: "email-login",
    name: "Work Email",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
      name: { label: "Name", type: "text" },
      mode: { label: "Mode", type: "text" },
    },
    async authorize(credentials) {
      const email = (credentials?.email || "").trim().toLowerCase();
      const password = credentials?.password || "";
      const mode = credentials?.mode === "signup" ? "signup" : "signin";

      if (!isValidEmail(email)) {
        throw new Error("Please enter a valid work email address.");
      }

      if (password.length < 8) {
        throw new Error("Password must be at least 8 characters.");
      }

      const dbUrl = (process.env.DATABASE_URL || "").trim();
      const dbValidation = dbUrl ? validatePostgresUrl(dbUrl) : { valid: false };

      if (dbUrl && dbValidation.valid && dbValidation.sanitizedUrl) {
        const pool = getPgPool(dbValidation.sanitizedUrl);
        await ensureUsersTable(dbValidation.sanitizedUrl);

        if (mode === "signup") {
          const existing = await pool.query<{ id: string }>(
            "SELECT id FROM users WHERE email = $1 LIMIT 1",
            [email]
          );
          if (existing.rows.length > 0) {
            throw new Error("An account with this email already exists. Please sign in.");
          }

          const displayName =
            credentials?.name?.trim().slice(0, 120) || email.split("@")[0].replace(".", " ");
          const hash = hashPasswordScrypt(password);
          const inserted = await pool.query<{ id: string; role: string }>(
            `INSERT INTO users (email, name, password_hash, role, provider)
             VALUES ($1, $2, $3, 'admin', 'email')
             RETURNING id, role`,
            [email, displayName, hash]
          );

          return {
            id: inserted.rows[0].id,
            email,
            name: displayName,
            role: (inserted.rows[0].role as UserRole) || "admin",
          };
        }

        // Sign-in against PostgreSQL salted scrypt verifier + brute-force lockout
        const userRes = await pool.query<{
          id: string;
          email: string;
          name: string;
          password_hash: string | null;
          role: string;
          failed_login_attempts: number;
          locked_until: string | null;
        }>(
          `SELECT id, email, name, password_hash, role, failed_login_attempts, locked_until
             FROM users
            WHERE email = $1
            LIMIT 1`,
          [email]
        );

        const row = userRes.rows[0];
        if (!row || !row.password_hash) {
          throw new Error("Invalid email or password.");
        }

        if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
          throw new Error(
            "Account temporarily locked due to repeated failed attempts. Reset your password or retry in 15 minutes."
          );
        }

        const matched = verifyPasswordScrypt(password, row.password_hash);
        if (!matched) {
          const nextAttempts = (row.failed_login_attempts || 0) + 1;
          const lockDuration = nextAttempts >= 5 ? "15 minutes" : null;
          await pool.query(
            `UPDATE users
                SET failed_login_attempts = $1,
                    locked_until = CASE WHEN $2::text IS NOT NULL THEN NOW() + INTERVAL '15 minutes' ELSE NULL END,
                    updated_at = NOW()
              WHERE id = $3`,
            [nextAttempts, lockDuration, row.id]
          );
          throw new Error("Invalid email or password.");
        }

        await pool.query(
          `UPDATE users
              SET failed_login_attempts = 0,
                  locked_until = NULL,
                  updated_at = NOW()
            WHERE id = $1`,
          [row.id]
        );

        return {
          id: row.id,
          email: row.email,
          name: row.name,
          role: (row.role as UserRole) || "finops_lead",
        };
      }

      // Stateless serverless fallback when no DATABASE_URL is attached yet
      const displayName =
        credentials?.name?.trim().slice(0, 120) || email.split("@")[0].replace(".", " ");
      return {
        id: `usr-${crypto.createHash("sha256").update(email).digest("hex").slice(0, 12)}`,
        email,
        name: displayName,
        role: mode === "signup" ? "admin" : "finops_lead",
      };
    },
  })
);

const resolvedSecret =
  process.env.NEXTAUTH_SECRET ||
  process.env.AUTH_SECRET ||
  crypto
    .createHash("sha256")
    .update(process.env.VERCEL_URL || process.env.VERCEL_GIT_COMMIT_SHA || "costpilot-local-preview")
    .digest("hex");

export const authOptions: NextAuthOptions = {
  providers,
  secret: resolvedSecret,
  session: {
    strategy: "jwt",
    maxAge: 8 * 60 * 60, // 8-hour session lifetime
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  callbacks: {
    async signIn({ user, account }) {
      const email = user.email?.trim().toLowerCase();
      if (!email) return false;

      // Persist/sync OAuth users to Postgres when DATABASE_URL is connected
      const dbUrl = (process.env.DATABASE_URL || "").trim();
      const dbValidation = dbUrl ? validatePostgresUrl(dbUrl) : { valid: false };
      if (account && account.provider !== "email-login" && dbUrl && dbValidation.valid && dbValidation.sanitizedUrl) {
        try {
          await ensureUsersTable(dbValidation.sanitizedUrl);
          const pool = getPgPool(dbValidation.sanitizedUrl);
          await pool.query(
            `INSERT INTO users (email, name, role, provider)
             VALUES ($1, $2, 'finops_lead', $3)
             ON CONFLICT (email) DO UPDATE SET
               name = EXCLUDED.name,
               provider = EXCLUDED.provider,
               updated_at = NOW()`,
            [email, (user.name || email.split("@")[0]).slice(0, 120), account.provider]
          );
        } catch {
          // Do not block OAuth sign-in on non-critical DB sync errors
        }
      }
      return true;
    },
    async jwt({ token, user, account }) {
      if (account?.provider) {
        token.provider = account.provider;
      }
      const userWithRole = user as { role?: string } | undefined;
      if (userWithRole?.role) {
        token.role = userWithRole.role;
      } else if (!token.role) {
        token.role = "finops_lead";
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        const typedUser = session.user as { provider?: string; role?: UserRole };
        typedUser.provider = typeof token.provider === "string" ? token.provider : "email";
        typedUser.role = (token.role as UserRole) || "finops_lead";
      }
      return session;
    },
  },
};

export class ApiAuthError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export async function requireApiSession(
  options: { requireWrite?: boolean } = {}
): Promise<AuthenticatedApiSession> {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email?.trim().toLowerCase();

  if (!email) {
    throw new ApiAuthError(
      401,
      "UNAUTHORIZED",
      "Authentication required. Please sign in to perform this action."
    );
  }

  const typedUser = session?.user as { name?: string | null; role?: UserRole; provider?: string };
  const role: UserRole = typedUser.role || "finops_lead";

  if (options.requireWrite && !hasWriteRole(role)) {
    throw new ApiAuthError(
      403,
      "FORBIDDEN_ROLE",
      "Your read-only viewer role is not authorized to propose infrastructure modifications."
    );
  }

  return {
    email,
    name: typedUser.name || email.split("@")[0],
    role,
    provider: typedUser.provider || "email",
  };
}
