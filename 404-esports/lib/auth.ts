import {
  createHash,
  randomBytes,
} from "node:crypto";
import { cookies } from "next/headers";
import { database, ensureDatabaseSchema } from "./database";
import {
  hashPassword,
  validatePassword,
} from "./password";
export {
  hashPassword,
  validatePassword,
  verifyPassword,
} from "./password";

const SESSION_COOKIE = "four04_session";
const SESSION_DAYS = Math.max(
  1,
  Math.min(30, Number(process.env.SESSION_DAYS ?? 7)),
);

export type AuthUser = {
  id: number;
  loginId: string;
  email: string;
  displayName: string;
  role: "master" | "manager" | "coach" | "player" | "viewer";
  active: number;
  playerId: number | null;
};

type PasswordUser = AuthUser & {
  passwordHash: string;
};

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

type MasterGlobal = typeof globalThis & {
  four04MasterPromise?: Promise<boolean>;
};

const masterGlobal = globalThis as MasterGlobal;

function masterConfiguration() {
  return {
    loginId: process.env.MASTER_LOGIN_ID?.trim() ?? "",
    password: process.env.MASTER_PASSWORD ?? "",
    displayName: process.env.MASTER_DISPLAY_NAME?.trim() || "404 MASTER",
  };
}

export function validateLoginId(loginId: string) {
  if (!/^[A-Za-z0-9._-]{3,40}$/.test(loginId)) {
    throw new Error(
      "아이디는 영문, 숫자, 마침표, 밑줄, 하이픈으로 3~40자까지 입력해 주세요.",
    );
  }
}

export function masterEnvironmentConfigured() {
  const config = masterConfiguration();
  return Boolean(config.loginId && config.password);
}

