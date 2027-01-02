import {
  SlyConsentVault,
  OawConsentGate,
  OawLeakInspector,
} from "./vendor/sly-consent-vault.js";
import {
  FALLBACK_PEER_CATALOGS,
  INCOME_TIER_LABEL,
  normalizeGpa,
  normalizeIncomeTier,
  downgradeIncomeToTier,
  scoreCriteriaLocally,
  validateCatalogRecord,
} from "./matcher.js";

export { scoreCriteriaLocally, validateCatalogRecord };

const CATALOG_CACHE_PREFIX = "aidbridge_peer_catalog_v1_";

function formatSourceLabel(source) {
  switch (source) {
    case "live-bridge":
      return "Live OAW Bridge";
    case "live-cors-json":
      return "Live Peer Catalog";
    case "cached-snapshot":
      return "Cached Peer Snapshot";
    default:
      return "Offline Fallback Data";
  }
}

function sourceBadgeClass(source) {
  if (source === "live-bridge" || source === "live-cors-json") return "src-live";
  if (source === "cached-snapshot") return "src-cache";
  return "src-fallback";
}

function readCatalogCache(key) {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(`${CATALOG_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.items) || !parsed.fetched_at) return null;
    const { valid } = validatePeerItems(parsed.items, key);
    return valid.length ? { ...parsed, items: valid } : null;
  } catch {
    return null;
  }
}

function writeCatalogCache(key, entry) {
  try {
    if (typeof sessionStorage === "undefined") return;
    sessionStorage.setItem(`${CATALOG_CACHE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchViaActionBridge(origin, actionName, brand, timeoutMs = 3500) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("DOM unavailable for ActionBridgeClient");
  }
  const { ActionBridgeClient } = await import("./runtime/action-transport.js");
  const bridgeUrl = `${origin}/bridge/action-bridge.html`;
  const client = new ActionBridgeClient(bridgeUrl, brand);
  let timerId = null;
  try {
    const withTimeout = (promise) =>
      Promise.race([
        promise,
        new Promise((_, reject) => {
          timerId = setTimeout(() => reject(new Error(`Bridge timeout (${timeoutMs}ms)`)), timeoutMs);
        }),
      ]);
    await withTimeout(client.connect(false));
    clearTimeout(timerId);
    const res = await withTimeout(
      client.request("execute", {
        name: actionName,
        args: {},
        requestId: `hub-cat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        slyData: {},
      })
    );
    clearTimeout(timerId);
    const rawItems = Array.isArray(res?.programs)
      ? res.programs
      : Array.isArray(res?.stipends)
      ? res.stipends
      : Array.isArray(res?.items)
      ? res.items
      : [];
    return {
      rawItems,
      updatedAt: res?.updated_at || null,
    };
  } finally {
    if (timerId) clearTimeout(timerId);
    client.dispose();
  }
}

function validatePeerItems(rawItems, category) {
  const valid = [];
  let rejected = 0;
  for (const item of rawItems || []) {
    const check = validateCatalogRecord(item, category);
    if (check.valid) valid.push(check.record);
    else rejected += 1;
  }
  return { valid, rejected };
}

export const vault = new SlyConsentVault({
  namespace: "aidbridge_student_v1",
  sensitiveKeys: ["gpa", "income", "income_tier", "major", "region", "first_gen"],
});

const savedMatches = [];
let lastEvaluatedMatches = [];
let lastCriteriaItems = [];
let lastApprovedSlyData = null;
let peerMeshState = [];
let whatIfEvalCount = 0;
let simulationOverrides = {};
let matchRevision = 0;

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getConsentGate() {
  if (typeof document === "undefined") return null;
  const el = document.getElementById("consent-gate");
  if (el && !el.vault) el.vault = vault;
  return el;
}

function getLeakInspector() {
  if (typeof document === "undefined") return null;
  return document.getElementById("leak-inspector");
}

function nowMs() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

// --- 4-Step OAW Protocol Trace Timeline ---
const PROTOCOL_STEPS = [
  {
    id: "schema",
    index: "01",
    name: "get_vault_schema",
    status: "idle",
    detail: "Awaiting local schema check (boolean flags only, 0 raw PII).",
    metric: "Pending",
  },
  {
    id: "query",
    index: "02",
    name: "Public catalog request",
    status: "idle",
    detail: "Only public catalog reads are requested, without profile fields.",
    metric: "Pending",
  },
  {
    id: "criteria",
    index: "03",
    name: "public criteria JSON",
    status: "idle",
    detail: "Fetches open STEM & housing eligibility thresholds over CORS.",
    metric: "Pending",
  },
  {
    id: "consent_score",
    index: "04",
    name: "<oaw-consent-gate> local sly_data scoring",
    status: "idle",
    detail: "Scoped user approval followed by in-browser deterministic evaluation.",
    metric: "Pending",
  },
];

function updateProtocolStep(id, patch) {
  const step = PROTOCOL_STEPS.find((s) => s.id === id);
  if (!step) return;
  Object.assign(step, patch);
  renderProtocolTrace();
}

function resetProtocolTrace() {
  PROTOCOL_STEPS[0] = {
    ...PROTOCOL_STEPS[0],
    status: "idle",
    detail: "Awaiting local schema check (boolean flags only, 0 raw PII).",
    metric: "Pending",
  };
  PROTOCOL_STEPS[1] = {
    ...PROTOCOL_STEPS[1],
    status: "idle",
    detail: "Only public catalog reads are requested, without profile fields.",
    metric: "Pending",
  };
  PROTOCOL_STEPS[2] = {
    ...PROTOCOL_STEPS[2],
    status: "idle",
    detail: "Fetches open STEM & housing eligibility thresholds over CORS.",
    metric: "Pending",
  };
  PROTOCOL_STEPS[3] = {
    ...PROTOCOL_STEPS[3],
    status: "idle",
    detail: "Scoped user approval followed by in-browser deterministic evaluation.",
    metric: "Pending",
  };
  renderProtocolTrace();
}

function renderProtocolTrace() {
  const listEl = document.getElementById("protocol-trace-list");
  if (!listEl) return;

  const statusLabels = {
    idle: "Idle",
    active: "Running",
    done: "Verified",
    denied: "Denied",
  };

  listEl.innerHTML = PROTOCOL_STEPS.map(
    (s) => `
      <li class="trace-step is-${escapeHtml(s.status)}" data-step="${escapeHtml(s.id)}">
        <div class="trace-step-head">
          <span class="trace-index">${escapeHtml(s.index)}</span>
          <strong class="trace-name">${escapeHtml(s.name)}</strong>
          <span class="trace-status">${escapeHtml(statusLabels[s.status] || s.status)}</span>
        </div>
        <div class="trace-detail">${escapeHtml(s.detail)}</div>
        <div class="trace-metric">${escapeHtml(s.metric)}</div>
      </li>
    `
  ).join("");
}

// --- Live Cross-Origin Peer Mesh Prober ---
async function loadPeerConfig() {
  let peers = {};
  try {
    const res = await fetch("./links.json", { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const data = await res.json();
      peers = data.peers || {};
    }
  } catch {
    // Use default Vercel origins
  }
  return [
    {
      key: "stem",
      network: "stem_grant_peer",
      actionName: "list_programs",
      fallbackBrand: "STEM Merit Foundation",
      origin: (peers.stem_grant_peer?.origin || FALLBACK_PEER_CATALOGS.stem.origin).replace(/\/$/, ""),
      fallbackItems: FALLBACK_PEER_CATALOGS.stem.items,
    },
    {
      key: "housing",
      network: "housing_aid_peer",
      actionName: "list_stipends",
      fallbackBrand: "Civic Housing Stipend Board",
      origin: (peers.housing_aid_peer?.origin || FALLBACK_PEER_CATALOGS.housing.origin).replace(/\/$/, ""),
      fallbackItems: FALLBACK_PEER_CATALOGS.housing.items,
    },
  ];
}

export async function probePeerMesh(configs = null) {
  configs ??= await loadPeerConfig();
  const container = document.getElementById("peer-mesh-list");
  const summaryEl = document.getElementById("peer-mesh-summary");

  if (container && !peerMeshState.length) {
    container.innerHTML = `<div class="muted">Probing cross-origin peer manifests over CORS…</div>`;
  }

  const results = await Promise.all(
    configs.map(async (cfg) => {
      const started = nowMs();
      const manifestUrl = `${cfg.origin}/agent-manifest.json`;
      const wellKnownUrl = `${cfg.origin}/.well-known/aidbridge-agent.json`;

      let online = false;
      let manifest = null;
      let wellKnown = null;
      let errorNote = "";

      try {
        const [mRes, wkRes] = await Promise.all([
          fetch(manifestUrl, { mode: "cors", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(5000) }),
          fetch(wellKnownUrl, { mode: "cors", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(5000) }).catch(() => null),
        ]);
        if (mRes.ok) {
          manifest = await mRes.json();
          online = true;
        } else {
          errorNote = `HTTP ${mRes.status}`;
        }
        if (wkRes && wkRes.ok) {
          wellKnown = await wkRes.json();
        }
      } catch (err) {
        const msg = err?.message || "";
        errorNote = /failed to fetch/i.test(msg)
          ? "CORS / auth pending"
          : msg || "CORS / network unavailable";
      }

      const latencyMs = Math.max(1, Math.round(nowMs() - started));
      return {
        key: cfg.key,
        network: cfg.network,
        origin: cfg.origin,
        brand: manifest?.brand || cfg.fallbackBrand,
        online,
        latencyMs,
        agentTools: manifest?.actions?.agentTools || [],
        peerPolicy: manifest?.peer_policy?.mode || "closed",
        wellKnownVerified: Boolean(wellKnown?.protocol),
        wellKnownProtocol: wellKnown?.protocol || "unavailable",
        frontMan: manifest?.networks?.[0]?.front_man || wellKnown?.front_man || cfg.network,
        errorNote,
      };
    })
  );

  peerMeshState = results;
  renderPeerMesh(results);

  if (summaryEl) {
    const verifiedCount = results.filter((r) => r.online).length;
    const avgLatency = Math.round(
      results.reduce((s, r) => s + r.latencyMs, 0) / Math.max(1, results.length)
    );
    summaryEl.textContent =
      verifiedCount === results.length
        ? `${verifiedCount}/${results.length} peer origins Online · CORS Verified (avg ${avgLatency} ms)`
        : `${verifiedCount}/${results.length} peer origins reachable over CORS · fallback criteria ready`;
  }

  return results;
}

function renderInitialPeerMeshPlaceholder() {
  const container = document.getElementById("peer-mesh-list");
  if (!container || peerMeshState.length) return;
  const defaults = [
    {
      network: "stem_grant_peer",
      brand: "STEM Merit Foundation",
      origin: FALLBACK_PEER_CATALOGS.stem.origin,
    },
    {
      network: "housing_aid_peer",
      brand: "Civic Housing Stipend Board",
      origin: FALLBACK_PEER_CATALOGS.housing.origin,
    },
  ];
  container.innerHTML = defaults
    .map(
      (p) => `
      <div class="peer-row" data-peer="${escapeHtml(p.network)}">
        <div class="peer-row-top">
          <div>
            <div class="peer-brand">${escapeHtml(p.brand)}</div>
            <a class="peer-origin" href="${escapeHtml(p.origin)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.origin)} ↗</a>
          </div>
          <div class="peer-status-group">
            <span class="status-badge">Consent-First · Idle</span>
          </div>
        </div>
        <div class="peer-meta-line">
          <span><strong>agentTools:</strong> <code>awaiting user probe or match (§3.2)</code></span>
          <span aria-hidden="true">·</span>
          <span><strong>peer_policy:</strong> <code>closed</code></span>
        </div>
      </div>
    `
    )
    .join("");
}

function renderPeerMesh(results) {
  const container = document.getElementById("peer-mesh-list");
  if (!container) return;

  container.innerHTML = results
    .map((p) => {
      const toolsText = p.agentTools.length ? p.agentTools.join(", ") : "catalog pending";
      const statusText = p.online ? "Online · CORS Verified" : `Offline · Fallback (${p.errorNote || "unreachable"})`;
      const wkText = p.wellKnownVerified
        ? `.well-known verified (${p.wellKnownProtocol})`
        : ".well-known pending";
      const updatedDate = p.catalogUpdatedAt ? String(p.catalogUpdatedAt).slice(0, 10) : "unspecified";
      const fetchedTime = p.catalogFetchedAt
        ? new Date(p.catalogFetchedAt).toLocaleTimeString([], { hour12: false })
        : null;
      const catalogLine = p.catalogCount
        ? `Catalog: ${p.catalogCount} records via ${formatSourceLabel(p.catalogSource)} · Updated ${updatedDate}${fetchedTime ? ` · Fetched ${fetchedTime}` : ""}`
        : `Catalog: awaiting live fetch`;
      return `
        <div class="peer-row ${p.online ? "peer-online" : "peer-offline"}" data-peer="${escapeHtml(p.network)}">
          <div class="peer-row-top">
            <div>
              <div class="peer-brand">${escapeHtml(p.brand)}</div>
              <a class="peer-origin" href="${escapeHtml(p.origin)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.origin)} ↗</a>
            </div>
            <div class="peer-status-group">
              <span class="status-badge ${p.online ? "is-ok" : "is-warn"}">${escapeHtml(statusText)}</span>
              <span class="mono-metric">${escapeHtml(p.latencyMs)} ms</span>
            </div>
          </div>
          <div class="peer-meta-line">
            <span><strong>agentTools:</strong> <code>${escapeHtml(toolsText)}</code></span>
            <span aria-hidden="true">·</span>
            <span><strong>peer_policy:</strong> <code>${escapeHtml(p.peerPolicy)}</code></span>
            <span aria-hidden="true">·</span>
            <span>${escapeHtml(wkText)}</span>
          </div>
          <div class="peer-catalog-line">
            <span class="source-pill ${sourceBadgeClass(p.catalogSource)}">${escapeHtml(formatSourceLabel(p.catalogSource))}</span>
            <span>${escapeHtml(catalogLine)}</span>
          </div>
        </div>
      `;
    })
    .join("");
}

async function fetchLivePeerCatalogs({ configs }) {
  const probeResults = await probePeerMesh(configs);
  const byKey = new Map(probeResults.map((r) => [r.key, r]));

  const collected = [];
  const peerSources = {};

  for (const cfg of configs) {
    const probed = byKey.get(cfg.key);
    let fetchedAt = new Date().toISOString();
    let chosenItems = null;
    let peerSource = "offline-fallback";
    let catalogUpdatedAt = null;
    let rejectedCount = 0;

    // 1. Primary transport: live OAW ActionBridgeClient hidden iframe
    if (probed?.online && typeof window !== "undefined" && typeof document !== "undefined") {
      try {
        const bridgeRes = await fetchViaActionBridge(cfg.origin, cfg.actionName, probed.brand, 3500);
        const checked = validatePeerItems(bridgeRes.rawItems, cfg.key);
        rejectedCount = checked.rejected;
        if (checked.valid.length) {
          chosenItems = checked.valid;
          peerSource = "live-bridge";
          catalogUpdatedAt = bridgeRes.updatedAt;
          writeCatalogCache(cfg.key, {
            items: chosenItems,
            updated_at: catalogUpdatedAt,
            fetched_at: fetchedAt,
            peer_source: peerSource,
          });
        }
      } catch {
        // Fall through to secondary live CORS /catalog.json fetch
      }
    }

    // 2. Secondary live transport: direct CORS fetch of ${origin}/catalog.json
    if (!chosenItems) {
      try {
        const catRes = await fetch(`${cfg.origin}/catalog.json`, {
          mode: "cors",
          credentials: "omit",
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        if (catRes.ok) {
          const catJson = await catRes.json();
          const raw = Array.isArray(catJson?.items) ? catJson.items : [];
          const checked = validatePeerItems(raw, cfg.key);
          rejectedCount = checked.rejected;
          if (checked.valid.length) {
            chosenItems = checked.valid;
            peerSource = "live-cors-json";
            catalogUpdatedAt = catJson?.updated_at || null;
            writeCatalogCache(cfg.key, {
              items: chosenItems,
              updated_at: catalogUpdatedAt,
              fetched_at: fetchedAt,
              peer_source: peerSource,
            });
          }
        }
      } catch {
        // Fall through to session cache or bundled fallback
      }
    }

    // 3. Session cache snapshot (only if live transports failed)
    if (!chosenItems) {
      const cached = readCatalogCache(cfg.key);
      if (cached) {
        chosenItems = cached.items;
        fetchedAt = cached.fetched_at;
        peerSource = "cached-snapshot";
        catalogUpdatedAt = cached.updated_at || null;
      }
    }

    // 4. Last resort: bundled offline fallback (explicitly labeled)
    if (!chosenItems) {
      chosenItems = cfg.fallbackItems;
      fetchedAt = null;
      peerSource = "offline-fallback";
      catalogUpdatedAt = null;
    }

    peerSources[cfg.network] = {
      source: peerSource,
      count: chosenItems.length,
      rejected: rejectedCount,
      updated_at: catalogUpdatedAt,
      fetched_at: fetchedAt,
    };

    if (probed) {
      probed.catalogSource = peerSource;
      probed.catalogCount = chosenItems.length;
      probed.catalogUpdatedAt = catalogUpdatedAt;
      probed.catalogFetchedAt = fetchedAt;
    }

    for (const item of chosenItems) {
      collected.push({
        ...item,
        peer_origin: cfg.origin,
        peer_source: peerSource,
        catalog_updated_at: catalogUpdatedAt,
        fetched_at: fetchedAt,
        category: cfg.key,
      });
    }
  }

  renderPeerMesh(probeResults);
  return { collected, probeResults, peerSources };
}

export const App = {
  page: {
    getVaultSchema() {
      return {
        ok: true,
        schema: vault.getSchema(),
        note: "Boolean presence flags only. Raw values never enter LLM context.",
      };
    },

    async evaluateMatches({ category = "all", viaAssistant = false } = {}) {
      if (!["all", "stem", "housing"].includes(category)) return { ok: false, message: "Unknown catalog." };
      const revision = ++matchRevision;
      const requestedFields = ["gpa", "income", "major", "region", "first_gen"];
      resetProtocolTrace();

      // Step 01: Inspect boolean-only vault schema
      const schema = vault.getSchema();
      const presentKeys = Object.entries(schema)
        .filter(([, present]) => present)
        .map(([k]) => k);
      const coreFields = ["gpa", "income", "major", "region"].filter((k) => schema[k]);
      if (coreFields.length === 0) {
        updateProtocolStep("schema", {
          status: "denied",
          detail: "No student profile fields populated yet. Fill Section 1 or click 'Load Sample Profile'.",
          metric: "0 profile fields",
        });
        return {
          ok: false,
          empty_vault: true,
          message:
            "No student profile fields are set in the local vault yet. Ask the student to click 'Load Sample Profile' or fill Section 1 first.",
        };
      }
      updateProtocolStep("schema", {
        status: "done",
        detail: `Inspected boolean flags only: { ${presentKeys.map((k) => `${k}: true`).join(", ") || "empty"} }`,
        metric: `${presentKeys.length} fields flagged · 0 raw values exposed`,
      });

      const peers = (await loadPeerConfig()).filter(cfg => category === "all" || cfg.key === category);
      if (revision !== matchRevision) return { ok: false, cancelled: true };
      const reads = peers.map(cfg => `${cfg.origin}: ${cfg.actionName}({})`).join("; ");
      updateProtocolStep("query", {
        status: "active",
        detail: `Awaiting approval: ${reads}`,
        metric: "No profile fields requested by peers",
      });

      // Step 03: Scoped consent gate BEFORE contacting partner origins (§3.2)
      updateProtocolStep("consent_score", {
        status: "active",
        detail: "Waiting for scoped approval in <oaw-consent-gate> before contacting peers…",
        metric: "Awaiting consent",
      });

      let approvedSlyData = null;
      const gate = getConsentGate();
      if (!gate?.prompt) return { ok: false, denied: true, message: "Consent dialog unavailable." };
      {
        const decision = await gate.prompt({
          targetName: "AidBridge Peer Catalog Fetch & Local Matcher",
          targetOrigin: typeof window !== "undefined" ? window.location.origin : "local-hub",
          purpose: `Read public criteria from ${peers.map(p => p.origin).join(" and ")}. Score selected fields locally. ` +
            (viaAssistant ? "Your AI provider will receive match results and totals, not raw profile fields." : "No AI call is needed."),
          requestedFields,
        });

        if (revision !== matchRevision) return { ok: false, cancelled: true };
        if (!decision.approved) {
          updateProtocolStep("query", {
            status: "denied",
            detail: "Halted — no requests sent to partner origins.",
            metric: "0 bytes sent",
          });
          updateProtocolStep("consent_score", {
            status: "denied",
            detail: "User denied scoped consent. 0 fields read and 0 peers contacted.",
            metric: "0 fields shared",
          });
          return {
            ok: false,
            denied: true,
            message: "User denied scoped vault access. No partner requests or evaluation performed.",
          };
        }
        approvedSlyData = decision.slyData;
      }

      // Step 04: Fetch live validated eligibility criteria over OAW Bridge / CORS /catalog.json
      const fetchStart = nowMs();
      const { collected: items, peerSources, probeResults } = await fetchLivePeerCatalogs({ configs: peers });
      if (revision !== matchRevision) return { ok: false, cancelled: true };
      const verifiedPeers = probeResults.filter(r => r.online).length;
      const fetchMs = Math.max(1, Math.round(nowMs() - fetchStart));
      const sourceSummary = Object.entries(peerSources)
        .map(([net, info]) => `${net}:${formatSourceLabel(info.source)}(${info.count})`)
        .join(", ");
      updateProtocolStep("query", {
        status: "done",
        detail: `Approved public reads: ${reads}`,
        metric: "No student fields in catalog requests",
      });
      updateProtocolStep("criteria", {
        status: "done",
        detail: sourceSummary
          ? `Retrieved ${items.length} validated records — ${sourceSummary}.`
          : `Loaded ${items.length} provided opportunity records.`,
        metric: `${verifiedPeers}/${peers.length} CORS verified · ${fetchMs} ms`,
      });

      const evalStart = nowMs();
      const scored = scoreCriteriaLocally(items, approvedSlyData).sort((a, b) => {
        if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
        return b.award_usd - a.award_usd;
      });
      const evalMs = Math.max(0.1, Number((nowMs() - evalStart).toFixed(2)));

      lastCriteriaItems = items;
      lastApprovedSlyData = { ...approvedSlyData };
      lastEvaluatedMatches = scored;

      updateProtocolStep("consent_score", {
        status: "done",
        detail: `Scored ${scored.length} programs locally using sly_data keys [${Object.keys(approvedSlyData).join(", ") || "none"}].`,
        metric: `${scored.filter((m) => m.eligible).length}/${scored.length} eligible · ${evalMs} ms · 0 bytes sent`,
      });

      resetSimulation();
      updateWhatIfTelemetry(scored, evalMs, false);
      renderMatches(scored);

      const inspector = getLeakInspector();
      if (inspector && typeof inspector.recordLocalSlyEvaluation === "function") {
        inspector.recordLocalSlyEvaluation({
          actionName: "website_evaluate_matches",
          slyKeysUsed: Object.keys(approvedSlyData),
          peerOrigins: [...new Set(scored.map((m) => m.peer_origin))],
        });
      }

      const eligibleList = scored.filter((m) => m.eligible);
      const totalEligibleUsd = eligibleList.reduce((sum, m) => sum + Number(m.award_usd || 0), 0);
      return {
        ok: true,
        evaluated_count: scored.length,
        matched_count: eligibleList.length,
        total_eligible_usd: totalEligibleUsd,
        peer_sources: peerSources,
        matches: scored.map((m) => ({
          grant_id: m.grant_id,
          title: m.title,
          provider: m.provider,
          award_usd: m.award_usd,
          deadline: m.deadline,
          eligible: m.eligible,
          match_score: m.match_score,
          peer_source: m.peer_source,
          deep_link_url: m.deep_link_url,
        })),
      };
    },

    saveMatchCard({ grant_id } = {}) {
      const match = lastEvaluatedMatches.find(item => item.grant_id === grant_id);
      if (!match) return { ok: false, reason: "Select an ID from the current match results." };
      if (!savedMatches.some((m) => m.grant_id === match.grant_id)) {
        savedMatches.push({
          grant_id: match.grant_id,
          title: match.title,
          provider: match.provider,
          peer_origin: match.peer_origin,
          peer_source: match.peer_source,
          deep_link_url: match.deep_link_url || match.peer_origin,
          award_usd: Number(match.award_usd || 0),
          deadline: match.deadline || "TBD",
          saved_at: new Date().toISOString(),
        });
        renderSavedMatches();
      }
      return {
        ok: true,
        saved_count: savedMatches.length,
        saved_matches: savedMatches.slice(),
      };
    },

    exportChecklist({ format = "markdown", triggerDownload = false } = {}) {
      const targetList = savedMatches.length
        ? savedMatches
        : lastEvaluatedMatches.filter((m) => m.eligible);

      const totalUsd = targetList.reduce((sum, m) => sum + Number(m.award_usd || 0), 0);
      const mdLines = [
        "# AidBridge Local Eligibility Checklist",
        "",
        `Generated: ${new Date().toISOString()}`,
        `Total Potential Aid: $${totalUsd.toLocaleString()} USD`,
        "",
        ...targetList.map(
          (m, idx) =>
            `${idx + 1}. **${m.title}** (${m.provider}) — $${Number(m.award_usd).toLocaleString()} | Deadline: ${m.deadline} | Source: ${formatSourceLabel(m.peer_source)} | Apply on peer: ${m.deep_link_url || m.peer_origin}`
        ),
        "",
        "_Privacy Notice: Evaluated locally in the browser with explicit consent and auditable AI data sharing._",
      ];
      const markdown = mdLines.join("\n");

      if (triggerDownload && typeof document !== "undefined") {
        const blob = new Blob([format === "json" ? JSON.stringify(targetList, null, 2) : markdown], {
          type: format === "json" ? "application/json" : "text/markdown",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = format === "json" ? "aidbridge-checklist.json" : "aidbridge-checklist.md";
        a.click();
        URL.revokeObjectURL(url);
      }

      return {
        ok: true,
        item_count: targetList.length,
        total_potential_usd: totalUsd,
        format,
        content: format === "json" ? targetList : markdown,
      };
    },
  },
};

// --- Zero-Latency What-If Privacy Simulator ---
function resetSimulation() {
  const simBar = document.getElementById("whatif-bar");
  const gpaSlider = document.getElementById("sim-gpa");
  const incSlider = document.getElementById("sim-income");
  const gpaOut = document.getElementById("sim-gpa-value");
  const incOut = document.getElementById("sim-income-value");
  const tierOut = document.getElementById("sim-tier-value");
  if (!simBar || !gpaSlider || !incSlider) return;

  // Never read the form here: a field may be withheld or approved only as a band.
  simulationOverrides = {};
  const approved = lastApprovedSlyData;
  const gpa = normalizeGpa(approved);
  const tier = normalizeIncomeTier(approved);
  const tierFloor = { tier_1_under_30k: 0, tier_2_30k_to_60k: 30000, tier_3_60k_to_100k: 60000, tier_4_over_100k: 100000 };
  gpaSlider.disabled = gpa === null;
  incSlider.disabled = !tier;
  gpaSlider.value = String(gpa ?? 0);
  incSlider.value = String(approved.income ?? tierFloor[tier] ?? 0);
  gpaOut.textContent = gpa === null ? "Not shared" : gpa.toFixed(2) + (approved.gpa_band ? " (band minimum)" : "");
  incOut.textContent = !tier ? "Not shared" : approved.income_tier ? "Masked" : `$${approved.income.toLocaleString()}`;
  tierOut.textContent = INCOME_TIER_LABEL[tier] || "Unspecified";
  simBar.hidden = false;
}

function updateWhatIfTelemetry(scored, evalMs, isWhatIf) {
  const summaryEl = document.getElementById("whatif-summary");
  const latencyEl = document.getElementById("whatif-latency");
  const bytesEl = document.getElementById("whatif-bytes");
  const eligibleItems = scored.filter((m) => m.eligible);
  const totalAid = eligibleItems.reduce((sum, m) => sum + m.award_usd, 0);
  const link = document.getElementById("assistant-matches");
  const count = eligibleItems.length;
  link.textContent = count ? `View ${count} ${count === 1 ? "match" : "matches"} ↑` : "View results ↑";
  link.hidden = false;

  if (summaryEl) {
    summaryEl.textContent = `${eligibleItems.length} of ${scored.length} eligible · $${totalAid.toLocaleString()} potential aid`;
  }
  if (latencyEl) {
    latencyEl.textContent = `${evalMs.toFixed(2)} ms local eval${isWhatIf ? ` (#${whatIfEvalCount})` : ""}`;
  }
  if (bytesEl) {
    bytesEl.textContent = "Scoring only: 0 bytes sent";
  }
}

function runWhatIfRescore(event) {
  const gpaSlider = document.getElementById("sim-gpa");
  const incSlider = document.getElementById("sim-income");
  const gpaOut = document.getElementById("sim-gpa-value");
  const incOut = document.getElementById("sim-income-value");
  const tierOut = document.getElementById("sim-tier-value");
  if (!gpaSlider || !incSlider) return;

  const simGpa = Number(gpaSlider.value);
  const simIncome = Number(incSlider.value);
  const simTier = downgradeIncomeToTier(simIncome);

  if (!lastCriteriaItems.length || !lastApprovedSlyData) return;
  const t0 = nowMs();
  // A range control can round an untouched value across an eligibility threshold.
  if (event?.target === gpaSlider && !gpaSlider.disabled) {
    simulationOverrides.gpa = simGpa;
    gpaOut.textContent = simGpa.toFixed(2);
  }
  if (event?.target === incSlider && !incSlider.disabled) {
    simulationOverrides.income_tier = simTier;
    incOut.textContent = `$${simIncome.toLocaleString()}`;
    tierOut.textContent = INCOME_TIER_LABEL[simTier];
  }
  const simSly = { ...lastApprovedSlyData, ...simulationOverrides };

  const rescored = scoreCriteriaLocally(lastCriteriaItems, simSly).sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    return b.award_usd - a.award_usd;
  });
  const elapsedMs = Math.max(0.05, Number((nowMs() - t0).toFixed(2)));
  whatIfEvalCount += 1;

  lastEvaluatedMatches = rescored;
  updateWhatIfTelemetry(rescored, elapsedMs, Boolean(event));
  renderMatches(rescored);
}

// --- Render Matches with 5 Per-Criterion Explainability Pills & Deep-Linked Peer Handoff ---
function renderMatches(matches) {
  const listEl = document.getElementById("matches-list");
  const emptyEl = document.getElementById("matches-empty");
  if (!listEl || !emptyEl) return;

  emptyEl.hidden = matches.length > 0;
  listEl.innerHTML = matches
    .map((m) => {
      const pillsHtml = (m.criterion_pills || [])
        .map(
          (p) => `
          <span class="crit-pill ${p.ok ? "crit-pass" : "crit-fail"}" title="${escapeHtml(p.label)}: ${escapeHtml(p.rule)}">
            <span class="crit-mark" aria-hidden="true">${p.ok ? "✓" : "✕"}</span>
            <span>${escapeHtml(p.label)}</span>
            <span class="crit-rule">${escapeHtml(p.rule)}</span>
          </span>`
        )
        .join("");

      const isSaved = savedMatches.some((s) => s.grant_id === m.grant_id);
      const paramLabel = m.category === "housing" ? "stipend_id" : "program_id";

      return `
      <article class="match-card ${m.eligible ? "is-eligible" : "is-ineligible"}" data-grant-id="${escapeHtml(m.grant_id)}">
        <div class="match-top">
          <div>
            <div class="match-kicker">
              <span>${escapeHtml(m.provider)}</span>
              <span aria-hidden="true">·</span>
              <span>Deadline ${escapeHtml(m.deadline)}</span>
              <span aria-hidden="true">·</span>
              <span class="match-verdict ${m.eligible ? "verdict-ok" : "verdict-no"}">${m.eligible ? "Eligible (5/5)" : `${m.match_score}% Criteria Met`}</span>
              <span class="source-pill ${sourceBadgeClass(m.peer_source)}" title="Retrieved from ${escapeHtml(m.peer_origin)}${m.catalog_updated_at ? ` (updated ${escapeHtml(m.catalog_updated_at)})` : ""}">${escapeHtml(formatSourceLabel(m.peer_source))}</span>
            </div>
            <h3 class="match-title">${escapeHtml(m.title)}</h3>
          </div>
          <span class="match-award">$${m.award_usd.toLocaleString()}</span>
        </div>
        <div class="criteria-row" aria-label="Per-criterion eligibility breakdown">
          ${pillsHtml}
        </div>
        <div class="match-summary">${escapeHtml(m.criteria_summary)}</div>
        <div class="match-foot">
          <a class="peer-handoff-link" href="${escapeHtml(m.deep_link_url)}" target="_blank" rel="noopener noreferrer" title="Deep-linked handoff with ?${paramLabel}=${escapeHtml(m.grant_id)} (0 PII)">
            Open Peer Site to Draft ↗
          </a>
          <button type="button" class="btn-ghost btn-save-match" data-id="${escapeHtml(m.grant_id)}">
            ${isSaved ? "Pinned to Checklist" : "Pin to Checklist"}
          </button>
        </div>
      </article>
    `;
    })
    .join("");

  for (const btn of listEl.querySelectorAll(".btn-save-match")) {
    btn.addEventListener("click", () => {
      const found = matches.find((x) => x.grant_id === btn.dataset.id);
      if (found) {
        App.page.saveMatchCard(found);
        btn.textContent = "Pinned to Checklist";
      }
    });
  }
}

function renderSavedMatches() {
  const ul = document.getElementById("saved-list");
  const countEl = document.getElementById("saved-count");
  if (!ul || !countEl) return;

  countEl.textContent = String(savedMatches.length);
  ul.innerHTML = savedMatches.length
    ? savedMatches
        .map(
          (m) => `
        <li>
          <div>
            <strong>${escapeHtml(m.title)}</strong>
            <span class="saved-meta">${escapeHtml(m.provider)} · Due ${escapeHtml(m.deadline)}</span>
          </div>
          <div class="saved-right">
            <span class="mono-metric">$${m.award_usd.toLocaleString()}</span>
            <a href="${escapeHtml(m.deep_link_url || m.peer_origin)}" target="_blank" rel="noopener noreferrer">Draft ↗</a>
          </div>
        </li>
      `
        )
        .join("")
    : `<li class="saved-empty">No opportunities pinned yet. Pin eligible grants above or export directly.</li>`;
}

function syncFormToVault() {
  const gpaEl = document.getElementById("v-gpa");
  const incEl = document.getElementById("v-income");
  const majEl = document.getElementById("v-major");
  const regEl = document.getElementById("v-region");
  const fgEl = document.getElementById("v-first-gen");
  const tierPreview = document.getElementById("income-tier-preview");
  if (!gpaEl || !incEl || !majEl || !regEl || !fgEl) return;

  vault.setAll({
    gpa: gpaEl.value ? Number(gpaEl.value) : null,
    income: incEl.value ? Number(incEl.value) : null,
    major: majEl.value || null,
    region: regEl.value || null,
    first_gen: fgEl.checked,
  });

  const tier = incEl.value ? vault.downgraders.income(incEl.value).value : "unspecified";
  if (tierPreview) {
    tierPreview.textContent = `Auto-downgrades to: ${INCOME_TIER_LABEL[tier] || tier}`;
  }
}

async function loadRuntimeBoot(siteBase) {
  const baseUrl = new URL("runtime/index.js", siteBase).href;
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const targetUrl = attempt === 0 ? baseUrl : `${baseUrl}?retry=${attempt}&t=${Date.now()}`;
      return await import(targetUrl);
    } catch (err) {
      lastErr = err;
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

async function mountRuntimeIfPresent() {
  const status = document.getElementById("assistant-status");
  const appEl = document.getElementById("agent-app");
  if (!appEl) return;

  const siteBase = new URL("./", import.meta.url).href;
  try {
    const { boot } = await loadRuntimeBoot(siteBase);
    await boot("#agent-app", {
      originUrl: siteBase,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
    });
    if (status) status.textContent = "Assistant connected to AidBridge Student Hub.";
  } catch (err) {
    if (status) status.textContent = "Hub static mode active (assistant runtime unavailable).";
    console.error("Hub assistant mount failed", err);
  }
}

function initDom() {
  const form = document.getElementById("vault-form");
  if (!form) return;

  // Synchronously hydrate Shadow DOM widgets, trace timeline, checklist, What-If controls, and peer cards
  const gate = getConsentGate();
  const inspector = getLeakInspector();
  if (gate) gate.vault = vault;
  if (inspector) {
    inspector.blockOnLeak = true;
    inspector.attachVault(vault);
  }

  renderInitialPeerMeshPlaceholder();
  renderProtocolTrace();
  renderSavedMatches();
  // Do not match a previous sessionStorage profile against an empty form after reload.
  vault.clear();
  vault.subscribe(() => {
    ++matchRevision; // Discard late results from a run against a different profile.
    lastApprovedSlyData = null;
    simulationOverrides = {};
    lastCriteriaItems = [];
    lastEvaluatedMatches = [];
    whatIfEvalCount = 0;
    document.getElementById("whatif-bar").hidden = true;
    document.getElementById("assistant-matches").hidden = true;
    document.getElementById("whatif-summary").textContent = "";
    for (const id of ["sim-gpa", "sim-income"]) {
      document.getElementById(id).value = "0";
      document.getElementById(`${id}-value`).textContent = "";
    }
    document.getElementById("sim-tier-value").textContent = "";
    renderMatches([]);
    resetProtocolTrace();
  });

  form.addEventListener("input", syncFormToVault);
  form.addEventListener("change", syncFormToVault);

  document.getElementById("btn-sample-vault")?.addEventListener("click", () => {
    document.getElementById("v-gpa").value = "3.68";
    document.getElementById("v-income").value = "42000";
    document.getElementById("v-major").value = "CS";
    document.getElementById("v-region").value = "NG";
    document.getElementById("v-first-gen").checked = true;
    syncFormToVault();
  });

  document.getElementById("btn-clear-vault")?.addEventListener("click", () => {
    form.reset();
    vault.clear();
    savedMatches.length = 0;
    renderSavedMatches();
    inspector?.clearTraces();
    document.getElementById("defense-drill-result").hidden = true;
    const preview = document.getElementById("income-tier-preview");
    if (preview) preview.textContent = "Auto-downgrades to: unspecified";
  });

  const triggerMatch = async () => {
    await App.page.evaluateMatches();
  };
  document.getElementById("btn-run-local-match")?.addEventListener("click", triggerMatch);
  document.getElementById("btn-header-match")?.addEventListener("click", () => {
    document.getElementById("section-consent")?.scrollIntoView({ behavior: "smooth", block: "start" });
    triggerMatch();
  });

  document.getElementById("btn-reprobe-peers")?.addEventListener("click", () => {
    probePeerMesh();
  });

  document.getElementById("sim-gpa")?.addEventListener("input", runWhatIfRescore);
  document.getElementById("sim-income")?.addEventListener("input", runWhatIfRescore);
  document.getElementById("btn-sim-reset")?.addEventListener("click", () => {
    if (!lastApprovedSlyData) return;
    resetSimulation();
    runWhatIfRescore();
  });

  document.getElementById("btn-export-checklist")?.addEventListener("click", () => {
    App.page.exportChecklist({ format: "markdown", triggerDownload: true });
  });

  document.getElementById("btn-dryrun-llm-audit")?.addEventListener("click", () => {
    const schemaOnly = JSON.stringify({
      role: "user",
      tool_context: { vault_schema: vault.getSchema() },
      content: "Please fetch public STEM and housing criteria and match locally.",
    });
    inspector?.inspectOutboundPayload({
      channel: "Dry-Run LLM Prompt Audit",
      target: "https://api.otari.ai/api/v1/chat/completions",
      payloadText: schemaOnly,
    });
  });

  const defenseResultEl = document.getElementById("defense-drill-result");
  document.getElementById("btn-simulate-attack")?.addEventListener("click", () => {
    if (!inspector || typeof inspector.simulateLeakAttack !== "function") return;
    const res = inspector.simulateLeakAttack();
    if (defenseResultEl) {
      defenseResultEl.hidden = false;
      defenseResultEl.className = "defense-banner is-blocked";
      defenseResultEl.innerHTML = `
        <strong>Attack Caught &amp; Blocked (0 bytes transmitted)</strong>
        <p>
          Intercepted simulated prompt-injection exfiltration targeting keys
          <code>${escapeHtml(res.leakedKeys.join(", "))}</code> before leaving the browser.
          ${res.usedCanary ? "<em>Used synthetic canary tokens (load your vault profile to drill against live sly_data).</em>" : "<em>Verified against your live browser sly_data vault.</em>"}
        </p>
      `;
    }
  });

  // Boot OAW runtime without unsolicited partner probes on page load (§3.2 consent-before-partner)
  const startAsyncServices = () => {
    void mountRuntimeIfPresent();
  };
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => setTimeout(startAsyncServices, 0));
  } else {
    setTimeout(startAsyncServices, 0);
  }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDom);
  } else {
    initDom();
  }
}
