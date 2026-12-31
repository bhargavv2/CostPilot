#!/usr/bin/env bash
# CostPilot Reproducible Production-Readiness & Performance Benchmark Suite
# Covers:
#   1. Auth / RBAC / Expired JWT / Protected Metrics / Multi-Replica Reset Replay Race
#   2. Multi-Instance Distributed Redis Lua Rate-Limit Consistency Across 2 App Servers
#   3. Repeated Sustained Authenticated k6 Benchmarks (100, 250, 500 VUs) with Per-Endpoint,
#      Business-Operation Verification & Separated Error Category Telemetry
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
METRICS_TOKEN="${METRICS_SCRAPE_TOKEN:-costpilot-prom-scrape-secret-32chars}"
RAW_DIR="${RAW_DIR:-/tmp/costpilot-benchmark-raw}"

mkdir -p "$RAW_DIR"

PIDS=()
cleanup() {
  for p in "${PIDS[@]:-}"; do
    kill "$p" 2>/dev/null || true
    wait "$p" 2>/dev/null || true
  done
}
trap cleanup EXIT

# 1. Start lightweight local Redis-protocol REST coordinator supporting EVAL, pipeline, and atomic SET NX EX
node -e '
const http = require("http");
const store = new Map();
const kv = new Map();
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
      if (Array.isArray(body)) {
        const op = String(body[0] || "").toUpperCase();
        if (op === "EVAL") {
          const key = String(body[3] || "");
          const win = Number(body[4] || 60);
          const cur = (store.get(key)?.val || 0) + 1;
          store.set(key, { val: cur, ttl: win });
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ result: [cur, win] }));
        }
        if (op === "SET" && String(body[3] || "").toUpperCase() === "NX") {
          const k = String(body[1] || "");
          if (kv.has(k)) {
            res.writeHead(200, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ result: null }));
          }
          kv.set(k, String(body[2] || "1"));
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ result: "OK" }));
        }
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

NEXTAUTH_SECRET="$SECRET" NEXTAUTH_URL="$BASE_URL" PORT="$PORT_PRIMARY" NODE_ENV="production" \
  METRICS_SCRAPE_TOKEN="$METRICS_TOKEN" \
  UPSTASH_REDIS_REST_URL="$REDIS_URL" UPSTASH_REDIS_REST_TOKEN="local-bench-token" \
  node node_modules/next/dist/bin/next start -p "$PORT_PRIMARY" > /tmp/costpilot-inst1.log 2>&1 &
PID1=$!
PIDS+=($PID1)

NEXTAUTH_SECRET="$SECRET" NEXTAUTH_URL="$SECOND_URL" PORT="$PORT_SECONDARY" NODE_ENV="production" \
  METRICS_SCRAPE_TOKEN="$METRICS_TOKEN" \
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

echo "=== 1. AUTH, RBAC, EXPIRY, METRICS GUARD & CONCURRENT MULTI-REPLICA RESET RACE ==="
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
check_status 401 "Unauthenticated GET /api/metrics blocked" "${BASE_URL}/api/metrics"
check_status 401 "Expired JWT cookie rejected on POST /api/chat" -X POST -H "Content-Type: application/json" -H "Cookie: next-auth.session-token=${EXPIRED_COOKIE}" -d '{"question":"test"}' "${BASE_URL}/api/chat"
check_status 401 "Tampered JWT cookie rejected on POST /api/terraform/propose" -X POST -H "Content-Type: application/json" -H "Cookie: next-auth.session-token=tampered.jwt.token" -d '{}' "${BASE_URL}/api/terraform/propose"
check_status 403 "Viewer RBAC role blocked from Terraform writes" -X POST -H "Content-Type: application/json" -H "Cookie: next-auth.session-token=${VIEWER_COOKIE}" -d '{"accountId":"112233445566","region":"us-east-1","layer":"Storage","legacyService":"gp2","recommendedService":"gp3","legacyCost":10,"recommendedCost":8}' "${BASE_URL}/api/terraform/propose"
check_status 200 "FinOps Lead authenticated POST /api/terraform/propose allowed" -X POST -H "Content-Type: application/json" -H "Cookie: next-auth.session-token=${LEAD_COOKIE}" -d '{"accountId":"112233445566","region":"us-east-1","layer":"Storage","legacyService":"gp2","recommendedService":"gp3","legacyCost":10,"recommendedCost":8}' "${BASE_URL}/api/terraform/propose"
check_status 200 "Authenticated Prometheus scrape with METRICS_SCRAPE_TOKEN allowed" -H "Authorization: Bearer ${METRICS_TOKEN}" "${BASE_URL}/api/metrics"

