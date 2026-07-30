import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

test("build output contains the login-gated PUBG team workstation", async () => {
  const [page, landing, root, layout, login] = await Promise.all([
    readFile(new URL("../app/portal-client.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/404Esports/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/auth-form.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(layout, /404 WORKSTATION · PUBG Team OS/);
  assert.match(layout, /lang="ko"/);
  assert.match(layout, /\/og\.png/);
  assert.match(page, /팀의 다음 한 수를 준비하세요/);
  assert.match(page, /캘린더/);
  assert.match(page, /선수별 개인 훈련 데이터/);
  assert.match(page, /훈련 시작 매치/);
  assert.match(page, /PUBG API 자동 계산/);
  assert.match(page, /API 계산값으로 저장/);
  assert.match(page, /함께 플레이한 팀원 스탯/);
  assert.match(page, /선수 스탯에 포함할 경기 유형과 플레이 모드/);
  assert.match(page, /전체 플레이 모드/);
  assert.match(page, /최근 32매치 전체 최신화/);
  assert.match(page, /팀원 전체 동선과 교전 타임라인/);
  assert.match(page, /매치 타임라인/);
  assert.match(page, /선수를 누르면 위 분석 데이터/);
  assert.match(page, /제공 데이터 원문 보기/);
  assert.match(page, /player-silhouette/);
  assert.match(page, /\/api\/auth\/logout/);
  assert.match(landing, /redirect\("\/"\)/);
  assert.match(root, /currentSessionUser/);
  assert.match(root, /<PortalClient \/>/);
  assert.match(root, /redirect\("\/login"\)/);
  assert.match(login, /MEMBER LOGIN/);
  assert.match(login, /name="loginId"/);
  assert.match(login, /아이디/);
  assert.match(login, /scrypt/);
  assert.match(login, /window\.location\.replace\("\/"\)/);
  assert.match(login, /Render 서버가 시작 중입니다/);
  assert.match(page, /portalRequest/);
  assert.match(page, /body\.trim\(\)\.toLowerCase\(\) === "not found"/);
  assert.doesNotMatch(login, /INITIAL SETUP|name="email"/);
  assert.doesNotMatch(page, /codex-preview|react-loading-skeleton/i);
  await access(new URL("../.next/BUILD_ID", import.meta.url));
});

test("ships Render, Neon and app-owned member authentication", async () => {
  const [page, route, auth, password, database, pubg, telemetry, schema, render, env, pkg] = await Promise.all([
    readFile(new URL("../app/portal-client.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/portal/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/auth.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/password.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/database.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/pubg.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/telemetry.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../render.yaml", import.meta.url), "utf8"),
    readFile(new URL("../.env.example", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
  ]);

  assert.match(page, /PUBG 선수 등록/);
  assert.match(page, /개인 훈련 데이터 기록/);
  assert.match(page, /초기 비밀번호/);
  assert.match(page, /훈련 평가/);
  assert.match(page, /add_training_evaluation/);
  assert.match(page, /normalizePortalDates/);
  assert.match(page, /submitEventForm/);
  assert.match(page, /setSelectedDay\(eventDate\)/);
  assert.match(route, /register_player/);
  assert.match(route, /event_date::text AS eventDate/);
  assert.match(route, /to_char\(start_time, 'HH24:MI'\) AS startTime/);
  assert.match(route, /sync_player/);
  assert.match(route, /selectRecentMatchIds/);
  assert.match(route, /RECENT_MATCH_LIMIT/);
  assert.doesNotMatch(route, /matchIds\.slice\(0,\s*12\)/);
  assert.match(route, /hydrate_telemetry/);
  assert.match(route, /add_training_from_matches/);
  assert.doesNotMatch(route, /action === "add_training"/);
  assert.match(route, /calculateTrainingRange/);
  assert.match(auth, /four04_session/);
  assert.match(auth, /auth_login_attempts/);
  assert.match(auth, /MASTER_LOGIN_ID/);
  assert.match(auth, /MASTER_PASSWORD/);
  assert.match(auth, /ensureMasterAccount/);
  assert.match(auth, /is_master = 1/);
  assert.match(password, /scrypt/);
  assert.match(password, /timingSafeEqual/);
  assert.match(database, /new Pool/);
  assert.match(database, /process\.env\.DATABASE_URL/);
  assert.match(database, /sslmode/);
  assert.match(database, /verify-full/);
  assert.match(pubg, /analyzeTeamTelemetry/);
  assert.match(telemetry, /LogPlayerPosition/);
  assert.match(telemetry, /LogGameStatePeriodic/);
  assert.match(telemetry, /LogPlayerKillV2/);
  assert.match(telemetry, /playerColors/);
  assert.match(pubg, /PUBG_API_KEY/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS users/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS pubg_matches/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS auth_sessions/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS training_evaluations/);
  assert.match(schema, /users_login_id_lower_unique/);
  assert.match(render, /healthCheckPath: \/api\/health/);
  assert.match(render, /region: singapore/);
  assert.match(render, /DATABASE_URL/);
  assert.match(render, /MASTER_LOGIN_ID/);
  assert.match(render, /MASTER_PASSWORD/);
  assert.match(render, /sync: false/);
  assert.match(env, /-pooler/);
  assert.match(pkg, /"pg": "8\.16\.3"/);
  await access(new URL("../public/og.png", import.meta.url));
  await access(new URL("../public/maps/erangel.png", import.meta.url));
  await access(new URL("../public/maps/rondo.jpg", import.meta.url));
  await assert.rejects(
    access(new URL("../app/_sites-preview/SkeletonPreview.tsx", import.meta.url)),
  );
});

test("enforces master, operator, viewer and coach permissions on the server", async () => {
  const [route, portal, setup] = await Promise.all([
    readFile(new URL("../app/api/portal/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/portal.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/auth/setup/route.ts", import.meta.url), "utf8"),
  ]);

  assert.match(portal, /"master" \| "manager" \| "coach" \| "player" \| "viewer"/);
  assert.match(route, /manageAccounts: user\.role === "master"/);
  assert.match(route, /managePlayers: user\.role !== "viewer"/);
  assert.match(route, /manageSchedule: user\.role !== "viewer"/);
  assert.match(route, /writeTraining: user\.role !== "viewer"/);
  assert.match(
    route,
    /evaluateTraining: user\.role === "master" \|\| user\.role === "coach"/,
  );
  assert.match(route, /requireRole\(user, "master"\);\s+const loginId/);
  assert.match(route, /requireRole\(user, "master", "coach"\)/);
  assert.match(route, /const operatorRoles: Role\[\] = \["master", "manager", "coach", "player"\]/);
  assert.doesNotMatch(route, /requireRole\(user, "viewer"/);
  assert.match(setup, /status: 410/);
});

test("hashes and verifies member passwords without storing plaintext", async () => {
  const source = await readFile(
    new URL("../lib/password.ts", import.meta.url),
    "utf8",
  );
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`;
  const { hashPassword, validatePassword, verifyPassword } = await import(moduleUrl);

  const hashed = await hashPassword("TeamPassword!404");
  assert.match(hashed, /^scrypt\$/);
  assert.doesNotMatch(hashed, /TeamPassword!404/);
  assert.equal(await verifyPassword("TeamPassword!404", hashed), true);
  assert.equal(await verifyPassword("WrongPassword!404", hashed), false);
  assert.throws(() => validatePassword("short"));
});

test("calculates an API-backed training range from authoritative match data", async () => {
  const [source, matchModesSource] = await Promise.all([
    readFile(new URL("../lib/training.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/match-modes.ts", import.meta.url), "utf8"),
  ]);
  const matchModesOutput = ts.transpileModule(matchModesSource, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const matchModesUrl = `data:text/javascript;base64,${Buffer.from(matchModesOutput).toString("base64")}`;
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText.replace(
    'from "./match-modes";',
    `from "${matchModesUrl}";`,
  );
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`;
  const { calculateTrainingRange } = await import(moduleUrl);
  const matches = [
    {
      matchId: "match-start",
      playedAt: "2026-07-27T14:00:00.000Z",
      duration: 1200,
      mapName: "Erangel",
      gameMode: "squad-fpp",
      matchType: "competitive",
      teamRank: 3,
      playerStats: { kills: 2, damageDealt: 400.4 },
    },
    {
      matchId: "match-end",
      playedAt: "2026-07-27T14:40:00.000Z",
      duration: 1800,
      mapName: "Miramar",
      gameMode: "squad-fpp",
      matchType: "competitive",
      teamRank: 5,
      playerStats: { kills: 3, damageDealt: 650.8 },
    },
  ];

  const result = calculateTrainingRange(matches, "match-end", "match-start");
  assert.equal(result.logDate, "2026-07-27");
  assert.equal(result.duration, 70);
  assert.equal(result.activeMinutes, 50);
  assert.equal(result.matches, 2);
  assert.equal(result.kills, 5);
  assert.equal(result.damage, 1051);
  assert.equal(result.startMatchId, "match-start");
  assert.equal(result.endMatchId, "match-end");
  assert.deepEqual(result.mapCounts, { Erangel: 1, Miramar: 1 });
  assert.equal(result.averageRank, 4);
  assert.deepEqual(result.matchTypes, ["competitive"]);
  assert.deepEqual(result.matchCategories, ["ranked"]);
});

test("builds color-coded team routes and engagement timeline data", async () => {
  const source = await readFile(
    new URL("../lib/telemetry.ts", import.meta.url),
    "utf8",
  );
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`;
  const { buildTeamTelemetryAnalysis } = await import(moduleUrl);
  const players = [
    { accountId: "account.a", name: "ALPHA", isTracked: true },
    { accountId: "account.b", name: "BRAVO", isTracked: false },
  ];
  const location = (x, y) => ({ x, y });
  const events = [
    {
      _T: "LogPlayerPosition",
      elapsedTime: 10,
      character: { accountId: "account.a", location: location(81600, 81600) },
    },
    {
      _T: "LogPlayerPosition",
      elapsedTime: 20,
      character: { accountId: "account.b", location: location(163200, 163200) },
    },
    {
      _T: "LogPlayerMakeGroggy",
      elapsedTime: 30,
      attacker: { accountId: "account.a", location: location(244800, 244800) },
      victim: { accountId: "account.b", location: location(245000, 245000) },
    },
    {
      _T: "LogGameStatePeriodic",
      elapsedTime: 35,
      gameState: {
        safetyZonePosition: location(408000, 408000),
        safetyZoneRadius: 204000,
        numAlivePlayers: 50,
      },
    },
  ];

  const result = buildTeamTelemetryAnalysis(events, players, "Erangel_Main");
  assert.equal(result.version, 2);
  assert.equal(result.players.length, 2);
  assert.notEqual(result.players[0].color, result.players[1].color);
  assert.equal(result.players[0].route[0].elapsedTime, 10);
  assert.equal(result.players[0].fights[0].type, "attack");
  assert.equal(result.players[1].fights[0].type, "damage");
  assert.equal(result.circles[0].alive, 50);
  assert.equal(result.maxElapsedTime, 35);
});

test("classifies every PUBG match family separately from team perspective", async () => {
  const source = await readFile(
    new URL("../lib/match-modes.ts", import.meta.url),
    "utf8",
  );
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`;
  const {
    gameModeLabel,
    matchCategory,
    matchCategoryOptions,
    playModeKey,
    playModeOptions,
  } = await import(moduleUrl);

  assert.equal(matchCategory({ gameMode: "squad-fpp", matchType: "official" }), "normal");
  assert.equal(matchCategory({ gameMode: "squad-fpp", matchType: "competitive" }), "ranked");
  assert.equal(matchCategory({
    gameMode: "normal-squad-fpp",
    matchType: "custom",
    rawAttributes: { isCustomMatch: true },
  }), "custom");
  assert.equal(matchCategory({
    gameMode: "esports-squad-fpp",
    matchType: "custom",
  }), "esports");
  assert.equal(matchCategory({ gameMode: "war-squad", matchType: "custom" }), "arcade");
  assert.equal(matchCategory({ gameMode: "squad", matchType: "seasonal" }), "seasonal");
  assert.equal(matchCategory({ gameMode: "squad", matchType: "airoyale" }), "airoyale");
  assert.equal(playModeKey("esports-squad-fpp"), "squad-fpp");
  assert.equal(gameModeLabel("esports-squad-fpp"), "이스포츠 · 스쿼드 FPP");
  assert.deepEqual(
    matchCategoryOptions.map((option) => option.key),
    ["normal", "ranked", "custom", "esports", "arcade", "seasonal", "airoyale", "other"],
  );
  assert.equal(playModeOptions.length, 6);
});

test("keeps every available match up to the 32-match and 14-day API window", async () => {
  const source = await readFile(
    new URL("../lib/match-sync.ts", import.meta.url),
    "utf8",
  );
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`;
  const {
    MATCH_RETENTION_DAYS,
    RECENT_MATCH_LIMIT,
    selectRecentMatchIds,
    selectRecentMatches,
  } = await import(moduleUrl);
  const now = Date.parse("2026-07-28T12:00:00.000Z");
  const ids = Array.from({ length: 40 }, (_, index) => `match-${index}`);
  ids.splice(2, 0, "match-1");
  assert.equal(RECENT_MATCH_LIMIT, 32);
  assert.equal(MATCH_RETENTION_DAYS, 14);
  assert.equal(selectRecentMatchIds(ids).length, 32);
  assert.equal(new Set(selectRecentMatchIds(ids)).size, 32);

  const matches = [
    { id: "newer", playedAt: "2026-07-28T11:00:00.000Z" },
    { id: "older", playedAt: "2026-07-13T11:59:59.000Z" },
    { id: "middle", playedAt: "2026-07-20T10:00:00.000Z" },
  ];
  assert.deepEqual(
    selectRecentMatches(matches, now).map((match) => match.id),
    ["newer", "middle"],
  );
});
