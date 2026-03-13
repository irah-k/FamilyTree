import { HttpRequest } from "@azure/functions";

export async function readBody<T = Record<string, unknown>>(
  req: HttpRequest
): Promise<T> {
  if (req.body) return req.body as T;
  if (!req.rawBody) return {} as T;
  try {
    return JSON.parse(req.rawBody) as T;
  } catch {
    return {} as T;
  }
}

export function json(status: number, body: unknown) {
  return {
    status,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}
