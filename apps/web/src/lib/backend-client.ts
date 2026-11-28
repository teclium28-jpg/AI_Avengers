import type { DecisionService } from "../../../api/src/service.ts";
import type {
  AcceptRequest,
  ImportRequest,
  EventRequest,
  ReviewRequest,
} from "../../../api/src/contracts.ts";
export type SessionInfo = Awaited<ReturnType<DecisionService["session"]>>;
export type Workspace = Awaited<ReturnType<DecisionService["workspace"]>>;
export class BackendError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
export function createBackendClient(options: {
  token: () => Promise<string | null> | string | null;
  organizationId: string;
  baseUrl?: string;
  fetcher?: typeof fetch;
}) {
  async function request<T>(
    path: string,
    body?: unknown,
    method = body === undefined ? "GET" : "POST",
    key?: string,
    blob = false,
  ): Promise<T> {
    const token = await options.token();
    if (!token)
      throw new BackendError(401, "SESSION_REQUIRED", "Sign in to continue.");
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await (options.fetcher ?? fetch)(
        (options.baseUrl ?? "").replace(/\/$/, "") + "/api/v1" + path,
        {
          method,
          signal: controller.signal,
          headers: {
            Authorization: "Bearer " + token,
            "X-Organization-Id": options.organizationId,
            ...(body === undefined
              ? {}
              : { "Content-Type": "application/json" }),
            ...(key ? { "Idempotency-Key": key } : {}),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        },
      );
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new BackendError(
          response.status,
          payload?.error?.code ?? "REQUEST_FAILED",
          payload?.error?.message ?? "The request could not be completed.",
          payload?.error?.details,
        );
      }
      return (blob ? await response.blob() : await response.json()) as T;
    } catch (error) {
      if (error instanceof BackendError) throw error;
      throw new BackendError(
        0,
        "NETWORK_ERROR",
        "Cannot reach the server. Your draft is preserved. Retry the same action after reconnecting.",
      );
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    session: () => request<SessionInfo>("/session"),
    workspace: (id: string) =>
      request<Workspace>(`/periods/${encodeURIComponent(id)}/workspace`),
    movement: (id: string) => request<Awaited<ReturnType<DecisionService["movement"]>>>(`/movements/${encodeURIComponent(id)}`),
    movements: (period: string, cursor: string) => request<Awaited<ReturnType<DecisionService["movements"]>>>(`/periods/${encodeURIComponent(period)}/movements?cursor=${encodeURIComponent(cursor)}`),
    import: (body: ImportRequest, key: string) =>
      request<Record<string, unknown>>("/imports", body, "POST", key),
    accept: (body: AcceptRequest, key: string) =>
      request<{
        revision: number;
        receiptId: string;
        planId: string;
        fingerprint: string;
      }>("/plans/accept", body, "POST", key),
    event: (id: string, body: EventRequest) =>
      request<Record<string, unknown>>(
        `/movements/${encodeURIComponent(id)}/events`,
        body,
      ),
    review: (id: string, body: ReviewRequest, key: string) =>
      request<Record<string, unknown>>(
        `/reviews/${encodeURIComponent(id)}`,
        body,
        "PATCH",
        key,
      ),
    replay: (id: string) =>
      request<Awaited<ReturnType<DecisionService["replay"]>>>(
        `/receipts/${encodeURIComponent(id)}/replay`,
      ),
    export: (id: string, format: "csv" | "html") =>
      request<Blob>(
        `/receipts/${encodeURIComponent(id)}/export?format=${format}`,
        undefined,
        "GET",
        undefined,
        true,
      ),
  };
}
export type BackendClient = ReturnType<typeof createBackendClient>;
