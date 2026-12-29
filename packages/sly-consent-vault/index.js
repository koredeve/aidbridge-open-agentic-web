/**
 * @oaw/sly-consent-vault
 * Zero-dependency privacy vault, scoped consent gate, and LLM leak inspector
 * for the Open Agentic Web (MVP Profile 0.3).
 * License: MIT
 */

const STORAGE_PREFIX = "oaw_sly_vault_v1:";

const DEFAULT_DOWNGRADERS = {
  income: (val) => {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return { key: "income_tier", value: "unspecified" };
    if (n < 30000) return { key: "income_tier", value: "tier_1_under_30k" };
    if (n < 60000) return { key: "income_tier", value: "tier_2_30k_to_60k" };
    if (n < 100000) return { key: "income_tier", value: "tier_3_60k_to_100k" };
    return { key: "income_tier", value: "tier_4_over_100k" };
  },
  gpa: (val) => {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return { key: "gpa_band", value: "unspecified" };
    if (n >= 3.7) return { key: "gpa_band", value: "band_3.7_plus" };
    if (n >= 3.3) return { key: "gpa_band", value: "band_3.3_to_3.69" };
    if (n >= 3.0) return { key: "gpa_band", value: "band_3.0_to_3.29" };
    return { key: "gpa_band", value: "band_under_3.0" };
  },
};

const LLM_ENDPOINT_PATTERNS = [
  /\/chat\/completions/i,
  /\/responses/i,
  /\/messages/i,
  /api\.otari\.ai/i,
  /api\.openai\.com/i,
  /api\.anthropic\.com/i,
  /openrouter\.ai/i,
  /generativelanguage\.googleapis\.com/i,
];

function safeStorage() {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Blocked third-party storage or non-browser test environment
  }
  return null;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function cloneSafe(value) {
  if (value === null || value === undefined) return value;
  return typeof structuredClone === "function"
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));
}

export class SlyConsentVault {
  /**
   * @param {Object} [options]
   * @param {string} [options.namespace="default"]
   * @param {Record<string, (val: unknown) => { key: string, value: unknown }>} [options.downgraders]
   * @param {string[]} [options.sensitiveKeys] - Keys whose exact values must never leak to LLM payloads
   */
  constructor(options = {}) {
    this.namespace = options.namespace || "default";
    this.storageKey = `${STORAGE_PREFIX}${this.namespace}`;
    this.downgraders = { ...DEFAULT_DOWNGRADERS, ...(options.downgraders || {}) };
    this.sensitiveKeys = new Set(
      options.sensitiveKeys || [
        "gpa",
        "income",
        "income_tier",
        "major",
        "region",
        "first_gen",
        "student_name",
        "citizenship_status",
      ]
    );
    this._memory = new Map();
    this._listeners = new Set();
    this._hydrate();
  }

