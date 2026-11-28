const ENDPOINT = "https://api.meshy.ai/openapi/v2/text-to-3d";
const noStore = { "Cache-Control": "no-store" };
const error = (message: string, status = 400) => Response.json({ error: message }, { status, headers: noStore });
const seasons = ["Spring", "Summer", "Autumn", "Winter"];

async function pause(ms: number) {
  await new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchMeshy(url: string, init: RequestInit, attempts = 1, timeout = 30000, fetcher: typeof fetch = fetch) {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetcher(url, { ...init, signal: controller.signal });
      if (attempt + 1 < attempts && [429, 500, 502, 503, 504].includes(response.status)) {
        const retryAfter = Math.min(2000, Math.max(400, Number(response.headers.get("retry-after") || 0) * 1000));
        await pause(retryAfter || 600 * (attempt + 1));
        continue;
      }
      return response;
    } catch (caught) {
      lastError = caught;
      if (attempt + 1 >= attempts) break;
      await pause(600 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  const detail = lastError instanceof Error ? `${lastError.name}: ${lastError.message}` : "unknown fetch failure";
  console.error(JSON.stringify({ scope: "meshy-upstream", detail: detail.slice(0, 180) }));
  throw lastError instanceof Error ? lastError : new Error("Meshy request failed");
}

export async function handleMeshy(request: Request, fetcher: typeof fetch, serverKey: string | undefined, allowedOrigin?: string) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin && origin !== allowedOrigin) return error("Please send requests from this site.", 403);
  const key = serverKey?.trim();
  if (!key || key.length < 8 || key.length > 512 || /[\r\n]/.test(key)) return error("The generation service is not configured.", 503);
  if (Number(request.headers.get("content-length") || 0) > 8192) return error("The request is too large.", 413);

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return error("The request could not be read."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return error("The request could not be read.");

  const action = body.action;
  const taskId = typeof body.taskId === "string" ? body.taskId : "";
  if (["status", "refine", "model"].includes(String(action)) && !/^[a-zA-Z0-9_-]{1,100}$/.test(taskId)) return error("The task reference is invalid.");

  let url = ENDPOINT;
  let payload: Record<string, unknown> | undefined;
  if (action === "status" || action === "model") url += "/" + taskId;
  else if (action === "create") {
    const { season, place, scent, details = "" } = body;
    if (typeof season !== "string" || !seasons.includes(season)) return error("Choose a season.");
    if (typeof place !== "string" || !place.trim() || place.trim().length > 120) return error("Describe the place in 1–120 characters.");
    if (typeof scent !== "string" || !scent.trim() || scent.trim().length > 160) return error("Describe the scent in 1–160 characters.");
    if (typeof details !== "string" || details.length > 500) return error("Memory details can be up to 500 characters.");
    payload = {
      mode: "preview",
      ai_model: "latest",
      should_remesh: true,
      target_polycount: 30000,
      target_formats: ["glb"],
      prompt: [
        "Create a cohesive, freestanding 3D environment diorama designed to become a poetic point-cloud scene.",
        "Include a clear ground plane, layered scenery, and several distinct object or material regions so each can be recolored separately.",
        "Use an open composition at human scale. No text, letters, frame, people, or background wall.",
        `Season: ${season}.`,
        `Place: ${place.trim()}.`,
        `Scent atmosphere: ${scent.trim()}.`,
        `Memory details: ${details.trim() || "soft, fragmentary, dreamlike"}.`,
      ].join(" "),
    };
  } else if (action === "refine") {
    payload = { mode: "refine", preview_task_id: taskId, enable_pbr: true, target_formats: ["glb"] };
  } else return error("This action is not supported.");

  try {
    const response = await fetchMeshy(url, {
      method: payload ? "POST" : "GET",
      headers: payload ? { Authorization: `Bearer ${key}`, "Content-Type": "application/json" } : { Authorization: `Bearer ${key}` },
      body: payload ? JSON.stringify(payload) : undefined,
    }, payload ? 1 : 3, 30000, fetcher);
    if (!response.ok) {
      const messages: Record<number, string> = {
        400: "The generation service could not use this description. Try revising it.",
        401: "The generation service could not be authenticated.",
        402: "The generation service has no remaining credit.",
        403: "The generation service is not available for this account.",
        404: "This generation task has expired. Please begin again.",
        429: "The service is busy. Please check again shortly.",
      };
      return error(messages[response.status] || `The generation service is temporarily unavailable (${response.status}).`, response.status);
    }

    const data = await response.json() as { result?: string; status?: string; progress?: number; model_urls?: { glb?: string } };
    if (action === "model") {
      const assetUrl = data.model_urls?.glb;
      if (data.status !== "SUCCEEDED" || !assetUrl) return error("The model is still forming.", 409);
      const parsed = new URL(assetUrl);
      if (parsed.protocol !== "https:" || !(parsed.hostname === "meshy.ai" || parsed.hostname.endsWith(".meshy.ai"))) return error("The model download source was not recognised.", 502);
      const asset = await fetchMeshy(assetUrl, { redirect: "follow" }, 2, 90000, fetcher);
      if (!asset.ok || !asset.body) return error("The model could not be downloaded. Try checking the task again.", 502);
      if (Number(asset.headers.get("content-length") || 0) > 100 * 1024 * 1024) return error("This model is too large to download here.", 413);
      return new Response(asset.body, { headers: { ...noStore, "Content-Type": "model/gltf-binary", "Content-Disposition": 'attachment; filename="nostalgia-point-cloud-source.glb"' } });
    }
    if (payload) {
      if (!data.result || !/^[a-zA-Z0-9_-]{1,100}$/.test(data.result)) return error("The service did not return a task reference. Please wait before trying again.", 502);
      return Response.json({ id: data.result }, { headers: noStore });
    }
    return Response.json({ status: data.status, progress: Math.max(0, Math.min(100, Number(data.progress) || 0)) }, { headers: noStore });
  } catch {
    return error(payload ? "The request timed out. It may still be processing, so check again before submitting another generation." : "The generation service could not be reached. Please check again shortly.", 502);
  }
}
