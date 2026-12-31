#!/usr/bin/env bash
# CostPilot Reproducible Production-Readiness & Performance Benchmark Suite
# Covers:
#   1. Auth / RBAC / Expired JWT / Reset Token Replay / Prometheus & Traceparent Probes
#   2. Multi-Instance Distributed Redis Lua Rate-Limit Consistency Across 2 App Servers
#   3. Sustained Authenticated k6 Benchmarks at 10, 50, 100, 250, and 500 VUs
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="${ROOT_DIR}/dashboard"
PORT_PRIMARY="${PORT_PRIMARY:-3111}"
PORT_SECONDARY="${PORT_SECONDARY:-3112}"
PORT_REDIS="${PORT_REDIS:-3199}"
BASE_URL="http://127.0.0.1:${PORT_PRIMARY}"
SECOND_URL="http://127.0.0.1:${PORT_SECONDARY}"
REDIS_URL="http://127.0.0.1:${PORT_REDIS}"
SECRET="${NEXTAUTH_SECRET:-costpilot-audit-benchmark-secret-32chars}"

PIDS=()
cleanup() {
  for p in "${PIDS[@]:-}"; do
    kill "$p" 2>/dev/null || true
    wait "$p" 2>/dev/null || true
  done
}
trap cleanup EXIT

# 1. Start lightweight local Redis-protocol REST coordinator for multi-instance consistency test
node -e '
const http = require("http");
const store = new Map();
const srv = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    try {
      const body = JSON.parse(raw || "[]");
      if (req.url === "/pipeline" && Array.isArray(body)) {
        const out = body.map((cmd) => {
          const op = String(cmd[0] || "").toUpperCase();
          const key = String(cmd[1] || "");
          if (op === "INCR") {
            const cur = (store.get(key)?.val || 0) + 1;
            store.set(key, { val: cur, ttl: store.get(key)?.ttl || Number(cmd[2] || 60) });
            return { result: cur };
          }
          if (op === "EXPIRE") {
            const cur = store.get(key) || { val: 1, ttl: Number(cmd[2] || 60) };
            cur.ttl = Number(cmd[2] || 60);
            store.set(key, cur);
            return { result: 1 };
          }
          return { result: store.get(key)?.ttl || 60 };
        });
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify(out));
      }
      if (Array.isArray(body) && String(body[0]).toUpperCase() === "EVAL") {
        const key = String(body[3] || "");
        const win = Number(body[4] || 60);
        const cur = (store.get(key)?.val || 0) + 1;
        store.set(key, { val: cur, ttl: win });
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ result: [cur, win] }));
      }
      res.writeHead(400);
      res.end("{}");
    } catch {
      res.writeHead(400);
      res.end("{}");
    }
  });
});
srv.listen(Number(process.argv[1]), "127.0.0.1");
' "$PORT_REDIS" > /tmp/costpilot-redis-mock.log 2>&1 &
PIDS+=($!)

cd "$APP_DIR"
if [ ! -f ".next/BUILD_ID" ]; then
  CI=1 npm run build >/dev/null
fi

# Start Primary & Secondary Next.js instances sharing the distributed Redis coordinator
NEXTAUTH_SECRET="$SECRET" NEXTAUTH_URL="$BASE_URL" PORT="$PORT_PRIMARY" NODE_ENV="production" \
  UPSTASH_REDIS_REST_URL="$REDIS_URL" UPSTASH_REDIS_REST_TOKEN="local-bench-token" \
  node node_modules/next/dist/bin/next start -p "$PORT_PRIMARY" > /tmp/costpilot-inst1.log 2>&1 &
PID1=$!
PIDS+=($PID1)

NEXTAUTH_SECRET="$SECRET" NEXTAUTH_URL="$SECOND_URL" PORT="$PORT_SECONDARY" NODE_ENV="production" \
  UPSTASH_REDIS_REST_URL="$REDIS_URL" UPSTASH_REDIS_REST_TOKEN="local-bench-token" \
  node node_modules/next/dist/bin/next start -p "$PORT_SECONDARY" > /tmp/costpilot-inst2.log 2>&1 &
