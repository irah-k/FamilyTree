import { HttpRequest } from "@azure/functions";

type ClientPrincipal = {
  userId?: string;
  userDetails?: string;
};

function parseClientPrincipal(headerValue: string): ClientPrincipal | null {
  try {
    const decoded = Buffer.from(headerValue, "base64").toString("utf-8");
    return JSON.parse(decoded);
  } catch {
    return null;
  }
}

export function getTreeId(req: HttpRequest) {
  const principalHeader =
    req.headers["x-ms-client-principal"] ||
    req.headers["X-MS-CLIENT-PRINCIPAL"];
  if (principalHeader) {
    const principal = parseClientPrincipal(principalHeader);
    if (principal?.userId) {
      return { userId: principal.userId, treeId: `tree:${principal.userId}` };
    }
    if (principal?.userDetails) {
      return {
        userId: principal.userDetails,
        treeId: `tree:${principal.userDetails}`,
      };
    }
  }

  const headerId =
    req.headers["x-ms-client-principal-name"] ||
    req.headers["x-forwarded-user"];
  if (headerId) {
    return { userId: headerId, treeId: `tree:${headerId}` };
  }

  const fallback = process.env.DEV_USER_ID || "local-user";
  return { userId: fallback, treeId: `tree:${fallback}` };
}
