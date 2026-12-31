import { NextRequest, NextResponse } from "next/server";
import { checkApiRateLimit, extractClientIp } from "@/lib/rate-limit";

const CSP_VALUE = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://accounts.google.com https://github.com https://api.github.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com https://github.com",
].join("; ");

const STATIC_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["X-Frame-Options", "DENY"],
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"],
  ["X-DNS-Prefetch-Control", "off"],
  ["Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload"],
  ["Content-Security-Policy", CSP_VALUE],
];

function applySecurityHeaders(response: NextResponse): NextResponse {
  for (let i = 0; i < STATIC_SECURITY_HEADERS.length; i += 1) {
    const [k, v] = STATIC_SECURITY_HEADERS[i];
    response.headers.set(k, v);
  }
  return response;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/api/")) {
    const clientIp = extractClientIp(req.headers);
    const decision = await checkApiRateLimit(pathname, clientIp);

    if (!decision.allowed) {
      const status = decision.failClosed ? 503 : 429;
      const blocked = NextResponse.json(
        {
          ok: false,
          code: decision.failClosed ? "RATE_LIMITER_UNAVAILABLE" : "RATE_LIMIT_EXCEEDED",
          error: decision.failClosed
            ? `Distributed security rate limiter unavailable for ${decision.tier}. Retry after ${decision.retryAfterSeconds}s.`
            : `Too many requests to ${decision.tier}. Retry after ${decision.retryAfterSeconds}s.`,
          retryAfterSeconds: decision.retryAfterSeconds,
          backend: decision.backend,
        },
        { status }
      );
      blocked.headers.set("Retry-After", String(decision.retryAfterSeconds));
      blocked.headers.set("X-RateLimit-Limit", String(decision.limit));
      blocked.headers.set("X-RateLimit-Remaining", "0");
      blocked.headers.set("X-RateLimit-Reset", String(Math.floor(decision.resetAtMs / 1000)));
      blocked.headers.set("X-RateLimit-Backend", decision.backend);
      return applySecurityHeaders(blocked);
    }

    const res = NextResponse.next();
    res.headers.set("X-RateLimit-Limit", String(decision.limit));
    res.headers.set("X-RateLimit-Remaining", String(decision.remaining));
    res.headers.set("X-RateLimit-Reset", String(Math.floor(decision.resetAtMs / 1000)));
    res.headers.set("X-RateLimit-Backend", decision.backend);
    return applySecurityHeaders(res);
  }

  return applySecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
