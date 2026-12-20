import { serve } from "@hono/node-server";
import { Hono } from "hono";
import fs from "node:fs";
import path from "node:path";
import { apiApp } from "../functions/lib/app";
import type { Env } from "../functions/lib/types";
import { createSqliteD1 } from "./d1-sqlite-adapter";

const rootDir = process.cwd();
const dbDir = path.join(rootDir, ".wrangler");
fs.mkdirSync(dbDir, { recursive: true });
const dbPath = path.join(dbDir, "local-dev.sqlite");

const db = createSqliteD1(dbPath, path.join(rootDir, "migrations"));

const localEnv: Env = {
  DB: db,
  APP_NAME: "TeachMeNow IELTS Programme (Local Dev)",
  TEACHMENOW_PUBLIC_URL: process.env.TEACHMENOW_PUBLIC_URL || "https://teachmenow.ai",
  TEACHMENOW_MODE: (process.env.TEACHMENOW_MODE as "sandbox" | "live") || "sandbox",
  TEACHMENOW_API_BASE_URL:
    process.env.TEACHMENOW_API_BASE_URL || "http://ec2-16-61-48-69.eu-west-2.compute.amazonaws.com:8500",
  TEACHMENOW_API_KEY: process.env.TEACHMENOW_API_KEY,
  TEACHMENOW_WEBHOOK_SECRET:
    process.env.TEACHMENOW_WEBHOOK_SECRET || "teachmenow-ielts-local-dev-webhook-secret",
  SESSION_SECRET:
    process.env.SESSION_SECRET || "teachmenow-ielts-local-dev-session-secret-change-me",
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  RESEND_FROM: process.env.RESEND_FROM,
  SITE_URL: process.env.SITE_URL,
};

const distDir = path.join(rootDir, "dist");
const server = new Hono();

server.all("/api/*", (c) => apiApp.fetch(c.req.raw, localEnv));

// Serve static build if dist/ exists
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".ico": "image/x-icon",
};

server.get("*", (c) => {
  if (!fs.existsSync(distDir)) {
    return c.text("API server running on :8788. Start Vite with `npm run dev` or build with `npm run build`.");
  }
  const reqPath = new URL(c.req.url).pathname;
  const candidate = path.join(distDir, reqPath === "/" ? "index.html" : reqPath);
  const filePath = fs.existsSync(candidate) && fs.statSync(candidate).isFile()
    ? candidate
    : path.join(distDir, "index.html");
  const ext = path.extname(filePath);
  return new Response(fs.readFileSync(filePath), {
    headers: { "Content-Type": MIME[ext] || "application/octet-stream" },
  });
});

const port = Number(process.env.PORT || 8788);
console.log(`TeachMeNow IELTS Programme local server running at http://127.0.0.1:${port}`);
console.log(`SQLite DB: ${dbPath}`);
serve({ fetch: server.fetch, port });