export async function ensureMasterAccount() {
  if (!masterEnvironmentConfigured()) return false;
  if (!masterGlobal.four04MasterPromise) {
    masterGlobal.four04MasterPromise = (async () => {
      await ensureDatabaseSchema();
      const config = masterConfiguration();
      validateLoginId(config.loginId);
      validatePassword(config.password);
      const passwordHash = await hashPassword(config.password);
      const existing = await database
        .prepare(
          "SELECT id FROM users WHERE lower(login_id) = lower(?) LIMIT 1",
        )
        .bind(config.loginId)
        .first<{ id: number }>();
      let masterId = existing?.id ?? null;
      if (masterId) {
        await database
          .prepare(
            `UPDATE users SET display_name = ?, password_hash = ?,
              role = 'manager', is_master = 1, active = 1,
              updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
          )
          .bind(config.displayName.slice(0, 60), passwordHash, masterId)
          .run();
      } else {
        const created = await database
          .prepare(
            `INSERT INTO users
              (login_id, email, display_name, password_hash, role, is_master, active)
             VALUES (?, ?, ?, ?, 'manager', 1, 1)
             RETURNING id`,
          )
          .bind(
            config.loginId,
            `${config.loginId.toLowerCase()}@master.404esports.local`,
            config.displayName.slice(0, 60),
            passwordHash,
          )
          .first<{ id: number }>();
        masterId = created?.id ?? null;
      }
      if (!masterId) {
        throw new Error("마스터 계정을 생성하지 못했습니다.");
      }
      await database
        .prepare("UPDATE users SET is_master = 0 WHERE is_master = 1 AND id <> ?")
        .bind(masterId)
        .run();
      return true;
    })().catch((error) => {
      masterGlobal.four04MasterPromise = undefined;
      throw error;
    });
  }
  return masterGlobal.four04MasterPromise;
}

export async function masterAccountReady() {
  await ensureDatabaseSchema();
  await ensureMasterAccount();
  const row = await database
    .prepare("SELECT COUNT(*) AS count FROM users WHERE is_master = 1 AND active = 1")
    .first<{ count: string | number }>();
  return Number(row?.count ?? 0) > 0;
}

export async function usersExist() {
  await ensureDatabaseSchema();
  const row = await database
    .prepare("SELECT COUNT(*) AS count FROM users")
    .first<{ count: string | number }>();
  return Number(row?.count ?? 0) > 0;
}

export async function findPasswordUser(loginId: string) {
  await ensureDatabaseSchema();
  await ensureMasterAccount();
  return database
    .prepare(
      `SELECT u.id, u.login_id AS loginId, u.email,
        u.display_name AS displayName,
        u.password_hash AS passwordHash, u.active,
        CASE WHEN u.is_master = 1 THEN 'master' ELSE u.role END AS role,
        p.id AS playerId
       FROM users u LEFT JOIN players p ON p.user_id = u.id
       WHERE lower(u.login_id) = lower(?) LIMIT 1`,
    )
    .bind(loginId)
    .first<PasswordUser>();
}

export async function createSession(userId: number) {
  await ensureDatabaseSchema();
  const token = randomBytes(32).toString("base64url");
  const tokenHash = sha256(token);
  await database
    .prepare("DELETE FROM auth_sessions WHERE expires_at <= CURRENT_TIMESTAMP")
    .run();
  await database
    .prepare(
      `INSERT INTO auth_sessions (user_id, token_hash, expires_at)
       VALUES (?, ?, CURRENT_TIMESTAMP + (? * INTERVAL '1 day'))`,
    )
    .bind(userId, tokenHash, SESSION_DAYS)
    .run();
  return token;
}

export async function revokeSession(token: string | null | undefined) {
  if (!token) return;
  await ensureDatabaseSchema();
  await database
    .prepare("DELETE FROM auth_sessions WHERE token_hash = ?")
    .bind(sha256(token))
    .run();
}

export async function sessionUserFromToken(token: string | null | undefined) {
  if (!token) return null;
  await ensureDatabaseSchema();
  const user = await database
    .prepare(
      `SELECT u.id, u.login_id AS loginId, u.email,
        u.display_name AS displayName,
        CASE WHEN u.is_master = 1 THEN 'master' ELSE u.role END AS role,
        u.active,
        p.id AS playerId
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN players p ON p.user_id = u.id
       WHERE s.token_hash = ?
         AND s.expires_at > CURRENT_TIMESTAMP
         AND u.active = 1
       LIMIT 1`,
    )
    .bind(sha256(token))
    .first<AuthUser>();
  if (user) {
    await database
      .prepare(
        "UPDATE auth_sessions SET last_seen_at = CURRENT_TIMESTAMP WHERE token_hash = ?",
      )
      .bind(sha256(token))
      .run();
  }
  return user;
}

function tokenFromCookieHeader(cookieHeader: string | null) {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [name, ...valueParts] = part.trim().split("=");
    if (name === SESSION_COOKIE) {
      return decodeURIComponent(valueParts.join("="));
    }
  }
  return null;
}

export function sessionTokenFromRequest(request: Request) {
  return tokenFromCookieHeader(request.headers.get("cookie"));
}

export async function sessionUserFromRequest(request: Request) {
  return sessionUserFromToken(sessionTokenFromRequest(request));
}

export async function currentSessionUser() {
  const cookieStore = await cookies();
  return sessionUserFromToken(cookieStore.get(SESSION_COOKIE)?.value);
}

export function sessionCookie(token: string) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function expiredSessionCookie() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

function loginKey(request: Request, loginId: string) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  return sha256(`${ip}|${loginId.toLowerCase()}`);
}

export async function assertLoginAllowed(request: Request, loginId: string) {
  await ensureDatabaseSchema();
  const row = await database
    .prepare(
      `SELECT locked_until AS lockedUntil
       FROM auth_login_attempts WHERE key_hash = ?`,
    )
    .bind(loginKey(request, loginId))
    .first<{ lockedUntil: string | null }>();
  if (row?.lockedUntil && new Date(row.lockedUntil).getTime() > Date.now()) {
    throw new Error("로그인 시도가 많습니다. 15분 후 다시 시도해 주세요.");
  }
}

export async function recordLoginFailure(request: Request, loginId: string) {
  await ensureDatabaseSchema();
  await database
    .prepare(
      `INSERT INTO auth_login_attempts
        (key_hash, attempts, window_started_at, locked_until)
       VALUES (?, 1, CURRENT_TIMESTAMP, NULL)
       ON CONFLICT(key_hash) DO UPDATE SET
         attempts = CASE
           WHEN auth_login_attempts.window_started_at <
             CURRENT_TIMESTAMP - INTERVAL '15 minutes'
           THEN 1
           ELSE auth_login_attempts.attempts + 1
         END,
         window_started_at = CASE
           WHEN auth_login_attempts.window_started_at <
             CURRENT_TIMESTAMP - INTERVAL '15 minutes'
           THEN CURRENT_TIMESTAMP
           ELSE auth_login_attempts.window_started_at
         END,
         locked_until = CASE
           WHEN (
             CASE
               WHEN auth_login_attempts.window_started_at <
                 CURRENT_TIMESTAMP - INTERVAL '15 minutes'
               THEN 1
               ELSE auth_login_attempts.attempts + 1
             END
           ) >= 5
           THEN CURRENT_TIMESTAMP + INTERVAL '15 minutes'
           ELSE NULL
         END`,
    )
    .bind(loginKey(request, loginId))
    .run();
}

export async function clearLoginFailures(request: Request, loginId: string) {
  await ensureDatabaseSchema();
  await database
    .prepare("DELETE FROM auth_login_attempts WHERE key_hash = ?")
    .bind(loginKey(request, loginId))
    .run();
}