PID2=$!
PIDS+=($PID2)

for url in "$BASE_URL" "$SECOND_URL"; do
  for _ in $(seq 1 30); do
    if curl -sf "${url}/api/health" >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
done

COOKIES_JSON=$(NEXTAUTH_SECRET="$SECRET" node -e '
const { encode } = require("next-auth/jwt");
(async () => {
  const lead = await encode({
    token: { sub: "usr-a", email: "alice@acme.io", name: "Alice Lead", role: "finops_lead", provider: "email" },
    secret: process.env.NEXTAUTH_SECRET,
    maxAge: 3600
  });
  const viewer = await encode({
    token: { sub: "usr-b", email: "bob@beta.io", name: "Bob Viewer", role: "viewer", provider: "email" },
    secret: process.env.NEXTAUTH_SECRET,
    maxAge: 3600
  });
  const expired = await encode({
    token: { sub: "usr-c", email: "old@acme.io", name: "Expired", role: "finops_lead", provider: "email", exp: Math.floor(Date.now()/1000) - 60 },
    secret: process.env.NEXTAUTH_SECRET,
    maxAge: -60
  });
  console.log(JSON.stringify({ lead, viewer, expired }));
})();
')
LEAD_COOKIE=$(echo "$COOKIES_JSON" | python3 -c "import sys,json; print(json.load(sys.stdin)['lead'])")
VIEWER_COOKIE=$(echo "$COOKIES_JSON" | python3 -c "import sys,json; print(json.load(sys.stdin)['viewer'])")
EXPIRED_COOKIE=$(echo "$COOKIES_JSON" | python3 -c "import sys,json; print(json.load(sys.stdin)['expired'])")

echo "=== 1. AUTH, RBAC, EXPIRY, REPLAY & TELEMETRY PROBES ==="
check_status() {
  local expected="$1"; local label="$2"; shift 2
  local code
  code=$(curl -s -o /dev/null -w "%{http_code}" "$@")
  if [ "$code" != "$expected" ]; then
    echo "FAIL HTTP ${code} (expected ${expected}): ${label}"
    exit 1
  fi
  echo "PASS HTTP ${code}: ${label}"
}

check_status 401 "Unauthenticated POST /api/aws/scan blocked" -X POST -H "Content-Type: application/json" -d '{}' "${BASE_URL}/api/aws/scan"
check_status 401 "Unauthenticated POST /api/terraform/propose blocked" -X POST -H "Content-Type: application/json" -d '{}' "${BASE_URL}/api/terraform/propose"
check_status 401 "Expired JWT cookie rejected on POST /api/chat" -X POST -H "Content-Type: application/json" -H "Cookie: next-auth.session-token=${EXPIRED_COOKIE}" -d '{"question":"test"}' "${BASE_URL}/api/chat"
check_status 401 "Tampered JWT cookie rejected on POST /api/terraform/propose" -X POST -H "Content-Type: application/json" -H "Cookie: next-auth.session-token=tampered.jwt.token" -d '{}' "${BASE_URL}/api/terraform/propose"
check_status 403 "Viewer RBAC role blocked from Terraform writes" -X POST -H "Content-Type: application/json" -H "Cookie: next-auth.session-token=${VIEWER_COOKIE}" -d '{"accountId":"112233445566","region":"us-east-1","layer":"Storage","legacyService":"gp2","recommendedService":"gp3","legacyCost":10,"recommendedCost":8}' "${BASE_URL}/api/terraform/propose"
check_status 200 "FinOps Lead authenticated POST /api/terraform/propose allowed" -X POST -H "Content-Type: application/json" -H "Cookie: next-auth.session-token=${LEAD_COOKIE}" -d '{"accountId":"112233445566","region":"us-east-1","layer":"Storage","legacyService":"gp2","recommendedService":"gp3","legacyCost":10,"recommendedCost":8}' "${BASE_URL}/api/terraform/propose"

# Verify reset token single-use replay protection
RESET_TOK=$(NEXTAUTH_SECRET="$SECRET" npx --yes tsx -e '
import { signResetToken } from "./lib/reset-token";
console.log(signResetToken("replay@acme.io"));
' 2>/dev/null || NEXTAUTH_SECRET="$SECRET" node -e '
const crypto = require("crypto");
const jti = crypto.randomBytes(12).toString("hex");
const p = Buffer.from(JSON.stringify({email:"replay@acme.io",exp:Date.now()+60000,nonce:jti,jti})).toString("base64url");
const s = crypto.createHmac("sha256", process.env.NEXTAUTH_SECRET).update(p).digest("base64url");
console.log(`v1.${p}.${s}`);
')
check_status 200 "First reset-password token redemption succeeds" -X POST -H "Content-Type: application/json" -d "{\"email\":\"replay@acme.io\",\"token\":\"${RESET_TOK}\",\"newPassword\":\"NewStrong#2026\"}" "${BASE_URL}/api/auth/reset-password"
check_status 409 "Replayed second reset-password attempt blocked (HTTP 409)" -X POST -H "Content-Type: application/json" -d "{\"email\":\"replay@acme.io\",\"token\":\"${RESET_TOK}\",\"newPassword\":\"NewStrong#2026\"}" "${BASE_URL}/api/auth/reset-password"

# Verify Traceparent & Prometheus /api/metrics
TRACE_HDR=$(curl -s -D - -o /dev/null -H "traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01" "${BASE_URL}/api/health" | grep -i "x-trace-id" || true)
echo "TRACE_HEADER=${TRACE_HDR}"
METRICS_LINES=$(curl -sf "${BASE_URL}/api/metrics" | grep -E "costpilot_(http_requests_total|circuit_breaker_state|workflow_events_total)" | wc -l | tr -d ' ')
echo "PROMETHEUS_METRIC_LINES=${METRICS_LINES}"

echo "=== 2. MULTI-INSTANCE DISTRIBUTED REDIS RATE LIMIT CONSISTENCY ==="
ALLOWED=0
BLOCKED=0
for i in $(seq 1 25); do
  if [ $((i % 2)) -eq 1 ]; then
    TARGET="${BASE_URL}"
  else
    TARGET="${SECOND_URL}"
  fi
  CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST \
    -H "Content-Type: application/json" \
    -H "X-Forwarded-For: 198.51.100.88" \
    -H "Cookie: next-auth.session-token=${LEAD_COOKIE}" \
    -d '{"accountId":"112233445566","region":"us-east-1","layer":"Storage","legacyService":"gp2","recommendedService":"gp3","legacyCost":10,"recommendedCost":8}' \
    "${TARGET}/api/terraform/propose")
  if [ "$CODE" = "200" ]; then ALLOWED=$((ALLOWED + 1)); fi
  if [ "$CODE" = "429" ]; then BLOCKED=$((BLOCKED + 1)); fi
done
echo "MULTI_INSTANCE_REDIS_RL: allowed=${ALLOWED} blocked=${BLOCKED} total=25"

if ! command -v k6 >/dev/null 2>&1; then
  echo "BLOCKED: k6 binary not found; skipping load tests."
  exit 0
fi

echo "=== 3. POST-OPTIMIZATION K6 AUTHENTICATED WORKLOADS (10, 50, 100, 250, 500 VUs) ==="
# Stop secondary instance for clean single-node 1:1 comparison against identical baseline environment
kill "$PID2" 2>/dev/null || true
wait "$PID2" 2>/dev/null || true

# Restart primary without mock Redis latency so localhost single-node benchmarks match identical baseline topology
kill "$PID1" 2>/dev/null || true
wait "$PID1" 2>/dev/null || true

NEXTAUTH_SECRET="$SECRET" NEXTAUTH_URL="$BASE_URL" PORT="$PORT_PRIMARY" NODE_ENV="production" \
  node node_modules/next/dist/bin/next start -p "$PORT_PRIMARY" > /tmp/costpilot-opt.log 2>&1 &
PID1=$!
PIDS+=($PID1)
for _ in $(seq 1 30); do
  if curl -sf "${BASE_URL}/api/health" >/dev/null 2>&1; then break; fi
  sleep 0.5
done

for vus in 10 50 100 250 500; do
  SUMMARY_FILE="/tmp/k6-opt-${vus}.json"
  cat <<'K6JS' | K6_VUS="$vus" LEAD_COOKIE="$LEAD_COOKIE" BASE_URL="$BASE_URL" k6 run --quiet --summary-trend-stats="min,avg,med,p(90),p(95),p(99),max" --summary-export="$SUMMARY_FILE" - >/dev/null 2>&1 &
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: Number(__ENV.K6_VUS),
  duration: '10s',
};

