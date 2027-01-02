/**
 * Pure deterministic AidBridge eligibility matcher, expanded peer catalogs,
 * and cross-origin deep-link handoff helpers. Zero DOM dependencies.
 */

export const INCOME_TIER_RANK = {
  tier_1_under_30k: 1,
  tier_2_30k_to_60k: 2,
  tier_3_60k_to_100k: 3,
  tier_4_over_100k: 4,
};

export const INCOME_TIER_LABEL = {
  tier_1_under_30k: "Tier 1 (<$30k)",
  tier_2_30k_to_60k: "Tier 2 ($30k–$60k)",
  tier_3_60k_to_100k: "Tier 3 ($60k–$100k)",
  tier_4_over_100k: "Tier 4 ($100k+)",
};

export function downgradeIncomeToTier(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n < 30000) return "tier_1_under_30k";
  if (n < 60000) return "tier_2_30k_to_60k";
  if (n < 100000) return "tier_3_60k_to_100k";
  return "tier_4_over_100k";
}

// Public non-PII criteria catalogs mirroring the 5 STEM + 5 Housing peer records.
export const FALLBACK_PEER_CATALOGS = {
  stem: {
    origin: "https://stem-peer.vercel.app",
    items: [
      {
        program_id: "stem-cs-fellow-2027",
        title: "Ada Lovelace Computing Fellowship",
        provider: "STEM Merit Foundation",
        min_gpa: 3.5,
        allowed_majors: ["CS", "MATH"],
        max_income_tier: "tier_3_60k_to_100k",
        regions: ["US", "CA", "NG", "EU", "GLOBAL"],
        requires_first_gen: false,
        award_usd: 4500,
        deadline: "2027-03-15",
      },
      {
        program_id: "stem-lab-bridge-2027",
        title: "Open Hardware & Bio Lab Research Micro-Grant",
        provider: "STEM Merit Foundation",
        min_gpa: 3.2,
        allowed_majors: ["CS", "EE", "BIO"],
        max_income_tier: "tier_4_over_100k",
        regions: ["US", "EU", "NG", "GLOBAL"],
        requires_first_gen: false,
        award_usd: 2000,
        deadline: "2027-04-01",
      },
      {
        program_id: "stem-firstgen-launch-2027",
        title: "First-Gen STEM Launch Scholarship",
        provider: "STEM Merit Foundation",
        min_gpa: 3.0,
        allowed_majors: ["CS", "EE", "BIO", "MATH"],
        max_income_tier: "tier_2_30k_to_60k",
        regions: ["US", "CA", "NG", "GLOBAL"],
        requires_first_gen: true,
        award_usd: 6000,
        deadline: "2027-02-28",
      },
      {
        program_id: "stem-climate-systems-2027",
        title: "Clean Energy & Climate Modeling Fellowship",
        provider: "STEM Merit Foundation",
        min_gpa: 3.4,
        allowed_majors: ["EE", "CS", "MATH"],
        max_income_tier: "tier_3_60k_to_100k",
        regions: ["US", "CA", "EU", "GLOBAL"],
        requires_first_gen: false,
        award_usd: 5000,
        deadline: "2027-04-18",
      },
      {
        program_id: "stem-biomed-catalyst-2027",
        title: "Public Health Bioengineering Catalyst Award",
        provider: "STEM Merit Foundation",
        min_gpa: 3.1,
        allowed_majors: ["BIO", "CS"],
        max_income_tier: "tier_2_30k_to_60k",
        regions: ["US", "NG", "EU", "GLOBAL"],
        requires_first_gen: false,
        award_usd: 3500,
        deadline: "2027-05-05",
      },
    ],
  },
  housing: {
    origin: "https://housing-peer.vercel.app",
    items: [
      {
        stipend_id: "housing-campus-relocate-2027",
        title: "Campus Relocation & Deposit Micro-Stipend",
        provider: "Civic Housing Stipend Board",
        min_gpa: 2.8,
        allowed_majors: ["ALL"],
        max_income_tier: "tier_2_30k_to_60k",
        regions: ["US", "CA", "EU", "NG", "GLOBAL"],
        requires_first_gen: false,
        award_usd: 1500,
        deadline: "2027-03-20",
      },
      {
        stipend_id: "housing-firstgen-transit-2027",
        title: "First-Gen Commuter & Dorm Stability Fund",
        provider: "Civic Housing Stipend Board",
        min_gpa: 2.5,
        allowed_majors: ["ALL"],
        max_income_tier: "tier_3_60k_to_100k",
        regions: ["US", "NG", "GLOBAL"],
        requires_first_gen: true,
        award_usd: 1200,
        deadline: "2027-04-10",
      },
      {
        stipend_id: "housing-global-fellow-2027",
        title: "Visiting Researcher Housing Voucher",
        provider: "Civic Housing Stipend Board",
        min_gpa: 3.3,
        allowed_majors: ["CS", "EE", "BIO", "MATH"],
        max_income_tier: "tier_3_60k_to_100k",
        regions: ["EU", "CA", "NG", "GLOBAL"],
        requires_first_gen: false,
        award_usd: 2200,
        deadline: "2027-05-01",
      },
      {
        stipend_id: "housing-emergency-micro-2027",
        title: "Rapid Semester Lease & Utility Relief Grant",
        provider: "Civic Housing Stipend Board",
        min_gpa: 2.6,
        allowed_majors: ["ALL"],
        max_income_tier: "tier_1_under_30k",
        regions: ["US", "CA", "NG", "EU", "GLOBAL"],
        requires_first_gen: false,
        award_usd: 1800,
        deadline: "2027-03-28",
      },
      {
        stipend_id: "housing-summer-co-op-2027",
        title: "Summer Lab & Co-Op Sublease Stipend",
        provider: "Civic Housing Stipend Board",
        min_gpa: 3.2,
        allowed_majors: ["CS", "EE", "BIO", "MATH"],
        max_income_tier: "tier_3_60k_to_100k",
        regions: ["US", "CA", "EU", "GLOBAL"],
        requires_first_gen: false,
        award_usd: 2500,
        deadline: "2027-04-25",
      },
    ],
  },
};

