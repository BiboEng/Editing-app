"use client";
/** Small wrapper so every request gives either data or an error with a message to show. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T>(
  url: string,
  o: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, {
      method: o.method ?? (o.body === undefined ? "GET" : "POST"),
      headers: o.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
      signal: o.signal,
      cache: "no-store",
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError("offline", "Can't reach the server. Check your connection and try again.", 0);
  }
  const j = (await r.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  if (!r.ok)
    throw new ApiError(
      j?.error?.code ?? "server",
      j?.error?.message ?? "Something went wrong on our side. Please try again.",
      r.status,
    );
  return j as T;
}
