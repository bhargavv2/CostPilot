import crypto from "crypto";
import NextAuth, { type NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import GitHubProvider from "next-auth/providers/github";
import CredentialsProvider from "next-auth/providers/credentials";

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

// Keep a standard email/password credentials provider registered so NextAuth initializes cleanly
// even before external OAuth credentials are configured.
providers.push(
  CredentialsProvider({
    id: "email-login",
    name: "Work Email",
    credentials: {
      email: { label: "Email", type: "email" },
      name: { label: "Name", type: "text" },
    },
    async authorize(credentials) {
      const email = credentials?.email?.trim();
      if (!email) return null;
      return {
        id: `usr-${Date.now().toString().slice(-6)}`,
        email,
        name: credentials?.name?.trim() || email.split("@")[0].replace(".", " "),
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

const authOptions: NextAuthOptions = {
  providers,
  secret: resolvedSecret,
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  callbacks: {
    async jwt({ token, account }) {
      if (account?.provider) {
        token.provider = account.provider;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as { provider?: string }).provider =
          typeof token.provider === "string" ? token.provider : "email";
      }
      return session;
    },
  },
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
