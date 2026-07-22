#!/usr/bin/env node

/**
 * Scripted demo agent for "Indie Bank for AI Agents".
 * Runs a fixed procurement sequence against /api/agent/status and /api/agent/pay.
 */

const PREFIX = "[demo-agent]";

function parseArgs(argv) {
  const config = {
    baseUrl: process.env.BASE_URL ?? "http://localhost:3000",
    apiKey: process.env.AGENT_API_KEY ?? "",
    payeeId: process.env.PAYEE_ID ?? "",
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];

    if (arg === "--base-url" && next) {
      config.baseUrl = next;
      i++;
    } else if (arg.startsWith("--base-url=")) {
      config.baseUrl = arg.slice("--base-url=".length);
    } else if (arg === "--api-key" && next) {
      config.apiKey = next;
      i++;
    } else if (arg.startsWith("--api-key=")) {
      config.apiKey = arg.slice("--api-key=".length);
    } else if (arg === "--payee-id" && next) {
      config.payeeId = next;
      i++;
    } else if (arg.startsWith("--payee-id=")) {
      config.payeeId = arg.slice("--payee-id=".length);
    } else if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    }
  }

  return config;
}

function printUsage() {
  console.log(`Usage: node scripts/demo-agent.mjs [options]

Options:
  --base-url <url>   API base URL (default: http://localhost:3000, env: BASE_URL)
  --api-key <key>    Agent API key (required, env: AGENT_API_KEY)
  --payee-id <uuid>  Payee to use (default: first allowlisted payee, env: PAYEE_ID)
  -h, --help         Show this help
`);
}

function log(message) {
  console.log(`${PREFIX} ${message}`);
}

