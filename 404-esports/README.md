# 404 ESPORTS WORKSTATION

PUBG 아마추어 이스포츠 팀을 위한 공개 홈페이지와 선수·매니저 전용 워크스테이션입니다.

## 제공 기능

- 진입 즉시 아이디·비밀번호 로그인
- Render 환경변수로 사전 생성되는 마스터 계정
- 마스터의 계정 생성·삭제·권한 설정·선수 연결
- 뷰어 읽기 전용, 선수·코치·매니저 운영 권한
- 코치 전용 훈련 평가와 세부 점수·피드백
- 일정, 스크림, 대회 캘린더 관리
- PUBG API 선수 등록 및 최근 14일 이내 최대 32매치 최신화
- 일반전·경쟁전·커스텀·이스포츠 등 경기 유형/플레이 모드 필터
- 선수 스탯, 팀원 스탯, 지도별 이동 동선과 교전 타임라인
- 선택한 시작·마지막 매치 기준 훈련 기록 자동 계산
- Neon PostgreSQL을 통한 접속자 공용 영구 데이터

## 배포 구조

```text
GitHub 저장소
    └─ push 시 Render 자동 배포
          ├─ Next.js 홈페이지 / API / 로그인
          ├─ Neon PostgreSQL (영구 데이터)
          └─ PUBG API (선수·매치·텔레메트리)
```

## 로컬 실행

Node.js 22.14 이상과 pnpm이 필요합니다.

```bash
cp .env.example .env.local
# .env.local에 Neon DATABASE_URL과 PUBG_API_KEY 입력
corepack enable
pnpm install
pnpm dev
```

`.env.local`에 `MASTER_LOGIN_ID`, `MASTER_PASSWORD`도 설정한 뒤
`http://localhost:3000`에 접속합니다. 서버가 마스터 계정을 자동 생성하며,
마스터 로그인 후 다른 팀 계정을 생성합니다.

## 배포

전체 절차와 점검 방법은 [DEPLOY_RENDER_NEON_KO.md](./DEPLOY_RENDER_NEON_KO.md)를 따르세요.

중요: `.env`, Neon 연결 문자열, PUBG API 키는 GitHub에 업로드하지 않습니다.