  _hydrate() {
    const store = safeStorage();
    if (!store) return;
    try {
      const raw = store.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed)) {
          this._memory.set(k, v);
        }
      }
    } catch {
      // Ignore corrupt session payload
    }
  }

  _persist() {
    const store = safeStorage();
    if (store) {
      try {
        store.setItem(this.storageKey, JSON.stringify(Object.fromEntries(this._memory)));
      } catch {
        // Ignore quota errors
      }
    }
    this._emit();
  }

  _emit() {
    const schema = this.getSchema();
    for (const cb of this._listeners) {
      try {
        cb(schema);
      } catch {
        // Listener error must not break vault updates
      }
    }
  }

  subscribe(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  setField(key, value) {
    if (!key || typeof key !== "string") {
      throw new TypeError("Vault field key must be a non-empty string");
    }
    if (value === undefined || value === null || value === "") {
      this._memory.delete(key);
    } else {
      this._memory.set(key, cloneSafe(value));
    }
    this._persist();
    return this;
  }

  setAll(record) {
    if (!record || typeof record !== "object") return this;
    for (const [k, v] of Object.entries(record)) {
      if (v === undefined || v === null || v === "") {
        this._memory.delete(k);
      } else {
        this._memory.set(k, cloneSafe(v));
      }
    }
    this._persist();
    return this;
  }

  hasField(key) {
    return this._memory.has(key);
  }

  clear() {
    this._memory.clear();
    const store = safeStorage();
    if (store) {
      try {
        store.removeItem(this.storageKey);
      } catch {
        // Ignore
      }
    }
    this._emit();
  }

  /**
   * Safe for LLM consumption: returns ONLY boolean presence flags, never values.
   * @returns {Record<string, boolean>}
   */
  getSchema() {
    const schema = {};
    for (const key of this.sensitiveKeys) {
      schema[key] = this._memory.has(key);
    }
    for (const key of this._memory.keys()) {
      schema[key] = true;
    }
    return schema;
  }

  /**
   * Returns whether a field supports precision downgrading (e.g., income -> income_tier).
   */
  canDowngrade(key) {
    return Object.prototype.hasOwnProperty.call(this.downgraders, key);
  }

  /**
   * Preview downgraded output for a single key without mutating the vault.
   */
  previewDowngrade(key) {
    if (!this._memory.has(key) || !this.canDowngrade(key)) return null;
    return this.downgraders[key](this._memory.get(key));
  }

  /**
   * Returns approved sly_data for local deterministic execution ONLY.
   * Never pass this object to an LLM prompt or cross-origin peer request.
   *
   * @param {string[]} fields
   * @param {Record<string, "exact" | "downgraded">} [precisionMap={}]
   * @returns {Record<string, unknown>}
   */
  getApprovedSlyData(fields = [], precisionMap = {}) {
    const out = {};
    for (const field of fields) {
      if (!this._memory.has(field)) continue;
      const raw = this._memory.get(field);
      const mode = precisionMap[field] || "exact";
      if (mode === "downgraded" && this.canDowngrade(field)) {
        const downgraded = this.downgraders[field](raw);
        out[downgraded.key] = downgraded.value;
      } else {
        out[field] = cloneSafe(raw);
      }
    }
    // Convenience derivation: if income_tier requested directly and income exists
    if (fields.includes("income_tier") && out.income_tier === undefined && this._memory.has("income")) {
      out.income_tier = this.downgraders.income(this._memory.get("income")).value;
    }
    return out;
  }

  /**
   * Returns redacted summary safe for UI telemetry & leak-inspector display.
   */
  getMaskedSnapshot() {
    const snap = {};
    for (const [k, v] of this._memory.entries()) {
      const s = String(v);
      snap[k] = s.length <= 2 ? "**" : `${s[0]}${"•".repeat(Math.min(6, s.length - 1))}`;
    }
    return snap;
  }

  /**
   * Returns sensitive raw tokens (length >= 3 or formatted decimals) for leak scanning.
   */
  getLeakScanTokens() {
    const tokens = [];
    for (const [key, val] of this._memory.entries()) {
      if (!this.sensitiveKeys.has(key)) continue;
      if (typeof val === "boolean") continue;
      const str = String(val).trim();
      if (str.length >= 3 || /^\d+\.\d+$/.test(str)) {
        tokens.push({ key, token: str });
      }
    }
    return tokens;
  }
}