export function buildNonPiiPeerQuery() {
  const q = "List public STEM grant and housing stipend criteria JSON (0 PII)";
  return q.slice(0, 139);
}

export function buildPeerDeepLink(peerOrigin, item) {
  const id = item.program_id || item.stipend_id || item.grant_id || item.id || "";
  const isHousing =
    item.category === "housing" ||
    Boolean(item.stipend_id) ||
    String(id).startsWith("housing");
  const paramName = isHousing ? "stipend_id" : "program_id";
  const base = String(
    peerOrigin || (isHousing ? FALLBACK_PEER_CATALOGS.housing.origin : FALLBACK_PEER_CATALOGS.stem.origin)
  ).replace(/\/$/, "");
  if (!id) return `${base}/`;
  return `${base}/?${paramName}=${encodeURIComponent(id)}`;
}

export function normalizeIncomeTier(slyData = {}) {
  if (slyData.income_tier && INCOME_TIER_RANK[slyData.income_tier]) {
    return slyData.income_tier;
  }
  if (slyData.income !== undefined && slyData.income !== null && slyData.income !== "") {
    return downgradeIncomeToTier(slyData.income);
  }
  return null;
}

export const GPA_BAND_MIN = {
  band_3_7_plus: 3.7,
  "band_3.7_plus": 3.7,
  "band_3.5_to_3.69": 3.5,
  "band_3.3_to_3.69": 3.3,
  "band_3.3_to_3.49": 3.3,
  "band_3.0_to_3.29": 3.0,
  "band_under_3.0": 0,
};

export function normalizeGpa(slyData = {}) {
  if (slyData.gpa !== undefined && slyData.gpa !== null && slyData.gpa !== "") {
    const n = Number(slyData.gpa);
    return Number.isFinite(n) ? n : null;
  }
  if (slyData.gpa_band && GPA_BAND_MIN[slyData.gpa_band] !== undefined) {
    return GPA_BAND_MIN[slyData.gpa_band];
  }
  return null;
}

/**
 * Validate a structured opportunity record returned from a peer origin.
 * Returns normalized record when valid, or explicit validation errors.
 */
export function validateCatalogRecord(item, category = "stem") {
  const errors = [];
  if (!item || typeof item !== "object") {
    return { valid: false, errors: ["Record must be a JSON object."] };
  }
  const id = item.program_id || item.stipend_id || item.id;
  if (typeof id !== "string" || !id.trim()) errors.push("Missing non-empty program_id/stipend_id/id.");
  if (typeof item.title !== "string" || !item.title.trim()) errors.push("Missing non-empty title.");
  if (typeof item.provider !== "string" || !item.provider.trim()) errors.push("Missing non-empty provider.");

  const minGpa = Number(item.min_gpa);
  if (typeof item.min_gpa !== "number" || !Number.isFinite(minGpa) || minGpa < 0 || minGpa > 4.0) {
    errors.push("min_gpa must be a finite number between 0.0 and 4.0.");
  }

  if (
    !Array.isArray(item.allowed_majors) ||
    !item.allowed_majors.length ||
    !item.allowed_majors.every((m) => typeof m === "string" && m.trim())
  ) {
    errors.push("allowed_majors must be a non-empty array of strings.");
  }

  if (typeof item.max_income_tier !== "string" || !Object.hasOwn(INCOME_TIER_RANK, item.max_income_tier)) {
    errors.push(`max_income_tier must be one of: ${Object.keys(INCOME_TIER_RANK).join(", ")}.`);
  }

  if (
    !Array.isArray(item.regions) ||
    !item.regions.length ||
    !item.regions.every((r) => typeof r === "string" && r.trim())
  ) {
    errors.push("regions must be a non-empty array of strings.");
  }

  if (typeof item.requires_first_gen !== "boolean") {
    errors.push("requires_first_gen must be a boolean.");
  }

  const awardUsd = Number(item.award_usd);
  if (typeof item.award_usd !== "number" || !Number.isFinite(awardUsd) || awardUsd <= 0) {
    errors.push("award_usd must be a finite number > 0.");
  }

  if (typeof item.deadline !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(item.deadline) ||
      !Number.isFinite(Date.parse(item.deadline)) || new Date(item.deadline).toISOString().slice(0, 10) !== item.deadline) {
    errors.push("deadline must be an ISO date string (YYYY-MM-DD).");
  }

  if (errors.length) {
    return { valid: false, errors };
  }

  const resolvedCategory =
    category === "housing" || item.category === "housing" || Boolean(item.stipend_id)
      ? "housing"
      : "stem";

  return {
    valid: true,
    errors: [],
    record: {
      ...item,
      id: id.trim(),
      title: item.title.trim(),
      provider: item.provider.trim(),
      min_gpa: minGpa,
      allowed_majors: item.allowed_majors.map((m) => m.trim().toUpperCase()),
      max_income_tier: item.max_income_tier,
      regions: item.regions.map((r) => r.trim().toUpperCase()),
      requires_first_gen: item.requires_first_gen,
      award_usd: awardUsd,
      deadline: item.deadline,
      category: resolvedCategory,
    },
  };
}

