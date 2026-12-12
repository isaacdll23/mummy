import express from "express";
import { createRequestHandler } from "@react-router/express";

if (!process.env.MUMMY_SECRET || !process.env.MUMMY_URL)
  throw Error("Set MUMMY_SECRET and MUMMY_URL");
const publicURL = new URL(process.env.MUMMY_URL);
process.env.MUMMY_SERVER = "1";
const build = await import("../build/server/index.js");
const app = express();
app.disable("x-powered-by");
// Derive the external origin only from operator configuration, even behind TLS termination.
app.set("trust proxy", 1);
app.use((req, res, next) => {
  req.headers.host = publicURL.host;
  req.headers["x-forwarded-host"] = publicURL.host;
  req.headers["x-forwarded-proto"] = publicURL.protocol.slice(0, -1);
  if (req.method === "POST") {
    const limit = req.path === "/webhooks/github" ? 25000000 : 100000;
    if (
      !req.headers["content-length"] ||
      Number(req.headers["content-length"]) > limit
    )
      return res.sendStatus(413);
  }
  next();
});
app.use(
  "/assets",
  express.static("build/client/assets", { immutable: true, maxAge: "1y" }),
);
app.use(createRequestHandler({ build, mode: "production" }));
const server = app.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || "0.0.0.0",
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    globalThis.mummy?.stop();
    server.close();
  });
