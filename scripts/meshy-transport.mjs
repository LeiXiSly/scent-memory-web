import { Agent, ProxyAgent, fetch } from "undici";

export function assetTransport(proxyFetch, directFetch) {
  return async (url, init = {}) => {
    const target = new URL(url);
    const method = (init.method || "GET").toUpperCase();
    // The API needs the local proxy on this network, but its asset CDN can
    // fail during the proxy TLS handshake. Only read-only CDN downloads may
    // use a second route. Never replay a billable API POST.
    if (target.protocol === "https:" && target.hostname === "assets.meshy.ai" && ["GET", "HEAD"].includes(method)) {
      try { return await directFetch(url, init); }
      catch (error) {
        if (init.signal?.aborted) throw error;
        return proxyFetch(url, init);
      }
    }
    return proxyFetch(url, init);
  };
}

export function createMeshyTransport(proxyUrl) {
  const proxy = new ProxyAgent(proxyUrl);
  const direct = new Agent();
  return {
    fetch: assetTransport(
      (url, init) => fetch(url, { ...init, dispatcher: proxy }),
      (url, init) => fetch(url, { ...init, dispatcher: direct }),
    ),
    close: () => Promise.all([proxy.close(), direct.close()]),
  };
}
