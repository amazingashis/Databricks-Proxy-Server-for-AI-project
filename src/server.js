const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");

dotenv.config();

const app = express();

const {
  PORT = "8787",
  HOST = "127.0.0.1",
  DATABRICKS_ENDPOINT,
  DATABRICKS_TOKEN,
  REQUEST_TIMEOUT_MS = "120000",
  ALLOWED_ORIGINS = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8080,http://127.0.0.1:8080"
} = process.env;

if (!DATABRICKS_ENDPOINT) {
  throw new Error("Missing DATABRICKS_ENDPOINT in environment");
}

if (!DATABRICKS_TOKEN) {
  throw new Error("Missing DATABRICKS_TOKEN in environment");
}

const allowedOrigins = ALLOWED_ORIGINS.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error("Origin not allowed by proxy CORS policy"));
    }
  })
);

app.use(express.json({ limit: "10mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/v1/invocations", async (req, res) => {
  const controller = new AbortController();
  const timeout = Number.parseInt(REQUEST_TIMEOUT_MS, 10);
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const upstream = await fetch(DATABRICKS_ENDPOINT, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${DATABRICKS_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(req.body),
      signal: controller.signal
    });

    const responseText = await upstream.text();

    res.status(upstream.status);
    const contentType = upstream.headers.get("content-type") || "application/json";
    res.set("content-type", contentType);
    res.send(responseText);
  } catch (error) {
    if (error && error.name === "AbortError") {
      return res.status(504).json({
        error: "Upstream Databricks request timed out"
      });
    }

    return res.status(502).json({
      error: "Failed to call Databricks",
      detail: error && error.message ? error.message : "Unknown proxy error"
    });
  } finally {
    clearTimeout(timeoutId);
  }
});

app.listen(Number.parseInt(PORT, 10), HOST, () => {
  console.log(`Databricks proxy listening on http://${HOST}:${PORT}`);
  console.log(`Forwarding requests to: ${DATABRICKS_ENDPOINT}`);
});
