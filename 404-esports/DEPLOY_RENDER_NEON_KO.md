# GitHub + Render + Neon 배포 안내서

이 프로젝트를 공개 홈페이지로 운영하는 권장 구성입니다.

- **GitHub**: 소스 코드와 버전 관리
- **Render Web Service**: Next.js 홈페이지와 서버 API 실행
- **Neon PostgreSQL**: 일정, 계정, 선수, 매치, 훈련 기록 영구 저장
- **PUBG API**: 선수와 매치·텔레메트리 데이터 수집

Render의 로컬 파일에 운영 데이터를 저장하지 않기 때문에 재배포되거나 서버가 재시작되어도 Neon의 데이터는 유지됩니다.

## 0. 준비물

다음 계정을 준비합니다.

1. GitHub 계정
2. Neon 계정
3. Render 계정
4. PUBG Developer Portal에서 발급한 API 키

보안 원칙:

- `.env`와 `.env.local`은 GitHub에 올리지 않습니다.
- Neon 연결 문자열과 PUBG API 키는 Render의 **Environment**에만 입력합니다.
- 채팅이나 공개 저장소에 올린 적이 있는 PUBG API 키는 노출된 것으로 보고 재발급한 뒤 새 키를 사용하세요.
- GitHub 저장소는 비공개(Private)를 권장합니다. 홈페이지 공개 여부와 저장소 공개 여부는 별개입니다.

## 1. Neon 데이터베이스 만들기

