"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

async function loginRequest(values: Record<string, FormDataEntryValue>) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    });
    const body = await response.text();
    let payload: { error?: string } = {};
    try {
      payload = body ? (JSON.parse(body) as { error?: string }) : {};
    } catch {
      if (
        response.status === 404 &&
        body.trim().toLowerCase() === "not found" &&
        attempt < 2
      ) {
        await new Promise((resolve) =>
          window.setTimeout(resolve, 700 * (attempt + 1)),
        );
        continue;
      }
      throw new Error(
        response.status === 404
          ? "Render 서버가 시작 중입니다. 잠시 후 다시 로그인해 주세요."
          : "로그인 서버의 응답을 확인하지 못했습니다.",
      );
    }
    return { response, payload };
  }
  throw new Error("Render 서버가 시작 중입니다. 잠시 후 다시 로그인해 주세요.");
}

export default function AuthForm({
  configurationError = "",
}: {
  configurationError?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(configurationError);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (configurationError) return;
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form.entries());
    setBusy(true);
    setError("");
    try {
      const { response, payload } = await loginRequest(values);
      if (!response.ok) {
        throw new Error(payload.error ?? "로그인을 완료하지 못했습니다.");
      }
      window.location.replace("/");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "요청을 완료하지 못했습니다.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <Link className="auth-brand" href="/">
        <span className="brand-mark">4E</span>
        <span className="brand-copy">
          <strong>404 ESPORTS</strong>
          <small>PUBG TEAM WORKSTATION</small>
        </span>
      </Link>

      <section className="auth-panel">
        <div className="auth-panel-copy">
          <p className="public-kicker">
            <span /> SECURE TEAM ACCESS
          </p>
          <h1>
            팀 전용
            <br />
            워크스테이션 로그인
          </h1>
          <p>
            마스터가 등록한 아이디와 비밀번호로 로그인하세요.
            계정 역할에 따라 조회·운영·훈련 평가 권한이 적용됩니다.
          </p>
        </div>

        <form className="auth-form" onSubmit={submit}>
          <div className="auth-form-head">
            <small>MEMBER LOGIN</small>
            <strong>팀 계정</strong>
          </div>

          <label>
            <span>아이디</span>
            <input
              name="loginId"
              type="text"
              maxLength={180}
              autoComplete="username"
              autoCapitalize="none"
              placeholder="아이디 입력"
              required
            />
          </label>
          <label>
            <span>비밀번호</span>
            <input
              name="password"
              type="password"
              minLength={10}
              maxLength={128}
              autoComplete="current-password"
              placeholder="10자 이상"
              required
            />
          </label>

          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}

          <button
            className="button primary auth-submit"
            disabled={busy || Boolean(configurationError)}
          >
            {configurationError
              ? "서버 설정 확인 필요"
              : busy
                ? "확인 중..."
                : "워크스테이션 접속"}
          </button>
          <small className="auth-security-note">
            비밀번호는 scrypt 방식으로 암호화되며 원문으로 저장되지 않습니다.
          </small>
        </form>
      </section>
    </main>
  );
}