/**
 * Pure deterministic eligibility scorer.
 * Processes sly_data strictly in-memory and returns NO raw student values.
 */
export function scoreCriteriaLocally(criteriaItems = [], slyData = {}) {
  const gpa = normalizeGpa(slyData);
  const incomeTier = normalizeIncomeTier(slyData);
  const major = slyData.major ? String(slyData.major).toUpperCase() : null;
  const region = slyData.region ? String(slyData.region).toUpperCase() : null;
  const firstGen = Boolean(slyData.first_gen);

  return criteriaItems.map((item) => {
    const id = item.program_id || item.stipend_id || item.id;
    const isHousing =
      item.category === "housing" ||
      Boolean(item.stipend_id) ||
      String(id).startsWith("housing");
    const minGpa = Number(item.min_gpa ?? 0);
    const allowedMajors = (item.allowed_majors || ["ALL"]).map((m) => String(m).toUpperCase());
    const maxTier = item.max_income_tier || "tier_4_over_100k";
    const regions = (item.regions || ["GLOBAL"]).map((r) => String(r).toUpperCase());
    const requiresFirstGen = Boolean(item.requires_first_gen);

    const checks = {
      gpa_ok: gpa !== null && Number.isFinite(gpa) ? gpa >= minGpa : false,
      major_ok: allowedMajors.includes("ALL") || (major ? allowedMajors.includes(major) : false),
      income_ok:
        incomeTier && INCOME_TIER_RANK[incomeTier] && INCOME_TIER_RANK[maxTier]
          ? INCOME_TIER_RANK[incomeTier] <= INCOME_TIER_RANK[maxTier]
          : false,
      region_ok: regions.includes("GLOBAL") || (region ? regions.includes(region) : false),
      first_gen_ok: !requiresFirstGen || firstGen,
    };

    const eligible = Object.values(checks).every(Boolean);
    const passedCount = Object.values(checks).filter(Boolean).length;
    const peerOrigin =
      item.peer_origin ||
      (isHousing ? FALLBACK_PEER_CATALOGS.housing.origin : FALLBACK_PEER_CATALOGS.stem.origin);

    const criterion_pills = [
      {
        key: "gpa",
        label: "GPA",
        ok: checks.gpa_ok,
        rule: `≥ ${minGpa.toFixed(1)}`,
      },
      {
        key: "major",
        label: "Major",
        ok: checks.major_ok,
        rule: allowedMajors.includes("ALL") ? "Any" : allowedMajors.join("/"),
      },
      {
        key: "income_tier",
        label: "Income Tier",
        ok: checks.income_ok,
        rule: `≤ ${INCOME_TIER_LABEL[maxTier] || maxTier}`,
      },
      {
        key: "region",
        label: "Region",
        ok: checks.region_ok,
        rule: regions.includes("GLOBAL") ? "Global" : regions.join("/"),
      },
      {
        key: "first_gen",
        label: "First-Gen",
        ok: checks.first_gen_ok,
        rule: requiresFirstGen ? "Required" : "Optional",
      },
    ];

    return {
      grant_id: id,
      title: item.title,
      provider: item.provider || "Peer Opportunity",
      category: isHousing ? "housing" : "stem",
      peer_origin: peerOrigin,
      peer_source: item.peer_source || "offline-fallback",
      catalog_updated_at: item.catalog_updated_at || null,
      fetched_at: item.fetched_at || null,
      deep_link_url: buildPeerDeepLink(peerOrigin, {
        ...item,
        category: isHousing ? "housing" : "stem",
      }),
      award_usd: Number(item.award_usd || 0),
      deadline: item.deadline || "TBD",
      eligible,
      match_score: Math.round((passedCount / 5) * 100),
      checks,
      criterion_pills,
      criteria_summary: eligible
        ? "Meets all 5 GPA, major, income-tier, region, and first-gen thresholds."
        : `Unmet checks: ${Object.entries(checks)
            .filter(([, ok]) => !ok)
            .map(([k]) => k.replace("_ok", "").replace("_", "-"))
            .join(", ")}`,
    };
  });
}
