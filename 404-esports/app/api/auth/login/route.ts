import {
  assertLoginAllowed,
  clearLoginFailures,
  createSession,
  findPasswordUser,
  recordLoginFailure,
  sessionCookie,
  verifyPassword,
} from "../../../../lib/auth";
import { HttpError, jsonError, requireSameOrigin } from "../../../../lib/portal";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const payload = (await request.json()) as Record<string, unknown>;
    const loginId = String(payload.loginId ?? "").trim().slice(0, 180);
    const password = String(payload.password ?? "").slice(0, 128);
    if (!loginId || !password) {
      throw new HttpError(400, "아이디와 비밀번호를 입력해 주세요.");
    }

    try {
      await assertLoginAllowed(request, loginId);
    } catch (error) {
      throw new HttpError(
        429,
        error instanceof Error
          ? error.message
          : "잠시 후 다시 로그인해 주세요.",
      );
    }

    const user = await findPasswordUser(loginId);
    const valid = user
      ? await verifyPassword(password, user.passwordHash)
      : await verifyPassword(password, "invalid");
    if (!user || !valid || !user.active) {
      await recordLoginFailure(request, loginId);
      throw new HttpError(401, "아이디 또는 비밀번호가 올바르지 않습니다.");
    }

    await clearLoginFailures(request, loginId);
    const token = await createSession(user.id);
    const response = Response.json({
      ok: true,
      user: {
        displayName: user.displayName,
        role: user.role,
      },
    });
    response.headers.append("Set-Cookie", sessionCookie(token));
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
