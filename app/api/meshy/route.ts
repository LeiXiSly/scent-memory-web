import { handleMeshy } from "../../../lib/meshy-handler.ts";

function pagesOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return origin && origin === process.env.MESHY_PAGES_ORIGIN?.trim() ? origin : null;
}

export function OPTIONS(request: Request) {
  const origin = pagesOrigin(request);
  if (!origin || request.headers.get("access-control-request-method") !== "POST") {
    return new Response(null, { status: 403, headers: { Vary: "Origin, Access-Control-Request-Method" } });
  }
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST",
      "Access-Control-Allow-Headers": "Content-Type",
      Vary: "Origin, Access-Control-Request-Method",
    },
  });
}

export async function POST(request: Request) {
  const origin = pagesOrigin(request);
  const response = await handleMeshy(request, fetch, process.env.MESHY_API_KEY, origin ?? undefined);
  if (origin) response.headers.set("Access-Control-Allow-Origin", origin);
  response.headers.append("Vary", "Origin");
  return response;
}