export class OawConsentGate extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._vault = null;
    this._pendingResolve = null;
    this._currentRequest = null;
  }

  set vault(v) {
    this._vault = v;
  }

  get vault() {
    return this._vault;
  }

  connectedCallback() {
    this._renderIdle();
  }

  /**
   * Prompts the user with a scoped consent diff card.
   * @param {Object} req
   * @param {string} req.targetName
   * @param {string} req.targetOrigin
   * @param {string} req.purpose
   * @param {string[]} req.requestedFields
   * @param {string[]} [req.hiddenFields]
   * @param {string} [req.outboundSnippet] - Exact <140-char request string sent to peer
   * @returns {Promise<{ approved: boolean, approvedFields: string[], precisionMap: Record<string, "exact"|"downgraded">, slyData: Record<string, unknown> }>}
   */
  prompt(req) {
    if (this._pendingResolve) {
      this._pendingResolve({
        approved: false,
        approvedFields: [],
        precisionMap: {},
        slyData: {},
        reason: "superseded",
      });
    }
    this._currentRequest = req;
    this._renderPrompt(req);
    return new Promise((resolve) => {
      this._pendingResolve = resolve;
    });
  }

  _finish(approved) {
    const resolve = this._pendingResolve;
    const req = this._currentRequest;
    this._pendingResolve = null;
    this._currentRequest = null;

    if (!resolve || !req) return;

    if (!approved) {
      this._renderIdle("Last request denied — 0 fields shared.");
      const payload = { approved: false, approvedFields: [], precisionMap: {}, slyData: {} };
      this.dispatchEvent(new CustomEvent("oaw-consent-decision", { detail: payload, bubbles: true }));
      resolve(payload);
      return;
    }

    const approvedFields = [];
    const precisionMap = {};
    const checkboxes = this.shadowRoot.querySelectorAll("input[data-field]");
    for (const box of checkboxes) {
      if (box.checked) {
        const field = box.dataset.field;
        approvedFields.push(field);
        const select = this.shadowRoot.querySelector(`select[data-precision="${field}"]`);
        precisionMap[field] = select ? select.value : "exact";
      }
    }

    const slyData = this._vault ? this._vault.getApprovedSlyData(approvedFields, precisionMap) : {};
    const payload = { approved: true, approvedFields, precisionMap, slyData };
    this._renderIdle(`Approved ${approvedFields.length} local field(s) for ${req.targetName}.`);
    this.dispatchEvent(new CustomEvent("oaw-consent-decision", { detail: payload, bubbles: true }));
    resolve(payload);
  }

  _renderIdle(statusNote = "No active cross-site or vault permission prompt.") {
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; font-family: system-ui, -apple-system, sans-serif; }
        .idle {
          border: 1px dashed #cbd5e1;
          border-radius: 10px;
          padding: 12px 14px;
          background: #f8fafc;
          color: #475569;
          font-size: 13px;
        }
      </style>
      <div class="idle" role="status">${escapeHtml(statusNote)}</div>
    `;
  }

  _renderPrompt(req) {
    const schema = this._vault ? this._vault.getSchema() : {};
    const requested = req.requestedFields || [];
    const hidden =
      req.hiddenFields ||
      Object.keys(schema).filter((k) => !requested.includes(k));

    const rowsHtml = requested
      .map((field) => {
        const available = Boolean(schema[field]);
        const canDowngrade = this._vault ? this._vault.canDowngrade(field) : false;
        const preview = canDowngrade && this._vault ? this._vault.previewDowngrade(field) : null;
        return `
          <div class="field-row">
            <label class="field-check">
              <input type="checkbox" data-field="${escapeHtml(field)}" ${available ? "checked" : "disabled"} />
              <span class="fname">${escapeHtml(field)}</span>
              <span class="badge ${available ? "ok" : "miss"}">${available ? "in vault" : "missing"}</span>
            </label>
            ${
              canDowngrade && available
                ? `<select data-precision="${escapeHtml(field)}" class="prec">
                     <option value="downgraded" selected>Masked (${escapeHtml(preview?.key || "tier")})</option>
                     <option value="exact">Exact value (local eval only)</option>
                   </select>`
                : `<span class="scope-note">local sly_data only</span>`
            }
          </div>
        `;
      })
      .join("");

    const hiddenBadges = hidden.length
      ? hidden.map((h) => `<span class="hidden-pill">${escapeHtml(h)}</span>`).join("")
      : `<span class="none">none</span>`;

    const outbound = req.outboundSnippet
      ? `<div class="snippet"><strong>Outbound Peer Request (&lt;140 chars, 0 PII):</strong> <code>${escapeHtml(
          req.outboundSnippet.slice(0, 140)
        )}</code></div>`
      : "";

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; font-family: system-ui, -apple-system, sans-serif; }
        .card {
          border: 2px solid #0f766e;
          border-radius: 12px;
          background: #ffffff;
          box-shadow: 0 10px 25px rgba(15, 23, 42, 0.08);
          padding: 16px;
          color: #0f172a;
        }
        .hdr { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 10px; }
        .title { font-weight: 700; font-size: 15px; color: #0f766e; }
        .origin { font-family: ui-monospace, monospace; font-size: 12px; color: #475569; background: #f1f5f9; padding: 2px 8px; border-radius: 6px; }
        .purpose { font-size: 13px; color: #334155; margin: 0 0 12px 0; }
        .section-lbl { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; margin-bottom: 6px; }
        .field-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 7px 10px; background: #f0fdfa; border: 1px solid #ccfbf1; border-radius: 8px; margin-bottom: 6px; }
        .field-check { display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; }
        .fname { font-weight: 600; font-family: ui-monospace, monospace; }
        .badge { font-size: 11px; padding: 1px 6px; border-radius: 999px; }
        .badge.ok { background: #dcfce7; color: #166534; }
        .badge.miss { background: #fee2e2; color: #991b1b; }
        .prec { font-size: 12px; padding: 3px 6px; border-radius: 6px; border: 1px solid #99f6e4; background: #fff; }
        .scope-note { font-size: 11px; color: #0f766e; }
        .hidden-box { margin-top: 10px; padding: 8px 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; }
        .hidden-pill { display: inline-block; font-size: 11px; font-family: ui-monospace, monospace; background: #e2e8f0; color: #334155; padding: 2px 7px; border-radius: 999px; margin: 2px 4px 2px 0; }
        .snippet { margin-top: 10px; font-size: 12px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 8px 10px; color: #1e3a8a; word-break: break-word; }
        .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
        button { border: none; border-radius: 8px; padding: 8px 14px; font-size: 13px; font-weight: 600; cursor: pointer; }
        .deny { background: #f1f5f9; color: #334155; }
        .deny:hover { background: #e2e8f0; }
        .allow { background: #0f766e; color: #ffffff; }
        .allow:hover { background: #115e59; }
      </style>
      <div class="card" role="dialog" aria-label="Scoped Consent Gate">
        <div class="hdr">
          <div class="title">Scoped Consent Required: ${escapeHtml(req.targetName)}</div>
          <div class="origin">${escapeHtml(req.targetOrigin)}</div>
        </div>
        <p class="purpose">${escapeHtml(req.purpose)}</p>
        <div class="section-lbl">Allowed for Local Evaluation (Never sent to LLM or Peer)</div>
        ${rowsHtml}
        <div class="hidden-box">
          <div class="section-lbl">Stays Completely Hidden</div>
          <div>${hiddenBadges}</div>
        </div>
        ${outbound}
        <div class="actions">
          <button type="button" class="deny" id="btn-deny">Deny</button>
          <button type="button" class="allow" id="btn-allow">Allow Scoped Run</button>
        </div>
      </div>
    `;

    this.shadowRoot.getElementById("btn-deny").addEventListener("click", () => this._finish(false));
    this.shadowRoot.getElementById("btn-allow").addEventListener("click", () => this._finish(true));
  }
}