function formatDollars(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

function joinUrl(baseUrl, path) {
  return `${baseUrl.replace(/\/$/, "")}${path}`;
}

async function requestJson(baseUrl, path, options = {}) {
  const url = joinUrl(baseUrl, path);
  let response;

  try {
    response = await fetch(url, options);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Network error calling ${path}: ${message}`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  const rawBody = await response.text();

  if (!rawBody) {
    return {
      ok: response.ok,
      status: response.status,
      body: null,
      rawBody: "",
      parseError: null,
    };
  }

  if (contentType.includes("application/json")) {
    try {
      return {
        ok: response.ok,
        status: response.status,
        body: JSON.parse(rawBody),
        rawBody,
        parseError: null,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        ok: response.ok,
        status: response.status,
        body: null,
        rawBody,
        parseError: message,
      };
    }
  }

  try {
    return {
      ok: response.ok,
      status: response.status,
      body: JSON.parse(rawBody),
      rawBody,
      parseError: null,
    };
  } catch {
    return {
      ok: response.ok,
      status: response.status,
      body: null,
      rawBody,
      parseError: "Response was not valid JSON",
    };
  }
}

function authHeaders(apiKey) {
  return {
    Authorization: `Bearer ${apiKey}`,
    Accept: "application/json",
  };
}

function describeResponse(result) {
  if (result.parseError) {
    return `non-JSON response: ${result.parseError}`;
  }
  if (result.body?.error) {
    const err = result.body.error;
    return typeof err === "string" ? err : JSON.stringify(err);
  }
  return JSON.stringify(result.body);
}

function printFailedChecks(verdict) {
  const failed = (verdict?.reasons ?? []).filter((check) => !check.pass);
  if (failed.length === 0) {
    log("  no failed policy checks reported in verdict");
    return;
  }
  for (const check of failed) {
    log(`  ✗ ${check.check}: ${check.detail}`);
  }
}

function assertStatus(step, expected, actual, mismatches) {
  if (actual === expected) {
    log(`${step} — HTTP ${actual} (expected ${expected})`);
    return true;
  }

  log(`${step} — HTTP ${actual} (expected ${expected}) ✗`);
  mismatches.push({ step, expected, actual });
  return false;
}

async function getStatus(baseUrl, apiKey) {
  return requestJson(baseUrl, "/api/agent/status", {
    method: "GET",
    headers: authHeaders(apiKey),
  });
}

async function postPay(baseUrl, apiKey, payload) {
  return requestJson(baseUrl, "/api/agent/pay", {
    method: "POST",
    headers: {
      ...authHeaders(apiKey),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

function resolvePayeeId(statusBody, configuredPayeeId) {
  if (configuredPayeeId) {
    return configuredPayeeId;
  }

  const first = statusBody.allowlisted_payees?.[0];
  if (!first?.id) {
    throw new Error(
      "No allowlisted payees returned from /api/agent/status and PAYEE_ID was not set",
    );
  }

  return first.id;
}

async function main() {
  const config = parseArgs(process.argv.slice(2));

  if (!config.apiKey) {
    log("AGENT_API_KEY is required (set env AGENT_API_KEY or pass --api-key)");
    printUsage();
    process.exit(1);
  }

  log('Acting as "Procurement Agent"');
  log(`Base URL: ${config.baseUrl}`);

  const mismatches = [];

  // Step 1: GET status
  log("Step 1: GET /api/agent/status");
  const status1 = await getStatus(config.baseUrl, config.apiKey);

  if (status1.parseError || !status1.body) {
    log(`HTTP ${status1.status} — failed to parse status response: ${status1.parseError ?? "empty body"}`);
    if (status1.rawBody) {
      log(`  body: ${status1.rawBody.slice(0, 500)}`);
    }
    process.exit(1);
  }

  if (status1.status !== 200) {
    log(`HTTP ${status1.status} — ${describeResponse(status1)}`);
    process.exit(1);
  }

  const s = status1.body;
  log(`HTTP ${status1.status} — agent "${s.agent_name}" is ${s.status}`);
  log(
    `  budget: ${formatDollars(s.monthly_budget_cents)} | spent: ${formatDollars(s.month_spent_cents)} | remaining: ${
      s.remaining_budget_cents == null
        ? "unlimited"
        : formatDollars(s.remaining_budget_cents)
    }`,
  );

  if (s.allowlisted_payees?.length) {
    log("  allowlisted payees:");
    for (const payee of s.allowlisted_payees) {
      log(`    - ${payee.name} (${payee.id})`);
    }
  } else {
    log("  allowlisted payees: none");
  }

  let payeeId;
  try {
    payeeId = resolvePayeeId(s, config.payeeId);
  } catch (err) {
    log(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }

  log(`Using payee_id: ${payeeId}`);

  // Keep over-threshold spends within the Dakota sandbox's $2-per-transaction
  // cap so an approved transaction can actually settle.
  const overThresholdAmountCents = Math.min(
    typeof s.auto_approve_threshold_cents === "number"
      ? s.auto_approve_threshold_cents + 100
      : 2500,
    200,
  );
  const overCapAmountCents =
    typeof s.per_tx_cap_cents === "number" && s.per_tx_cap_cents > 0
      ? s.per_tx_cap_cents + 500
      : 50000;

  // Step 2: Small spend — expect 201
  log('Step 2: POST /api/agent/pay — small spend ($1.50)');
  const smallAmountCents = 150;
  const pay1 = await postPay(config.baseUrl, config.apiKey, {
    payee_id: payeeId,
    amount_cents: smallAmountCents,
    reason: "Domain renewal: indieagentbank.dev (1yr)",
  });

  if (pay1.parseError || !pay1.body) {
    log(`HTTP ${pay1.status} — failed to parse pay response: ${pay1.parseError ?? "empty body"}`);
    if (pay1.rawBody) {
      log(`  body: ${pay1.rawBody.slice(0, 500)}`);
    }
    process.exit(1);
  }

  assertStatus("  small spend", 201, pay1.status, mismatches);
  if (pay1.status === 201) {
    log(`  auto-approved; dakota_transaction_id=${pay1.body.dakota_transaction_id ?? "n/a"}`);
  } else {
    log(`  ${describeResponse(pay1)}`);
  }

  // Step 3: Over-threshold spend — expect 202
  log(
    `Step 3: POST /api/agent/pay — over-threshold spend (${formatDollars(overThresholdAmountCents)})`,
  );
  const pay2 = await postPay(config.baseUrl, config.apiKey, {
    payee_id: payeeId,
    amount_cents: overThresholdAmountCents,
    reason: "Annual API credits bundle — OpenAI + Exa",
  });

  if (pay2.parseError || !pay2.body) {
    log(`HTTP ${pay2.status} — failed to parse pay response: ${pay2.parseError ?? "empty body"}`);
    if (pay2.rawBody) {
      log(`  body: ${pay2.rawBody.slice(0, 500)}`);
    }
    process.exit(1);
  }

  assertStatus("  over-threshold spend", 202, pay2.status, mismatches);
  if (pay2.status === 202) {
    log(`  transaction_id=${pay2.body.transaction_id}; waiting for owner approval`);
  } else {
    log(`  ${describeResponse(pay2)}`);
  }

  // Step 4: Over-cap spend — expect 403
  log(
    `Step 4: POST /api/agent/pay — over-cap spend (${formatDollars(overCapAmountCents)})`,
  );
  const pay3 = await postPay(config.baseUrl, config.apiKey, {
    payee_id: payeeId,
    amount_cents: overCapAmountCents,
    reason: "GPU cluster rental — burst training job",
  });

  if (pay3.parseError || !pay3.body) {
    log(`HTTP ${pay3.status} — failed to parse pay response: ${pay3.parseError ?? "empty body"}`);
    if (pay3.rawBody) {
      log(`  body: ${pay3.rawBody.slice(0, 500)}`);
    }
    process.exit(1);
  }

  assertStatus("  over-cap spend", 403, pay3.status, mismatches);
  if (pay3.status === 403) {
    log("  blocked by policy:");
    printFailedChecks(pay3.body.verdict);
  } else {
    log(`  ${describeResponse(pay3)}`);
  }

  // Step 5: Final GET status
  log("Step 5: GET /api/agent/status — final budget check");
  const status2 = await getStatus(config.baseUrl, config.apiKey);

  if (status2.parseError || !status2.body) {
    log(`HTTP ${status2.status} — failed to parse status response: ${status2.parseError ?? "empty body"}`);
    if (status2.rawBody) {
      log(`  body: ${status2.rawBody.slice(0, 500)}`);
    }
    process.exit(1);
  }

  if (status2.status !== 200) {
    log(`HTTP ${status2.status} — ${describeResponse(status2)}`);
    process.exit(1);
  }

  const final = status2.body;
  log(`HTTP ${status2.status} — updated spend snapshot`);
  log(
    `  spent: ${formatDollars(final.month_spent_cents)} | remaining: ${
      final.remaining_budget_cents == null
        ? "unlimited"
        : formatDollars(final.remaining_budget_cents)
    }`,
  );

  if (mismatches.length > 0) {
    log("Demo finished with unexpected HTTP statuses:");
    for (const mismatch of mismatches) {
      log(`  ${mismatch.step}: expected ${mismatch.expected}, got ${mismatch.actual}`);
    }
    process.exit(1);
  }

  log("Demo complete — all pay steps matched expected statuses (201, 202, 403)");
  process.exit(0);
}

main().catch((err) => {
  log(`Fatal error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
