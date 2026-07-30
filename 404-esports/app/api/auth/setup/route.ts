export async function POST() {
  return Response.json(
    {
      error:
        "마스터 계정은 Render 환경변수 MASTER_LOGIN_ID와 MASTER_PASSWORD로 사전 설정합니다.",
    },
    { status: 410 },
  );
}
