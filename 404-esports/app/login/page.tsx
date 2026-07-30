import { redirect } from "next/navigation";
import AuthForm from "../auth-form";
import {
  currentSessionUser,
  masterAccountReady,
  masterEnvironmentConfigured,
} from "../../lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await currentSessionUser();
  if (user) redirect("/404Esports");

  let configurationError = "";
  try {
    const ready = await masterAccountReady();
    if (!ready) {
      configurationError = masterEnvironmentConfigured()
        ? "마스터 계정을 준비하지 못했습니다. Render 로그와 Neon 연결을 확인해 주세요."
        : "Render 환경변수 MASTER_LOGIN_ID와 MASTER_PASSWORD를 먼저 등록해 주세요.";
    }
  } catch {
    configurationError =
      "로그인 시스템을 준비하지 못했습니다. DATABASE_URL과 마스터 계정 환경변수를 확인해 주세요.";
  }

  return <AuthForm configurationError={configurationError} />;
}
