"use client";

import { FormEvent, useState } from "react";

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
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "로그인을 완료하지 못했습니다.");
      }
      window.location.href = "/404Esports";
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
      <a className="auth-brand" href="/404Esports">
        <span className="brand-mark">4E</span>
        <span className="brand-copy">
          <strong>404 ESPORTS</strong>
          <small>PUBG TEAM WORKSTATION</small>
        </span>
      </a>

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
