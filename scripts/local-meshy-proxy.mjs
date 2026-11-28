import { Buffer } from "node:buffer";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createMeshyTransport } from "./meshy-transport.mjs";

// Run only the local Meshy route in Node: workerd's fetch does not use
// Windows' system proxy. The production Worker keeps its normal route.
export function localMeshyProxy(handler, env) {
  const transport = createMeshyTransport(env.MESHY_PROXY_URL);
  return {
    name: "local-meshy-proxy",
    apply: "serve",
    configureServer(server) {
      server.httpServer?.once("close", () => { void transport.close(); });
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split("?")[0] !== "/api/meshy") return next();
        res.setHeader("Cache-Control", "no-store");
        if (req.method !== "POST") {
          res.writeHead(405, { Allow: "POST" }); res.end(); return;
        }
        // This bridge is for loopback development only.
        const host = req.headers.host || "";
        if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)) {
          res.writeHead(403); res.end(); return;
        }
        try {
          const chunks = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 8192) {
              res.writeHead(413, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ error: "The request is too large." })); return;
            }
            chunks.push(chunk);
          }
          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
          }
          const request = new Request(`http://${host}${req.url}`, {
            method: "POST", headers, body: Buffer.concat(chunks),
          });
          const response = await handler(request, transport.fetch, env.MESHY_API_KEY);
          res.writeHead(response.status, Object.fromEntries(response.headers));
          if (response.body) await pipeline(Readable.fromWeb(response.body), res);
          else res.end();
        } catch {
          if (!res.headersSent) {
            res.writeHead(502, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "The local proxy could not be reached. Check that your proxy application is running." }));
          } else res.destroy();
        }
      });
      console.log("Meshy local API: proxy enabled");
    },
  };
}