1. [Neon Console](https://console.neon.tech/)에 로그인합니다.
2. **New Project**를 누릅니다.
3. 프로젝트 이름을 `404-esports-workstation`으로 지정합니다.
4. 가능하면 Render의 Singapore와 가까운 AWS 지역을 선택합니다.
5. 프로젝트 생성 후 **Connect**를 누릅니다.
6. **Connection pooling**을 활성화합니다.
7. 연결 문자열을 복사합니다.

복사한 주소는 다음과 비슷하며 호스트명에 `-pooler`가 포함되어야 합니다.

```text
postgresql://USER:PASSWORD@ENDPOINT-pooler.REGION.aws.neon.tech/neondb?sslmode=verify-full
```

이 앱은 최초 연결 시 필요한 테이블과 인덱스를 자동 생성합니다. Neon SQL Editor에서 별도 SQL을 실행할 필요는 없습니다.

## 2. GitHub 저장소에 올리기

GitHub에서 새 비공개 저장소를 만들고 이름을 `404-esports-workstation`으로 지정합니다. README나 `.gitignore`를 GitHub에서 추가하지 않고 빈 저장소로 만드는 것이 가장 간단합니다.

이 폴더 **안의 파일들**이 GitHub 저장소 최상단에 오도록 업로드해야 합니다. 상위 `404-esports-render` 폴더 자체를 한 단계 더 감싸서 올리면 `render.yaml`을 찾지 못합니다.

웹 업로드 대신 터미널을 사용할 경우, 이 프로젝트 폴더에서 다음을 실행합니다.

```bash
git init
git add .
git commit -m "Deploy 404 Esports workstation"
git branch -M main
git remote add origin https://github.com/YOUR_GITHUB_ID/404-esports-workstation.git
git push -u origin main
```

`YOUR_GITHUB_ID`는 본인의 GitHub 아이디로 바꿉니다.

업로드 전에 GitHub 파일 목록에서 다음 항목이 최상단에 보이는지 확인합니다.

```text
app/
db/
lib/
public/
package.json
pnpm-lock.yaml
render.yaml
```

`.env`, `.env.local`, `node_modules/`, `.next/`는 없어야 합니다.

## 3. Render에 홈페이지 배포하기

### 권장: Blueprint로 배포

1. [Render Dashboard](https://dashboard.render.com/)에 로그인합니다.
2. **New +** → **Blueprint**를 선택합니다.
3. GitHub를 연결하고 방금 만든 저장소를 선택합니다.
4. 저장소의 `render.yaml`이 감지되면 배포 설정을 확인합니다.
5. 비밀 환경변수를 입력하라는 화면에서 다음 값을 넣습니다.

| Key | Value |
|---|---|
| `DATABASE_URL` | Neon에서 복사한 `-pooler` 연결 문자열 |
| `PUBG_API_KEY` | 새로 발급한 PUBG API 키. `Bearer `는 붙이지 않음 |
| `MASTER_LOGIN_ID` | 최초 마스터 로그인 아이디. 영문·숫자·`.`·`_`·`-` 3~40자 |
| `MASTER_PASSWORD` | 마스터 비밀번호. 10~128자 |

6. **Apply** 또는 **Deploy**를 누릅니다.

프로젝트의 `render.yaml`에는 다음 값이 이미 설정되어 있습니다.

| 항목 | 값 |
|---|---|
| 서비스 이름 | `404-esports-workstation` |
| Runtime | Node |
| Region | Singapore |
| Build Command | `corepack enable && pnpm install --frozen-lockfile && pnpm run build` |
| Start Command | `pnpm start` |
| Health Check | `/api/health` |
| 자동 배포 | `main` 브랜치에 새 커밋이 올라오면 실행 |

서비스 이름을 사용할 수 있다면 주소는 대체로 아래 형태가 됩니다.

```text
https://404-esports-workstation.onrender.com
```

이미 사용 중인 이름이면 Render가 다른 이름을 요구할 수 있습니다. 그 경우에도 서비스 이름에 `404-esports`가 포함되도록 정하면 됩니다.

### 대안: Web Service로 직접 만들기

Blueprint 메뉴를 사용하지 않을 경우:

1. **New +** → **Web Service**
2. GitHub 저장소 선택
3. Runtime: `Node`
4. Region: `Singapore`
5. Build Command: `corepack enable && pnpm install --frozen-lockfile && pnpm run build`
6. Start Command: `pnpm start`
7. Health Check Path: `/api/health`
8. Environment에 `DATABASE_URL`, `PUBG_API_KEY`, `MASTER_LOGIN_ID`,
   `MASTER_PASSWORD` 추가
9. **Create Web Service**

## 4. 배포 확인과 마스터 로그인

배포가 끝나면 다음 주소를 먼저 엽니다.

```text
https://YOUR_RENDER_ADDRESS/api/health
```

정상 응답:

```json
{
  "ok": true,
  "databaseReady": true,
  "storage": "neon"
}
```

`databaseReady`가 `true`인지 꼭 확인합니다. 그다음 홈페이지 주소로 접속합니다.

1. 홈페이지에 접속하면 바로 아이디·비밀번호 로그인 화면이 표시됩니다.
2. Render에 설정한 `MASTER_LOGIN_ID`, `MASTER_PASSWORD`로 로그인합니다.
3. **계정 관리**에서 팀 계정을 생성합니다.
4. 각 계정에 아이디, 초기 비밀번호, 역할을 지정하고 PUBG 선수와 연결합니다.
5. **선수 등록**에서 PUBG 닉네임과 플랫폼을 등록합니다.
6. **최근 32매치 전체 최신화**로 최근 14일 이내 매치를 동기화합니다.

마스터 계정은 공개 `/setup` 화면에서 만들지 않습니다. 서버 시작 시 Render
환경변수를 기준으로 Neon에 자동 생성·동기화됩니다. 마스터 비밀번호를 바꾸려면
Render의 `MASTER_PASSWORD`를 수정한 뒤 재배포합니다.

이전 버전에서 이메일로 생성한 기존 계정은 배포 시 기존 이메일이 로그인
아이디로 자동 이전됩니다. 해당 계정은 종전 이메일 문자열을 아이디 칸에
입력해 로그인할 수 있습니다.

역할별 권한:

| 역할 | 권한 |
|---|---|
| 마스터 | 모든 기능, 계정 생성·삭제·역할 변경 |
| 매니저 | 계정 관리를 제외한 팀 운영 기능 |
| 코치 | 팀 운영 기능과 코치 전용 훈련 평가 탭 |
| 선수 | 계정 관리를 제외한 팀 운영 기능 |
| 뷰어 | 데이터 보기만 가능, 모든 쓰기 작업 차단 |

## 5. 업데이트 방법

코드를 수정한 뒤 GitHub의 `main` 브랜치에 push하면 Render가 자동으로 새 버전을 빌드하고 배포합니다.

```bash
git add .
git commit -m "Update workstation"
git push
```

환경변수를 변경하려면 Render 서비스의 **Environment**에서 수정하고 저장한 다음 재배포합니다. 키를 바꿀 때 소스 코드를 수정할 필요는 없습니다.

## 6. 기존 홈페이지 데이터에 관하여

이전 Sites 홈페이지가 사용하던 데이터베이스와 새 Neon 데이터베이스는 서로 다른 저장소입니다. 따라서 기존 일정, 계정, 훈련 기록이 자동 복사되지는 않습니다.

- PUBG 선수는 새 홈페이지에서 다시 등록한 뒤 API 동기화로 매치 기록을 다시 가져올 수 있습니다.
- 일정, 자체 훈련 메모, 기존 계정은 새 Neon에 다시 입력해야 합니다.
- 기존 데이터를 그대로 옮겨야 한다면 별도 내보내기·가져오기 마이그레이션 작업이 필요합니다.

## 7. 문제 해결

### `/api/health`가 503이고 `DATABASE_URL is missing`

Render → 서비스 → **Environment**에 `DATABASE_URL`이 있는지 확인합니다. 값 앞뒤에 따옴표나 공백을 넣지 않습니다. 저장 후 다시 배포합니다.

### 로그인 화면에서 마스터 설정 오류가 표시됨

Render → 서비스 → **Environment**에서 `MASTER_LOGIN_ID`와
`MASTER_PASSWORD`가 모두 설정되어 있는지 확인합니다. 아이디는 영문·숫자와
`.`·`_`·`-`만 사용하고, 비밀번호는 10자 이상이어야 합니다. 저장 후 다시
배포하면 마스터 계정이 자동 생성됩니다.

### `databaseReady`가 `false`

- Neon 프로젝트가 활성 상태인지 확인합니다.
- pooled 연결 문자열의 호스트에 `-pooler`가 있는지 확인합니다.
- 연결 문자열에 `sslmode=verify-full`이 있는지 확인합니다. Neon이
  `sslmode=require` 주소를 제공해도 앱이 실행 시 `verify-full`로 강화합니다.
- Render 로그에서 PostgreSQL 오류 메시지를 확인합니다.

### PUBG 선수 등록이나 동기화 실패

- `PUBG_API_KEY`에 `Bearer `를 붙이지 않았는지 확인합니다.
- PUBG Developer Portal에서 키가 활성화되어 있는지 확인합니다.
- 플랫폼과 대소문자를 포함한 정확한 선수 닉네임을 확인합니다.

### 첫 접속이 느림

Render 무료 서비스는 일정 시간 요청이 없으면 잠들 수 있어 첫 요청이 느릴 수 있습니다. 팀이 상시 사용하는 운영 단계에서는 유료 Instance로 변경하면 대기 시간을 줄일 수 있습니다.

### Build 실패

Render의 **Logs**에서 최초 오류를 확인합니다. Build Command와 Node 버전이 `render.yaml` 값과 같은지 확인합니다. GitHub 최상단에 `package.json`, `pnpm-lock.yaml`, `render.yaml`이 있어야 합니다.

## 8. 운영 점검표

- [ ] GitHub 저장소에 비밀키가 없음
- [ ] Render 환경변수 `DATABASE_URL` 입력 완료
- [ ] Render 환경변수 `PUBG_API_KEY` 입력 완료
- [ ] Render 환경변수 `MASTER_LOGIN_ID`, `MASTER_PASSWORD` 입력 완료
- [ ] `/api/health`에서 `databaseReady: true`
- [ ] 마스터 아이디·비밀번호 로그인 성공
- [ ] 선수 계정 생성 및 권한 설정 성공
- [ ] PUBG 선수 등록 및 최근 매치 동기화 성공
- [ ] 다른 컴퓨터/인터넷에서 같은 계정·일정·매치 데이터 확인

이 점검표까지 통과하면 데이터는 브라우저 한 대에만 남는 형태가 아니라, Neon에 저장되어 여러 접속자가 공유하는 실시간 운영 홈페이지가 됩니다.
