import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "127.0.0.1";

const HUB_DIR = path.join(__dirname, "apps", "hub");
const STEM_PEER_DIR = path.join(__dirname, "apps", "stem-peer");
const HOUSING_PEER_DIR = path.join(__dirname, "apps", "housing-peer");

const app = express();
app.set("trust proxy", true);

// CORS headers matching vercel.json across Hub and peer sites
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

// Block dotfiles except /.well-known/* (used by aidbridge manifests)
app.use((req, res, next) => {
  const segments = req.path.split("/");
  const hasHiddenSegment = segments.some(
    (seg) => seg.startsWith(".") && seg !== "" && seg !== ".well-known"
  );
  if (hasHiddenSegment) {
    return res.sendStatus(404);
  }
  next();
});

// Health endpoint for container readiness checks
app.get("/healthz", (_req, res) => {
  res.json({ ok: true });
});

const staticOptions = {
  dotfiles: "allow",
  setHeaders(res, filePath) {
    if (filePath.endsWith(".mjs") || filePath.endsWith(".js")) {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    } else if (filePath.endsWith(".hocon")) {
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
    }
  },
};

// Mount independent peer sites under /peers/*
app.use("/peers/stem-peer", express.static(STEM_PEER_DIR, staticOptions));
app.use("/peers/housing-peer", express.static(HOUSING_PEER_DIR, staticOptions));

// Mount AidBridge Student Hub at /
app.use(express.static(HUB_DIR, staticOptions));

app.listen(PORT, HOST, () => {
  console.log(`AidBridge Student Hub listening on http://${HOST}:${PORT}`);
  console.log(`  Hub:          http://localhost:${PORT}/`);
  console.log(`  STEM peer:    http://localhost:${PORT}/peers/stem-peer/`);
  console.log(`  Housing peer: http://localhost:${PORT}/peers/housing-peer/`);
});