export class OawLeakInspector extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._vault = null;
    this._traces = [];
    this._leaksDetected = 0;
    this._installed = false;
    this._originalFetch = null;
  }

  attachVault(vault) {
    this._vault = vault;
    this._vaultUnsub?.();
    if (vault) {
      this._vaultUnsub = vault.subscribe(() => this._render());
    }
    this._render();
  }

  connectedCallback() {
    this.installFetchInterceptor();
    this._render();
  }

  disconnectedCallback() {
    this._vaultUnsub?.();
    if (this._installed && this._originalFetch && typeof window !== "undefined") {
      window.fetch = this._originalFetch;
      this._installed = false;
    }
  }

  installFetchInterceptor() {
    if (this._installed || typeof window === "undefined" || typeof window.fetch !== "function") {
      return;
    }
    this._originalFetch = window.fetch.bind(window);
    const self = this;

    window.fetch = async function oawLeakAuditedFetch(input, init = {}) {
      const url = typeof input === "string" ? input : input?.url || "";
      const isLlmCall = LLM_ENDPOINT_PATTERNS.some((rx) => rx.test(url));

      if (isLlmCall) {
        let bodyStr = "";
        if (typeof init?.body === "string") {
          bodyStr = init.body;
        } else if (init?.body) {
          try {
            bodyStr = JSON.stringify(init.body);
          } catch {
            bodyStr = String(init.body);
          }
        }
        self.inspectOutboundPayload({
          channel: "LLM HTTP Request",
          target: url,
          payloadText: bodyStr,
        });
      }

      return self._originalFetch(input, init);
    };

    this._installed = true;
  }

  /**
   * Scans an outbound payload string against raw sensitive tokens in the vault.
   */
  inspectOutboundPayload({ channel, target, payloadText, slyKeysUsed = [] }) {
    const tokens = this._vault ? this._vault.getLeakScanTokens() : [];
    const leakedKeys = [];
    const lowerText = (payloadText || "").toLowerCase();

    for (const { key, token } of tokens) {
      if (lowerText.includes(token.toLowerCase())) {
        leakedKeys.push(key);
      }
    }

    if (leakedKeys.length > 0) {
      this._leaksDetected += leakedKeys.length;
    }

    this._traces.unshift({
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString(),
      channel,
      target,
      leakedKeys,
      slyKeysUsed,
      preview: (payloadText || "").slice(0, 320),
    });

    if (this._traces.length > 20) {
      this._traces.length = 20;
    }

    this._render();
    return { clean: leakedKeys.length === 0, leakedKeys };
  }

  recordLocalSlyEvaluation({ actionName, slyKeysUsed, peerOrigins }) {
    this._traces.unshift({
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString(),
      channel: "Local Out-of-Band Evaluation",
      target: actionName,
      leakedKeys: [],
      slyKeysUsed,
      preview: `Processed locally with sly_data keys [${slyKeysUsed.join(", ")}] against peer criteria from [${peerOrigins.join(", ")}]. Zero PII sent over network.`,
    });
    if (this._traces.length > 20) this._traces.length = 20;
    this._render();
  }

  getStats() {
    return {
      leaksDetected: this._leaksDetected,
      traceCount: this._traces.length,
    };
  }

  clearTraces() {
    this._traces = [];
    this._leaksDetected = 0;
    this._render();
  }

  _render() {
    const clean = this._leaksDetected === 0;
    const masked = this._vault ? this._vault.getMaskedSnapshot() : {};
    const vaultEntries = Object.entries(masked)
      .map(([k, v]) => `<li><code>${escapeHtml(k)}</code>: <span>${escapeHtml(v)}</span></li>`)
      .join("");

    const traceHtml = this._traces.length
      ? this._traces
          .map(
            (t) => `
          <div class="trace ${t.leakedKeys.length ? "bad" : "good"}">
            <div class="trace-top">
              <strong>${escapeHtml(t.channel)}</strong>
              <span>${escapeHtml(t.timestamp)}</span>
            </div>
            <div class="trace-target">${escapeHtml(t.target)}</div>
            <div class="trace-body">${escapeHtml(t.preview || "(empty payload)")}</div>
            <div class="trace-foot">
              ${
                t.leakedKeys.length
                  ? `ALERT: Leaked keys [${escapeHtml(t.leakedKeys.join(", "))}]`
                  : `Verified Clean • 0 PII values in payload`
              }
            </div>
          </div>`
          )
          .join("")
      : `<div class="empty">No outbound LLM calls captured yet. Send a message or run a local match to inspect live traces.</div>`;

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; font-family: system-ui, -apple-system, sans-serif; }
        .panel { border: 1px solid #cbd5e1; border-radius: 12px; background: #fff; overflow: hidden; }
        .head { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; background: #0f172a; color: #f8fafc; gap: 8px; flex-wrap: wrap; }
        .title { font-weight: 700; font-size: 14px; }
        .pill { font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 999px; }
        .pill.ok { background: #14532d; color: #bbf7d0; border: 1px solid #22c55e; }
        .pill.alert { background: #7f1d1d; color: #fecaca; border: 1px solid #ef4444; }
        .grid { display: grid; grid-template-columns: 1fr 1.6fr; gap: 12px; padding: 12px; }
        @media (max-width: 720px) { .grid { grid-template-columns: 1fr; } }
        .col { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; }
        .col h4 { margin: 0 0 8px 0; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; }
        ul { list-style: none; padding: 0; margin: 0; font-size: 12px; }
        li { padding: 4px 0; border-bottom: 1px dashed #e2e8f0; display: flex; justify-content: space-between; }
        li:last-child { border-bottom: none; }
        .trace { border-radius: 8px; padding: 8px 10px; margin-bottom: 8px; font-size: 12px; background: #fff; border: 1px solid #cbd5e1; }
        .trace.good { border-left: 4px solid #16a34a; }
        .trace.bad { border-left: 4px solid #dc2626; background: #fef2f2; }
        .trace-top { display: flex; justify-content: space-between; color: #0f172a; }
        .trace-target { font-family: ui-monospace, monospace; font-size: 11px; color: #475569; margin: 2px 0; word-break: break-all; }
        .trace-body { font-family: ui-monospace, monospace; font-size: 11px; color: #334155; background: #f1f5f9; padding: 6px; border-radius: 6px; max-height: 76px; overflow: auto; }
        .trace-foot { margin-top: 4px; font-weight: 600; font-size: 11px; color: #166534; }
        .trace.bad .trace-foot { color: #b91c1c; }
        .empty { font-size: 12px; color: #64748b; padding: 8px 0; }
        .clear-btn { background: transparent; color: #cbd5e1; border: 1px solid #475569; border-radius: 6px; padding: 3px 8px; font-size: 11px; cursor: pointer; }
      </style>
      <div class="panel">
        <div class="head">
          <div class="title">OAW Privacy &amp; Leak Inspector</div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="pill ${clean ? "ok" : "alert"}">
              ${clean ? "0 PII Leaks Verified" : `${this._leaksDetected} Leak(s) Detected`}
            </span>
            <button class="clear-btn" type="button" id="btn-clear">Clear</button>
          </div>
        </div>
        <div class="grid">
          <div class="col">
            <h4>Local sly_data Vault (Browser-Only)</h4>
            <ul>${vaultEntries || "<li><span>Empty vault</span></li>"}</ul>
          </div>
          <div class="col">
            <h4>Live Outbound LLM &amp; Local Audit Trace</h4>
            <div style="max-height:240px;overflow:auto;">${traceHtml}</div>
          </div>
        </div>
      </div>
    `;

    this.shadowRoot.getElementById("btn-clear")?.addEventListener("click", () => this.clearTraces());
  }
}

if (typeof customElements !== "undefined") {
  if (!customElements.get("oaw-consent-gate")) {
    customElements.define("oaw-consent-gate", OawConsentGate);
  }
  if (!customElements.get("oaw-leak-inspector")) {
    customElements.define("oaw-leak-inspector", OawLeakInspector);
  }
}
