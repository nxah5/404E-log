import { sessionUserFromRequest } from "./auth";
import {
  database,
  ensureDatabaseSchema,
  isDatabaseConfigured,
} from "./database";

export type Role = "master" | "manager" | "coach" | "player" | "viewer";

export type SessionUser = {
  id: number;
  loginId: string;
  email: string;
  displayName: string;
  role: Role;
  active: number;
  playerId: number | null;
};

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getDb() {
  if (!isDatabaseConfigured()) {
    throw new HttpError(
      503,
      "Neon 데이터베이스가 연결되지 않았습니다. DATABASE_URL을 확인해 주세요.",
    );
  }
  return database;
}

export async function ensurePortalSchema() {
  if (!isDatabaseConfigured()) {
    throw new HttpError(
      503,
      "Neon 데이터베이스가 연결되지 않았습니다. DATABASE_URL을 확인해 주세요.",
    );
  }
  await ensureDatabaseSchema();
}

export async function authenticate(request: Request): Promise<SessionUser> {
  await ensurePortalSchema();
  const user = await sessionUserFromRequest(request);
  if (!user) {
    throw new HttpError(401, "로그인이 필요합니다.");
  }
  if (!user.active) {
    throw new HttpError(403, "비활성화된 팀 계정입니다. 매니저에게 문의해 주세요.");
  }
  return user;
}

export function requireRole(user: SessionUser, ...roles: Role[]) {
  if (!roles.includes(user.role)) {
    throw new HttpError(403, "이 작업을 수행할 권한이 없습니다.");
  }
}

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const requestUrl = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = forwardedHost || request.headers.get("host") || requestUrl.host;
  const forwardedProtocol = request.headers.get("x-forwarded-proto");
  const protocol = forwardedProtocol || requestUrl.protocol.replace(":", "");
  if (origin !== `${protocol}://${host}`) {
    throw new HttpError(403, "허용되지 않은 요청 출처입니다.");
  }
}

export function jsonError(error: unknown) {
  const databaseCode =
    typeof error === "object" && error && "code" in error
      ? String(error.code)
      : "";
  const status =
    error instanceof HttpError ? error.status : databaseCode === "23505" ? 409 : 500;
  const message =
    error instanceof HttpError
      ? error.message
      : databaseCode === "23505"
        ? "이미 등록된 이메일 또는 PUBG 계정입니다."
      : error instanceof Error && process.env.NODE_ENV !== "production"
        ? error.message
        : "요청을 처리하지 못했습니다.";
  return Response.json({ error: message }, { status });
}

export function safeJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
