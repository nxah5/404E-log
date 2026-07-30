import {
  expiredSessionCookie,
  revokeSession,
  sessionTokenFromRequest,
} from "../../../../lib/auth";
import { requireSameOrigin } from "../../../../lib/portal";

async function logout(request: Request, redirectTo: boolean) {
  await revokeSession(sessionTokenFromRequest(request));
  const response = redirectTo
    ? Response.redirect(new URL("/404Esports", request.url), 303)
    : Response.json({ ok: true });
  response.headers.append("Set-Cookie", expiredSessionCookie());
  return response;
}

export async function GET(request: Request) {
  return logout(request, true);
}

export async function POST(request: Request) {
  requireSameOrigin(request);
  return logout(request, false);
}
