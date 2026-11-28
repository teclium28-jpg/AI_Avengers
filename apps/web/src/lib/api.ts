/**
 * FairShare Edge API Client
 * Connects to the Cloudflare Worker Hono API backend, with offline fallback.
 */

export const API_BASE_URL = import.meta.env.VITE_API_URL || "";

export interface ApiHealthResponse {
  status: string;
  stage: string;
}

export async function checkApiHealth(): Promise<{
  online: boolean;
  stage?: string;
}> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/health`, {
      signal: controller.signal,
    });
    if (!res.ok) return { online: false };
    const data = (await res.json()) as ApiHealthResponse;
    return { online: true, stage: data.stage };
  } catch {
    return { online: false };
  } finally {
    clearTimeout(timeoutId);
  }
}
