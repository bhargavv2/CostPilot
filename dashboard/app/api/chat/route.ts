import { NextRequest, NextResponse } from "next/server";
import { ApiAuthError, requireApiSession } from "@/lib/auth-options";
import {
  ChatbotAwsContext,
  ChatTurn,
  redactChatbotText,
  runCostPilotChatbot,
} from "@/lib/chatbot";
import {
  hasSqlInjectionSignature,
  InvalidJsonError,
  PayloadTooLargeError,
  readJsonBodyWithLimit,
} from "@/lib/security";
import {
  incrementWorkflowMetric,
  recordHttpObservation,
  startTraceSpan,
} from "@/lib/telemetry";

export const runtime = "nodejs";
export const maxDuration = 20;

export async function POST(req: NextRequest) {
  const trace = startTraceSpan("api.chat", req.headers.get("traceparent"), {
    route: "/api/chat",
  });
  let statusCode = 200;
  try {
    await requireApiSession();

    const body = await readJsonBodyWithLimit<{
      question?: string;
      context?: ChatbotAwsContext;
      history?: ChatTurn[];
    }>(req, 32_768);

    const question = (body.question || "").trim();
    if (!question || question.length > 600) {
      statusCode = 400;
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_QUESTION",
          error: "Ask a question between 1 and 600 characters.",
        },
        { status: 400 }
      );
    }

    if (hasSqlInjectionSignature(question)) {
      statusCode = 400;
      return NextResponse.json(
        {
          ok: false,
          code: "UNSAFE_INPUT",
          error: "Question rejected due to unsafe character sequence.",
        },
        { status: 400 }
      );
    }

    const rawContext = body.context;
    const safeContext: ChatbotAwsContext = rawContext
      ? {
          connected: Boolean(rawContext.connected),
          mode: rawContext.mode === "live" ? "live" : rawContext.mode === "demo" ? "demo" : "unconnected",
          accountLabel: redactChatbotText(String(rawContext.accountLabel || "AWS Account")).slice(0, 64),
          region: redactChatbotText(String(rawContext.region || "us-east-1")).slice(0, 32),
          regionsScanned: Array.isArray(rawContext.regionsScanned)
            ? rawContext.regionsScanned.slice(0, 20).map((r) => String(r).slice(0, 32))
            : [],
          monthlySpend: Number(rawContext.monthlySpend) || 0,
          recommendedSpend: Number(rawContext.recommendedSpend) || 0,
          monthlySavings: Number(rawContext.monthlySavings) || 0,
          annualSavings: Number(rawContext.annualSavings) || 0,
          savingsPercentage: Number(rawContext.savingsPercentage) || 0,
          scoreBefore: Number(rawContext.scoreBefore) || 0,
          scoreAfter: Number(rawContext.scoreAfter) || 0,
          inventorySummary: {
            totalResources: Number(rawContext.inventorySummary?.totalResources) || 0,
            ec2Running: Number(rawContext.inventorySummary?.ec2Running) || 0,
            ec2Stopped: Number(rawContext.inventorySummary?.ec2Stopped) || 0,
            ebsUnattached: Number(rawContext.inventorySummary?.ebsUnattached) || 0,
            eipUnassociated: Number(rawContext.inventorySummary?.eipUnassociated) || 0,
            natTotal: Number(rawContext.inventorySummary?.natTotal) || 0,
            rdsTotal: Number(rawContext.inventorySummary?.rdsTotal) || 0,
          },
          topFindings: Array.isArray(rawContext.topFindings)
            ? rawContext.topFindings.slice(0, 6).map((f) => ({
                resourceType: redactChatbotText(String(f.resourceType || "")).slice(0, 24),
                resourceName: redactChatbotText(String(f.resourceName || "")).slice(0, 80),
                region: redactChatbotText(String(f.region || "")).slice(0, 32),
                monthlyCost: Number(f.monthlyCost) || 0,
                isProtected: Boolean(f.isProtected),
                issue: redactChatbotText(String(f.issue || "")).slice(0, 200),
              }))
            : [],
          upgrades: Array.isArray(rawContext.upgrades)
            ? rawContext.upgrades.slice(0, 5).map((u) => ({
                layer: redactChatbotText(String(u.layer || "")).slice(0, 40),
                legacyService: redactChatbotText(String(u.legacyService || "")).slice(0, 80),
                legacyCost: Number(u.legacyCost) || 0,
                recommendedService: redactChatbotText(String(u.recommendedService || "")).slice(0, 80),
                recommendedCost: Number(u.recommendedCost) || 0,
                improvementSummary: redactChatbotText(String(u.improvementSummary || "")).slice(0, 200),
              }))
            : [],
          trustedChecks: Array.isArray(rawContext.trustedChecks)
            ? rawContext.trustedChecks.slice(0, 5).map((t) => ({
                category: String(t.category || "").slice(0, 32),
                name: redactChatbotText(String(t.name || "")).slice(0, 80),
                status: String(t.status || "").slice(0, 32),
                potentialSavings: Number(t.potentialSavings) || 0,
                recommendation: redactChatbotText(String(t.recommendation || "")).slice(0, 200),
              }))
            : [],
        }
      : {
          connected: false,
          mode: "unconnected",
          accountLabel: "Not connected",
          region: "us-east-1",
          regionsScanned: [],
          monthlySpend: 0,
          recommendedSpend: 0,
          monthlySavings: 0,
          annualSavings: 0,
          savingsPercentage: 0,
          scoreBefore: 0,
          scoreAfter: 0,
          inventorySummary: {
            totalResources: 0,
            ec2Running: 0,
            ec2Stopped: 0,
            ebsUnattached: 0,
            eipUnassociated: 0,
            natTotal: 0,
            rdsTotal: 0,
          },
          topFindings: [],
          upgrades: [],
          trustedChecks: [],
        };

    const safeHistory: ChatTurn[] = Array.isArray(body.history)
      ? body.history
          .slice(-6)
          .filter((h) => h && (h.role === "user" || h.role === "assistant") && typeof h.text === "string")
          .map((h) => ({
            role: h.role,
            text: redactChatbotText(h.text.slice(0, 600)),
          }))
      : [];

    const result = await runCostPilotChatbot({
      question,
      context: safeContext,
      history: safeHistory,
      geminiApiKey: process.env.GEMINI_API_KEY,
    });

    incrementWorkflowMetric("chatbot", result.provider);
    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "X-Trace-Id": trace.span.traceId, traceparent: trace.traceparent } }
    );
  } catch (err: unknown) {
    if (
      err instanceof ApiAuthError ||
      err instanceof PayloadTooLargeError ||
      err instanceof InvalidJsonError
    ) {
      statusCode = err.statusCode;
      return NextResponse.json(
        { ok: false, code: "REQUEST_REJECTED", error: err.message },
        { status: err.statusCode, headers: { "X-Trace-Id": trace.span.traceId } }
      );
    }
    statusCode = 500;
    const message = err instanceof Error ? err.message : "Failed to generate insight response.";
    return NextResponse.json(
      { ok: false, code: "CHATBOT_ERROR", error: message },
      { status: 500, headers: { "X-Trace-Id": trace.span.traceId } }
    );
  } finally {
    const finished = trace.finish(statusCode >= 500 ? "ERROR" : "OK", { statusCode });
    recordHttpObservation("/api/chat", "POST", statusCode, finished.durationMs || 0);
  }
}