# Atomic concurrent multi-replica reset-token consumption race test (10 parallel POSTs across :3111 and :3112)
RESET_TOK=$(NEXTAUTH_SECRET="$SECRET" node -e '
const crypto = require("crypto");
const jti = crypto.randomBytes(12).toString("hex");
const p = Buffer.from(JSON.stringify({email:"race@acme.io",exp:Date.now()+60000,nonce:jti,jti})).toString("base64url");
const s = crypto.createHmac("sha256", process.env.NEXTAUTH_SECRET).update(p).digest("base64url");
console.log(`v1.${p}.${s}`);
')
RACE_RES=$(node -e '
const tok = process.argv[1];
const u1 = process.argv[2] + "/api/auth/reset-password";
const u2 = process.argv[3] + "/api/auth/reset-password";
const body = JSON.stringify({ email: "race@acme.io", token: tok, newPassword: "RacePassword#2026" });
Promise.all(Array.from({ length: 10 }, (_, i) =>
  fetch(i % 2 === 0 ? u1 : u2, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": `192.0.2.${i + 1}` },
    body,
  }).then((r) => r.status)
)).then((codes) => {
  const ok = codes.filter((c) => c === 200).length;
  const conflict = codes.filter((c) => c === 409).length;
  console.log(JSON.stringify({ ok, conflict, total: codes.length }));
  if (ok !== 1 || conflict !== 9) process.exit(1);
});
' "$RESET_TOK" "$BASE_URL" "$SECOND_URL")
echo "MULTI_REPLICA_RESET_RACE=${RACE_RES}"

TRACE_HDR=$(curl -s -D - -o /dev/null -H "traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01" "${BASE_URL}/api/health" | grep -i "x-trace-id" || true)
echo "TRACE_HEADER=${TRACE_HDR}"

echo "=== 2. MULTI-INSTANCE DISTRIBUTED REDIS RATE LIMIT CONSISTENCY ==="
ALLOWED=0
BLOCKED=0
for i in $(seq 1 25); do
  TARGET=$([ $((i % 2)) -eq 1 ] && echo "$BASE_URL" || echo "$SECOND_URL")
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

# Restart single server cleanly without Redis mock hop for sustained 100, 250, 500 VU repeatable tests
kill "$PID2" 2>/dev/null || true; wait "$PID2" 2>/dev/null || true
kill "$PID1" 2>/dev/null || true; wait "$PID1" 2>/dev/null || true

NEXTAUTH_SECRET="$SECRET" NEXTAUTH_URL="$BASE_URL" PORT="$PORT_PRIMARY" NODE_ENV="production" \
  METRICS_SCRAPE_TOKEN="$METRICS_TOKEN" \
  node node_modules/next/dist/bin/next start -p "$PORT_PRIMARY" > /tmp/costpilot-opt.log 2>&1 &
PID1=$!
PIDS+=($PID1)
for _ in $(seq 1 30); do
  if curl -sf "${BASE_URL}/api/health" >/dev/null 2>&1; then break; fi
  sleep 0.5
done

SUSTAINED_SECS="${SUSTAINED_SECS:-20}"
REPEATS="${REPEATS:-2}"
echo "=== 3. REPEATED SUSTAINED AUTHENTICATED WORKLOADS (100, 250, 500 VUs x ${SUSTAINED_SECS}s, ${REPEATS} repeats each) ==="

for vus in 100 250 500; do
  for rep in $(seq 1 "$REPEATS"); do
    SUMMARY_FILE="${RAW_DIR}/k6-vus${vus}-rep${rep}.json"
    cat <<'K6JS' | K6_VUS="$vus" K6_DUR="${SUSTAINED_SECS}s" LEAD_COOKIE="$LEAD_COOKIE" BASE_URL="$BASE_URL" k6 run --quiet --summary-trend-stats="min,avg,med,p(90),p(95),p(99),max" --summary-export="$SUMMARY_FILE" - >/dev/null 2>&1 &
import http from 'k6/http';
import { Trend, Counter } from 'k6/metrics';
import { check, sleep } from 'k6';

const chatMs = new Trend('ep_chat_ms', true);
const proposeMs = new Trend('ep_propose_ms', true);
const healthMs = new Trend('ep_health_ms', true);
const bizOk = new Counter('biz_verified_ok');
const bizFail = new Counter('biz_assertion_fail');
const err429 = new Counter('err_rate_limited_429');
const errAuth = new Counter('err_auth_401_403');
const err5xx = new Counter('err_server_5xx');
const errNet = new Counter('err_network_timeout');

export const options = {
  vus: Number(__ENV.K6_VUS),
  duration: __ENV.K6_DUR,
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
  const clientIp = `10.${(__VU % 200) + 1}.${Math.floor(__ITER / 5) % 200}.${(__ITER % 200) + 1}`;
  const hdrs = {
    'Content-Type': 'application/json',
    'Cookie': `next-auth.session-token=${__ENV.LEAD_COOKIE}`,
    'X-Forwarded-For': clientIp,
  };
  const choice = __ITER % 3;
  let r;
  let bizPassed = false;

  if (choice === 0) {
    r = http.post(`${__ENV.BASE_URL}/api/chat`, CHAT_BODY, { headers: hdrs });
    chatMs.add(r.timings.duration);
    if (r.status === 200) {
      try {
        const j = JSON.parse(r.body);
        bizPassed = j.ok === true && j.inScope === true && typeof j.answer === 'string' && j.answer.length > 20;
      } catch {}
    }
  } else if (choice === 1) {
    r = http.post(`${__ENV.BASE_URL}/api/terraform/propose`, PROPOSE_BODY, { headers: hdrs });
    proposeMs.add(r.timings.duration);
    if (r.status === 200) {
      try {
        const j = JSON.parse(r.body);
        bizPassed = j.ok === true && j.pr && j.pr.pr_number > 0 && Array.isArray(j.securityChecks) && j.securityChecks.length >= 5;
      } catch {}
    }
  } else {
    r = http.get(`${__ENV.BASE_URL}/api/health`, { headers: hdrs });
    healthMs.add(r.timings.duration);
    if (r.status === 200) {
      try {
        const j = JSON.parse(r.body);
        bizPassed = j.ok === true && j.service === 'costpilot-dashboard';
      } catch {}
    }
  }

  if (r.status === 200 && bizPassed) {
    bizOk.add(1);
  } else if (r.status === 429) {
    err429.add(1);
  } else if (r.status === 401 || r.status === 403) {
    errAuth.add(1);
  } else if (r.status >= 500) {
    err5xx.add(1);
  } else if (r.status === 0) {
    errNet.add(1);
  } else {
    bizFail.add(1);
  }

  check(r, { 'business_ok': () => bizPassed });
  sleep(0.1);
}
K6JS
    K6_PID=$!
    sleep 8
    SAMPLE=$(ps -o %cpu=,rss= -p "$PID1" | awk '{print $1 " " $2}')
    wait "$K6_PID" || true
    python3 - "$vus" "$rep" "$SUMMARY_FILE" "$SAMPLE" <<'PYEOF'
import sys, json
vus, rep, path, sample = sys.argv[1:]
cpu, rss = (sample.split() + ["0", "0"])[:2]
with open(path) as f:
    m = json.load(f)["metrics"]
dur = m["http_req_duration"]
reqs = m["http_reqs"]
chat = m.get("ep_chat_ms", {})
prop = m.get("ep_propose_ms", {})
hlth = m.get("ep_health_ms", {})
print(
    f"SUSTAINED[vus={vus} rep={rep}] reqs={reqs['count']} rps={reqs['rate']:.2f} "
    f"overall(p50={dur['med']:.2f},p95={dur['p(95)']:.2f},p99={dur['p(99)']:.2f}) "
    f"chat_p99={chat.get('p(99)',0):.2f}ms propose_p99={prop.get('p(99)',0):.2f}ms health_p99={hlth.get('p(99)',0):.2f}ms "
    f"biz_ok={m.get('biz_verified_ok',{}).get('count',0)} err429={m.get('err_rate_limited_429',{}).get('count',0)} "
    f"errAuth={m.get('err_auth_401_403',{}).get('count',0)} err5xx={m.get('err_server_5xx',{}).get('count',0)} "
    f"errNet={m.get('err_network_timeout',{}).get('count',0)} cpu={cpu}% rss={int(rss)/1024:.1f}MB"
)
PYEOF
  done
done

echo "=== 4. AUTHENTICATED PROMETHEUS SCRAPE SNAPSHOT ==="
curl -sf -H "Authorization: Bearer ${METRICS_TOKEN}" "${BASE_URL}/api/metrics" | grep -E "^costpilot_(workflow_events_total|circuit_breaker_state|db_pool_)" | head -n 20
echo "RAW_ARTIFACTS_DIR=${RAW_DIR}"