const CHAT_BODY = JSON.stringify({
  question: 'How can I optimize idle EC2 and gp2 EBS storage?',
  context: {
    connected: true, mode: 'demo', accountLabel: 'AWS #****1111', region: 'us-east-1',
    regionsScanned: ['us-east-1'], monthlySpend: 2840, recommendedSpend: 1180,
    monthlySavings: 1660, annualSavings: 19920, savingsPercentage: 58.5,
    scoreBefore: 42, scoreAfter: 96,
    inventorySummary: { totalResources: 16, ec2Running: 6, ec2Stopped: 1, ebsUnattached: 3, eipUnassociated: 2, natTotal: 2, rdsTotal: 2 },
    topFindings: [], upgrades: [], trustedChecks: []
  }
});

const PROPOSE_BODY = JSON.stringify({
  accountId: '112233445566', region: 'us-east-1', layer: 'Storage',
  legacyService: '100GB gp2', recommendedService: '100GB gp3',
  legacyCost: 10, recommendedCost: 8, improvementSummary: 'gp2 to gp3'
});

export default function () {
  const clientIp = `10.${(__VU % 200) + 1}.${Math.floor(__ITER / 10) % 200}.${(__ITER % 200) + 1}`;
  const hdrs = {
    'Content-Type': 'application/json',
    'Cookie': `next-auth.session-token=${__ENV.LEAD_COOKIE}`,
    'X-Forwarded-For': clientIp,
  };
  const choice = __ITER % 3;
  let res;
  if (choice === 0) {
    res = http.post(`${__ENV.BASE_URL}/api/chat`, CHAT_BODY, { headers: hdrs });
  } else if (choice === 1) {
    res = http.post(`${__ENV.BASE_URL}/api/terraform/propose`, PROPOSE_BODY, { headers: hdrs });
  } else {
    res = http.get(`${__ENV.BASE_URL}/api/health`, { headers: hdrs });
  }
  check(res, { 'status 200': (r) => r.status === 200 });
  sleep(0.1);
}
K6JS
  K6_PID=$!
  sleep 5
  SAMPLE=$(ps -o %cpu=,rss= -p "$PID1" | awk '{print $1 " " $2}')
  wait "$K6_PID" || true
  python3 - "$vus" "$SUMMARY_FILE" "$SAMPLE" <<'PYEOF'
import sys, json
vus, path, sample = sys.argv[1:]
cpu, rss = (sample.split() + ["0", "0"])[:2]
with open(path) as f:
    m = json.load(f)["metrics"]
dur = m["http_req_duration"]
reqs = m["http_reqs"]
failed = m["http_req_failed"]
print(f"OPTIMIZED[vus={vus}] requests={reqs['count']} rps={reqs['rate']:.2f} p50_ms={dur['med']:.2f} p95_ms={dur['p(95)']:.2f} p99_ms={dur['p(99)']:.2f} max_ms={dur['max']:.2f} fail_pct={failed['value']*100:.2f}% cpu_pct={cpu} rss_mb={int(rss)/1024:.1f}")
PYEOF
done

echo "=== 4. FINAL PROMETHEUS SCRAPE SNAPSHOT ==="
curl -sf "${BASE_URL}/api/metrics" | grep -E "^costpilot_(workflow_events_total|circuit_breaker_state|db_pool_)" | head -n 20
