import { NextRequest, NextResponse } from "next/server";
import { Client } from "pg";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let client: Client | null = null;
  try {
    const body = (await req.json()) as { connectionString?: string };
    const connectionString = (body.connectionString || "").trim();

    if (!connectionString.startsWith("postgres://") && !connectionString.startsWith("postgresql://")) {
      return NextResponse.json(
        { ok: false, error: "Enter a valid postgresql:// or postgres:// connection string." },
        { status: 400 }
      );
    }

    const needsSsl =
      connectionString.includes("azure.com") ||
      connectionString.includes("sslmode=require") ||
      connectionString.includes("neon.tech") ||
      connectionString.includes("supabase");

    const started = Date.now();
    client = new Client({
      connectionString,
      connectionTimeoutMillis: 4500,
      ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    });

    await client.connect();
    const res = await client.query<{ version: string }>("SELECT version()");
    const latencyMs = Date.now() - started;

    return NextResponse.json({
      ok: true,
      latencyMs,
      version: res.rows[0]?.version?.split(",")[0] || "PostgreSQL connected",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Database connection failed";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  } finally {
    if (client) {
      await client.end().catch(() => {});
    }
  }
}
