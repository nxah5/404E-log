"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  calculateTrainingRange,
  type TrainingRangeCalculation,
} from "../lib/training";
import {
  gameModeLabel as modeLabel,
  matchCategory,
  matchCategoryLabel,
  matchCategoryOptions,
  playModeKey,
  playModeOptions,
  type MatchCategory,
  type PlayMode,
} from "../lib/match-modes";

type Role = "master" | "manager" | "coach" | "player" | "viewer";
type Modal = "player" | "training" | "event" | "account" | null;

type Session = {
  id: number;
  loginId: string;
  email: string;
  displayName: string;
  role: Role;
  playerId: number | null;
};

type Permissions = {
  manageAccounts: boolean;
  managePlayers: boolean;
  syncPlayers: boolean;
  manageSchedule: boolean;
  writeTraining: boolean;
  evaluateTraining: boolean;
};

type PlayerSummary = {
  matches?: number;
  wins?: number;
  top10?: number;
  kills?: number;
  kd?: number;
  adr?: number;
  avgRank?: number;
  survival?: number;
};

type Player = {
  id: number;
  userId: number | null;
  displayName: string;
  pubgName: string;
  accountId: string;
  platform: string;
  apiStatus: string;
  rankedStats: Record<string, unknown>;
  summary: PlayerSummary;
  lastSyncedAt: string | null;
  createdAt: string;
};

type Participant = {
  accountId: string;
  name: string;
  teamId: number;
  isTracked: boolean;
  stats: Record<string, unknown>;
};

type RoutePoint = { x: number; y: number; elapsedTime: number };
type FightPoint = RoutePoint & {
  type: "attack" | "damage" | "death";
  eventType?: string;
};
type AnalysisPlayer = {
  accountId: string;
  name: string;
  color: string;
  isTracked: boolean;
  route: RoutePoint[];
  fights: FightPoint[];
  positionSamples: number;
};

type Analysis = {
  version?: number;
  players?: AnalysisPlayer[];
  route?: RoutePoint[];
  fights?: FightPoint[];
  circles?: Array<{ x: number; y: number; r: number; alive: number; elapsedTime: number }>;
  positionSamples?: number;
  maxElapsedTime?: number;
  generatedAt?: string;
};

type Match = {
  matchId: string;
  playerId: number;
  mapName: string;
  mapLabel: string;
  gameMode: string;
  matchType: string;
  playedAt: string;
  duration: number;
  teamRank: number;
  playerStats: Record<string, unknown>;
  analysis: Analysis;
  rawAttributes: Record<string, unknown>;
  teammates: Participant[];
};

type TeamEvent = {
  id: number;
  title: string;
  eventDate: string;
  startTime: string;
  eventType: "scrim" | "tournament" | "team" | "personal";
  owner: string;
  map: string;
  notes: string;
};

type TrainingLog = {
  id: number;
  player: string;
  logDate: string;
  category: string;
  duration: number;
  matches: number;
  kills: number;
  damage: number;
  rating: number;
  focus: string;
  note: string;
  userId: number | null;
  playerId: number | null;
  source: string;
  startMatchId: string | null;
  endMatchId: string | null;
  calculation: Partial<TrainingRangeCalculation>;
};

type ManagedUser = {
  id: number;
  loginId: string;
  displayName: string;
  role: Role;
  isMaster: number;
  active: number;
  playerId: number | null;
  pubgName: string | null;
};

type TrainingEvaluation = {
  id: number;
  trainingLogId: number;
  playerId: number | null;
  coachUserId: number | null;
  coachName: string | null;
  overallScore: number;
  combatScore: number;
  positioningScore: number;
  teamplayScore: number;
  communicationScore: number;
  strengths: string;
  improvements: string;
  nextFocus: string;
  note: string;
  createdAt: string;
};

type PortalData = {
  session: Session;
  permissions: Permissions;
  apiConfigured: boolean;
  users: ManagedUser[];
  players: Player[];
  matches: Match[];
  events: TeamEvent[];
  trainingLogs: TrainingLog[];
  trainingEvaluations: TrainingEvaluation[];
};

const emptyPortal: PortalData = {
  session: {
    id: 0,
    loginId: "",
    email: "",
    displayName: "",
    role: "viewer",
    playerId: null,
  },
  permissions: {
    manageAccounts: false,
    managePlayers: false,
    syncPlayers: false,
    manageSchedule: false,
    writeTraining: false,
    evaluateTraining: false,
  },
  apiConfigured: false,
  users: [],
  players: [],
  matches: [],
  events: [],
  trainingLogs: [],
  trainingEvaluations: [],
};

const weekDays = ["일", "월", "화", "수", "목", "금", "토"];
const monthNames = [
  "1월", "2월", "3월", "4월", "5월", "6월",
  "7월", "8월", "9월", "10월", "11월", "12월",
];
const eventLabels = {
  scrim: "스크림",
  tournament: "대회",
  team: "팀 훈련",
  personal: "개인",
};
const roleLabels: Record<Role, string> = {
  master: "마스터",
  manager: "매니저",
  coach: "코치",
  player: "선수",
  viewer: "뷰어",
};
const mapFiles: Record<string, string> = {
  Baltic_Main: "erangel",
  Erangel_Main: "erangel",
  Desert_Main: "miramar",
  Tiger_Main: "taego",
  Neon_Main: "rondo",
  DihorOtok_Main: "vikendi",
  Kiki_Main: "deston",
  Savage_Main: "sanhok",
  Chimera_Main: "paramo",
  Summerland_Main: "karakin",
  Heaven_Main: "haven",
};

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shortDate(value: string) {
  const date = new Date(value.includes("T") ? value : `${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getMonth() + 1}.${String(date.getDate()).padStart(2, "0")}`;
}

function dateTime(value: string | null) {
  if (!value) return "아직 동기화 전";
  const date = new Date(value.endsWith("Z") ? value : `${value}Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ko-KR", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Seoul",
  }).format(date);
}

function durationLabel(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

function clockLabel(seconds: number) {
  const safe = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function minutesLabel(value: number) {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return hours ? `${hours}h ${minutes ? `${minutes}m` : ""}` : `${minutes}m`;
}

function stat(stats: Record<string, unknown>, key: string) {
  return Number(stats[key] ?? 0);
}

function comma(value: number) {
  return new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 }).format(value);
}

async function portalRequest<T>(init?: RequestInit) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch("/api/portal", {
      cache: "no-store",
      ...init,
    });
    const body = await response.text();
    let payload: T & { error?: string };
    try {
      payload = (body ? JSON.parse(body) : {}) as T & { error?: string };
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
          ? "Render 서버가 시작 중입니다. 잠시 후 다시 시도해 주세요."
          : "서버 응답을 확인하지 못했습니다.",
      );
    }
    if (response.status === 401) {
      window.location.replace("/login");
      throw new Error(payload.error ?? "로그인이 필요합니다.");
    }
    return { response, payload };
  }
  throw new Error("Render 서버가 시작 중입니다. 잠시 후 다시 시도해 주세요.");
}

function normalizePortalDates(payload: PortalData): PortalData {
  return {
    ...payload,
    events: payload.events.map((event) => ({
      ...event,
      eventDate: String(event.eventDate).slice(0, 10),
      startTime: String(event.startTime).slice(0, 5),
    })),
    trainingLogs: payload.trainingLogs.map((log) => ({
      ...log,
      logDate: String(log.logDate).slice(0, 10),
    })),
  };
}

function mapImage(mapName: string) {
  const file = mapFiles[mapName] ?? "erangel";
  return `/maps/${file}.${file === "rondo" ? "jpg" : "png"}`;
}

function matchKey(match: Match) {
  return `${match.matchId}:${match.playerId}`;
}

function engagementLabel(fight: FightPoint) {
  if (fight.eventType === "LogPlayerMakeGroggy") {
    return fight.type === "attack" ? "상대 기절" : "기절당함";
  }
  if (fight.eventType === "LogPlayerKillV2" || fight.eventType === "LogPlayerKill") {
    return fight.type === "attack" ? "킬 관여" : "사망";
  }
  return fight.type === "attack" ? "대미지 가함" : "대미지 받음";
}

function summarizeModeMatches(matches: Match[]): PlayerSummary {
  if (!matches.length) {
    return { matches: 0, wins: 0, top10: 0, kills: 0, kd: 0, adr: 0, avgRank: 0, survival: 0 };
  }
  let kills = 0;
  let damage = 0;
  let deaths = 0;
  let ranks = 0;
  let wins = 0;
  let top10 = 0;
  let survival = 0;
  for (const match of matches) {
    kills += stat(match.playerStats, "kills");
    damage += stat(match.playerStats, "damageDealt");
    deaths += String(match.playerStats.deathType ?? "") === "alive" ? 0 : 1;
    ranks += match.teamRank || 0;
    wins += match.teamRank === 1 ? 1 : 0;
    top10 += match.teamRank > 0 && match.teamRank <= 10 ? 1 : 0;
    survival += stat(match.playerStats, "timeSurvived");
  }
  return {
    matches: matches.length,
    wins,
    top10,
    kills,
    kd: Number((kills / Math.max(1, deaths)).toFixed(2)),
    adr: Math.round(damage / matches.length),
    avgRank: Number((ranks / matches.length).toFixed(1)),
    survival: Math.round(survival / matches.length),
  };
}

export default function PortalClient() {
  const today = useMemo(() => new Date(), []);
  const [data, setData] = useState<PortalData>(emptyPortal);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [activeView, setActiveView] = useState("overview");
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(null);
  const [selectedMatchKey, setSelectedMatchKey] = useState("");
  const [selectedAnalysisAccountId, setSelectedAnalysisAccountId] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<MatchCategory[]>(
    () => matchCategoryOptions.map((option) => option.key)
  );
  const [selectedPlayModes, setSelectedPlayModes] = useState<PlayMode[]>(
    () => playModeOptions.map((option) => option.key)
  );
  const [cursor, setCursor] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [selectedDay, setSelectedDay] = useState(dateKey(today));

  const loadPortal = useCallback(async () => {
    const { response, payload } = await portalRequest<PortalData>();
    if (!response.ok) throw new Error(payload.error ?? "팀 데이터를 불러오지 못했습니다.");
    const normalized = normalizePortalDates(payload);
    setData(normalized);
    setSelectedPlayerId((current) =>
      current && normalized.players.some((player) => player.id === current)
        ? current
        : normalized.players[0]?.id ?? null
    );
    setSelectedMatchKey((current) =>
      current && normalized.matches.some((match) => matchKey(match) === current)
        ? current
        : normalized.matches[0]
          ? matchKey(normalized.matches[0])
          : ""
    );
    setSelectedAnalysisAccountId((current) =>
      current &&
      normalized.matches.some((match) =>
        match.teammates.some((mate) => mate.accountId === current)
      )
        ? current
        : normalized.matches[0]?.teammates.find((mate) => mate.isTracked)
            ?.accountId ??
          normalized.matches[0]?.teammates[0]?.accountId ??
          ""
    );
  }, []);

  useEffect(() => {
    let mounted = true;
    portalRequest<PortalData>()
      .then(({ response, payload }) => {
        if (!response.ok) {
          throw new Error(payload.error ?? "팀 데이터를 불러오지 못했습니다.");
        }
        if (!mounted) return;
        const normalized = normalizePortalDates(payload);
        setData(normalized);
        setSelectedPlayerId(normalized.players[0]?.id ?? null);
        setSelectedMatchKey(
          normalized.matches[0] ? matchKey(normalized.matches[0]) : "",
        );
        setSelectedAnalysisAccountId(
          normalized.matches[0]?.teammates.find((mate) => mate.isTracked)
            ?.accountId ??
            normalized.matches[0]?.teammates[0]?.accountId ??
            "",
        );
      })
      .catch((reason: Error) => {
        if (mounted) setError(reason.message);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [loadPortal]);

  const runAction = async (
    action: string,
    actionData: Record<string, unknown>,
    success: string
  ) => {
    setBusy(action);
    setError("");
    setNotice("");
    try {
      const { response, payload } = await portalRequest<{
        error?: string;
        synced?: number;
        available?: number;
        failed?: number;
        retentionDays?: number;
        limit?: number;
      }>({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, data: actionData }),
      });
      if (!response.ok) throw new Error(payload.error ?? "작업을 완료하지 못했습니다.");
      await loadPortal();
      setNotice(
        action === "sync_player"
          ? `최근 ${payload.retentionDays ?? 14}일 매치 ${
              payload.synced ?? 0
            }/${payload.available ?? payload.limit ?? 32}개를 최신화했습니다.${
              payload.failed
                ? ` ${payload.failed}개는 PUBG 응답 실패로 기존 저장값을 유지합니다.`
                : ""
            }`
          : success
      );
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "작업을 완료하지 못했습니다.");
      return false;
    } finally {
      setBusy("");
    }
  };

  const navigateTo = (target: string) => {
    setActiveView(target);
    document.getElementById(target)?.scrollIntoView({ behavior: "smooth" });
  };

  const selectedCategorySet = useMemo(
    () => new Set(selectedCategories),
    [selectedCategories]
  );
  const selectedPlayModeSet = useMemo(
    () => new Set(selectedPlayModes),
    [selectedPlayModes]
  );
  const matchIsIncluded = useCallback(
    (match: Match) =>
      selectedCategorySet.has(matchCategory(match)) &&
      (playModeKey(match.gameMode) === "other" ||
        selectedPlayModeSet.has(playModeKey(match.gameMode) as PlayMode)),
    [selectedCategorySet, selectedPlayModeSet]
  );
  const selectedMatches = useMemo(
    () =>
      data.matches.filter(
        (match) =>
          match.playerId === selectedPlayerId && matchIsIncluded(match)
      ),
    [data.matches, matchIsIncluded, selectedPlayerId]
  );
  const currentMatch =
    selectedMatches.find((match) => matchKey(match) === selectedMatchKey) ??
    selectedMatches[0] ??
    null;
  const selectedPlayer =
    data.players.find((player) => player.id === selectedPlayerId) ?? null;
  const selectedAnalysisPlayer =
    currentMatch?.teammates.find(
      (mate) => mate.accountId === selectedAnalysisAccountId
    ) ??
    currentMatch?.teammates.find((mate) => mate.isTracked) ??
    currentMatch?.teammates[0] ??
    null;
  const selectedAnalysisStats =
    selectedAnalysisPlayer?.stats ?? currentMatch?.playerStats ?? {};
  const upcomingEvents = data.events
    .filter((event) => event.eventDate >= dateKey(today))
    .slice(0, 5);
  const weeklyFloor = useMemo(() => {
    const floor = new Date(today);
    floor.setDate(floor.getDate() - 6);
    return dateKey(floor);
  }, [today]);
  const weeklyLogs = data.trainingLogs.filter((log) => log.logDate >= weeklyFloor);
  const weeklyMinutes = weeklyLogs.reduce((sum, log) => sum + log.duration, 0);
  const weeklyMatches = weeklyLogs.reduce((sum, log) => sum + log.matches, 0);
  const weeklyDamage = weeklyLogs.reduce((sum, log) => sum + log.damage, 0);
  const teamAdr = weeklyMatches ? Math.round(weeklyDamage / weeklyMatches) : 0;
  const avgRating = weeklyLogs.length
    ? (
        weeklyLogs.reduce((sum, log) => sum + log.rating, 0) / weeklyLogs.length
      ).toFixed(1)
    : "—";

  const calendarDays = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const first = new Date(year, month, 1).getDay();
    const count = new Date(year, month + 1, 0).getDate();
    const days: Array<{ date: string; day: number; current: boolean }> = [];
    for (let index = first - 1; index >= 0; index -= 1) {
      const date = new Date(year, month, -index);
      days.push({ date: dateKey(date), day: date.getDate(), current: false });
    }
    for (let day = 1; day <= count; day += 1) {
      const date = new Date(year, month, day);
      days.push({ date: dateKey(date), day, current: true });
    }
    while (days.length % 7 || days.length < 35) {
      const date = new Date(year, month + 1, days.length - first - count + 1);
      days.push({ date: dateKey(date), day: date.getDate(), current: false });
    }
    return days;
  }, [cursor]);
  const selectedEvents = data.events.filter((event) => event.eventDate === selectedDay);

  const submitForm = async (
    event: FormEvent<HTMLFormElement>,
    action: string,
    success: string
  ) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form.entries());
    const ok = await runAction(action, values, success);
    if (ok) setModal(null);
  };

  const submitEventForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const eventDate = String(values.eventDate ?? "").slice(0, 10);
    const ok = await runAction("add_event", values, "일정을 저장했습니다.");
    if (!ok) return;
    const target = new Date(`${eventDate}T00:00:00`);
    if (!Number.isNaN(target.getTime())) {
      setCursor(new Date(target.getFullYear(), target.getMonth(), 1));
      setSelectedDay(eventDate);
    }
    setModal(null);
    window.requestAnimationFrame(() => navigateTo("calendar"));
  };

  const submitInlineForm = async (
    event: FormEvent<HTMLFormElement>,
    action: string,
    success: string,
  ) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const values = Object.fromEntries(new FormData(formElement).entries());
    const ok = await runAction(action, values, success);
    if (ok) formElement.reset();
  };

  if (loading) {
    return (
      <main className="gate-screen">
        <div className="gate-mark">4E</div>
        <p>404 WORKSTATION</p>
        <h1>팀 데이터 연결 중</h1>
        <span className="gate-loader" />
      </main>
    );
  }

  if (!data.session.id) {
    return (
      <main className="gate-screen denied">
        <div className="gate-mark">4E</div>
        <p>ACCESS CONTROL</p>
        <h1>팀 계정 확인이 필요합니다.</h1>
        <span>{error}</span>
        <div className="gate-actions">
          <button className="button primary" onClick={() => window.location.reload()}>
            다시 확인
          </button>
          <a className="button ghost" href="/api/auth/logout">
            다른 계정으로 로그인
          </a>
        </div>
      </main>
    );
  }

  return (
    <main className="app-shell portal-shell">
      <aside className="sidebar" aria-label="주요 메뉴">
        <button className="brand" onClick={() => navigateTo("overview")}>
          <span className="brand-mark">4E</span>
          <span className="brand-copy"><strong>404</strong><small>WORKSTATION</small></span>
        </button>

        <nav className="nav-list">
          {[
            ["overview", "⌁", "대시보드"],
            ["players", "◉", "선수"],
            ["matches", "⌖", "매치 분석"],
            ["calendar", "▦", "캘린더"],
            ["training", "◫", "훈련 로그"],
            ...(data.permissions.evaluateTraining
              ? [["evaluation", "✓", "훈련 평가"]]
              : []),
            ...(data.permissions.manageAccounts
              ? [["admin", "⚙", "계정 관리"]]
              : []),
          ].map(([id, icon, label]) => (
            <button
              key={id}
              className={activeView === id ? "nav-item active" : "nav-item"}
              onClick={() => navigateTo(id)}
            >
              <span>{icon}</span>{label}
            </button>
          ))}
        </nav>

        <div className={`api-side-card ${data.apiConfigured ? "connected" : ""}`}>
          <span className="live-dot" />
          <div>
            <strong>PUBG API</strong>
            <small>{data.apiConfigured ? "SERVER CONNECTED" : "KEY REQUIRED"}</small>
          </div>
        </div>

        <div className="profile-chip">
          <span className="avatar">{data.session.displayName.slice(0, 1).toUpperCase()}</span>
          <div>
            <strong>{data.session.displayName}</strong>
            <small>{roleLabels[data.session.role]} · SIGNED IN</small>
          </div>
          <a
            className="profile-signout"
            href="/api/auth/logout"
            aria-label="로그아웃"
            title="로그아웃"
          >
            ↗
          </a>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">TEAM COMMAND · {dateKey(today).replaceAll("-", ".")}</p>
            <h1>팀의 다음 한 수를 준비하세요.</h1>
          </div>
          <div className="topbar-actions">
            <span className={busy ? "sync-state syncing" : "sync-state"}>
              <span /> {busy ? "처리 중" : `${data.players.length} PLAYERS ONLINE`}
            </span>
            {data.permissions.writeTraining && (
              <button className="button ghost" onClick={() => setModal("training")}>훈련 기록</button>
            )}
            {data.permissions.manageSchedule && (
              <button className="button primary" onClick={() => setModal("event")}>
                <b>＋</b> 새 일정
              </button>
            )}
          </div>
        </header>

        {!data.apiConfigured && data.permissions.managePlayers && (
          <div className="connection-banner">
            <div>
              <strong>PUBG API 키 연결 대기</strong>
              <p>선수 등록·매치 동기화를 활성화하려면 서버 환경 변수 <code>PUBG_API_KEY</code>를 등록하세요.</p>
            </div>
            <a href="https://developer.pubg.com/" target="_blank" rel="noreferrer">공식 키 발급 ↗</a>
          </div>
        )}
        {error && (
          <div className="error-banner" role="alert">
            {error}<button onClick={() => setError("")} aria-label="오류 닫기">×</button>
          </div>
        )}
        {notice && (
          <div className="notice-banner" role="status">
            {notice}<button onClick={() => setNotice("")} aria-label="알림 닫기">×</button>
          </div>
        )}

        <section id="overview" className="command-hero">
          <article className="mission-card command-mission">
            <div className="card-kicker"><span className="pulse" /> NEXT TEAM SESSION</div>
            <div className="mission-main">
              <div>
                <p>{upcomingEvents[0] ? eventLabels[upcomingEvents[0].eventType] : "다음 일정"}</p>
                <h2>{upcomingEvents[0]?.title ?? "새 일정을 등록하세요"}</h2>
                <div className="mission-meta">
                  <span>◷ {upcomingEvents[0]?.startTime ?? "--:--"}</span>
                  <span>⌖ {upcomingEvents[0]?.map ?? "ALL MAPS"}</span>
                  <span>◉ {upcomingEvents[0]?.owner ?? "TEAM"}</span>
                </div>
              </div>
              <div className="countdown">
                <small>STARTS</small>
                <strong>{upcomingEvents[0] ? shortDate(upcomingEvents[0].eventDate) : "—"}</strong>
                <span>KST</span>
              </div>
            </div>
            <div className="mission-footer">
              <div>
                <small>SESSION FOCUS</small>
                <p>{upcomingEvents[0]?.notes || "일정에 훈련 목표와 체크포인트를 함께 남겨보세요."}</p>
              </div>
              <button onClick={() => navigateTo("calendar")}>세부 일정 보기 →</button>
            </div>
          </article>

          <article className="api-radar-card">
            <div className="section-title">
              <div><p>LIVE DATA PIPELINE</p><h3>데이터 연결 상태</h3></div>
              <span className={`score-chip ${data.apiConfigured ? "good" : ""}`}>
                {data.apiConfigured ? "READY" : "WAIT"}
              </span>
            </div>
            <div className="radar-visual">
              <span className="radar-ring one" />
              <span className="radar-ring two" />
              <span className="radar-ring three" />
              <i />
              <b>{data.players.length}</b>
            </div>
            <div className="pipeline-stats">
              <span><strong>{data.matches.length}</strong><small>저장 매치</small></span>
              <span><strong>{data.players.filter((player) => player.lastSyncedAt).length}</strong><small>동기화 선수</small></span>
              <span>
                <strong>
                  {data.matches.filter(
                    (match) =>
                      match.analysis.players?.some((player) => player.route.length) ||
                      match.analysis.route?.length
                  ).length}
                </strong>
                <small>동선 분석</small>
              </span>
            </div>
          </article>
        </section>

        <section className="metrics-row" aria-label="팀 주요 지표">
          <article>
            <span className="metric-icon lime">◉</span>
            <div><small>REGISTERED PLAYERS</small><strong>{data.players.length}</strong></div>
            <em>{data.players.filter((player) => player.apiStatus === "connected").length} API LINKED</em>
          </article>
          <article>
            <span className="metric-icon violet">⌁</span>
            <div><small>RECENT MATCHES</small><strong>{data.matches.length}</strong></div>
            <em>MAX 32 / 14 DAYS</em>
          </article>
          <article>
            <span className="metric-icon amber">◷</span>
            <div><small>WEEKLY TRAINING</small><strong>{minutesLabel(weeklyMinutes)}</strong></div>
            <em>{weeklyLogs.length} SESSIONS</em>
          </article>
          <article>
            <span className="metric-icon blue">↗</span>
            <div><small>TEAM TRAINING ADR</small><strong>{teamAdr || "—"}</strong></div>
            <em>CONDITION {avgRating}/5</em>
          </article>
        </section>

        <section id="players" className="players-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">ACTIVE ROSTER</p>
              <h2>등록 선수 인게임 지표</h2>
              <span>등록한 선수 수만큼 최근 경기 기반 K/D, ADR, 생존과 순위를 한눈에 비교합니다.</span>
            </div>
            {data.permissions.managePlayers && (
              <button className="button primary compact" onClick={() => setModal("player")}>
                ＋ PUBG 선수 등록
              </button>
            )}
          </div>

          {data.players.length ? (
            <>
              <div className="mode-filter-panel">
                <div>
                  <p>PLAYER STAT MODE FILTER</p>
                  <strong>선수 스탯에 포함할 경기 유형과 플레이 모드</strong>
                  <small>경기 유형과 팀 구성·시점을 각각 여러 개 선택합니다.</small>
                </div>
                <div className="mode-filter-groups">
                  <div className="mode-filter-group">
                    <span>경기 유형</span>
                    <div className="mode-filter-actions">
                      <button
                        className={
                          selectedCategories.length === matchCategoryOptions.length
                            ? "active"
                            : ""
                        }
                        onClick={() =>
                          setSelectedCategories(
                            matchCategoryOptions.map((option) => option.key)
                          )
                        }
                      >
                        전체 경기
                      </button>
                      {matchCategoryOptions.map((option) => {
                        const count = data.matches.filter(
                          (match) => matchCategory(match) === option.key
                        ).length;
                        const active = selectedCategorySet.has(option.key);
                        return (
                          <button
                            key={option.key}
                            className={active ? "active" : ""}
                            aria-pressed={active}
                            onClick={() =>
                              setSelectedCategories((current) => {
                                if (current.includes(option.key)) {
                                  return current.length === 1
                                    ? current
                                    : current.filter((item) => item !== option.key);
                                }
                                return [...current, option.key];
                              })
                            }
                          >
                            <span>{active ? "✓" : "+"}</span>
                            {option.label}
                            <small>{count}</small>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="mode-filter-group">
                    <span>팀 구성 · 시점</span>
                    <div className="mode-filter-actions">
                      <button
                        className={
                          selectedPlayModes.length === playModeOptions.length
                            ? "active"
                            : ""
                        }
                        onClick={() =>
                          setSelectedPlayModes(
                            playModeOptions.map((option) => option.key)
                          )
                        }
                      >
                        전체 플레이 모드
                      </button>
                      {playModeOptions.map((option) => {
                        const count = data.matches.filter(
                          (match) => playModeKey(match.gameMode) === option.key
                        ).length;
                        const active = selectedPlayModeSet.has(option.key);
                        return (
                          <button
                            key={option.key}
                            className={active ? "active" : ""}
                            aria-pressed={active}
                            onClick={() =>
                              setSelectedPlayModes((current) => {
                                if (current.includes(option.key)) {
                                  return current.length === 1
                                    ? current
                                    : current.filter((item) => item !== option.key);
                                }
                                return [...current, option.key];
                              })
                            }
                          >
                            <span>{active ? "✓" : "+"}</span>
                            {option.label}
                            <small>{count}</small>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
              <div className="player-card-grid">
              {data.players.map((player, index) => {
                const modeMatches = data.matches.filter(
                  (match) =>
                    match.playerId === player.id && matchIsIncluded(match)
                );
                const summary = summarizeModeMatches(modeMatches);
                const playerModes = [
                  ...new Map(
                    modeMatches.map((match) => [
                      `${matchCategory(match)}:${playModeKey(match.gameMode)}`,
                      `${matchCategoryLabel(match)} · ${modeLabel(match.gameMode)}`,
                    ])
                  ).values(),
                ];
                return (
                <article
                  key={player.id}
                  className={`player-stat-card accent-${(index % 4) + 1} ${
                    selectedPlayerId === player.id ? "selected" : ""
                  }`}
                  onClick={() => {
                    setSelectedPlayerId(player.id);
                    const first = data.matches.find((match) => match.playerId === player.id);
                    setSelectedMatchKey(first ? matchKey(first) : "");
                    setSelectedAnalysisAccountId(
                      first?.teammates.find((mate) => mate.isTracked)?.accountId ??
                        first?.teammates[0]?.accountId ??
                        ""
                    );
                    navigateTo("matches");
                  }}
                >
                  <div className="player-card-head">
                    <span>{player.platform.toUpperCase()}</span>
                    <i className={player.lastSyncedAt ? "online" : ""} />
                  </div>
                  <div className="player-silhouette" aria-hidden="true">
                    <span className="silhouette-head" />
                    <span className="silhouette-body" />
                    <b>{String(index + 1).padStart(2, "0")}</b>
                  </div>
                  <div className="player-identity">
                    <small>{player.displayName}</small>
                    <h3>{player.pubgName}</h3>
                    <span>{dateTime(player.lastSyncedAt)}</span>
                  </div>
                  <div className="player-mode-strip">
                    {playerModes.length ? (
                      playerModes.map((mode) => (
                        <span key={mode}>{mode}</span>
                      ))
                    ) : (
                      <span>선택 모드 매치 없음</span>
                    )}
                  </div>
                  <div className="player-core-stats">
                    <span><small>K/D</small><strong>{summary.matches ? summary.kd : "—"}</strong></span>
                    <span><small>ADR</small><strong>{summary.matches ? summary.adr : "—"}</strong></span>
                    <span><small>AVG RANK</small><strong>{summary.avgRank ? `#${summary.avgRank}` : "—"}</strong></span>
                    <span><small>TOP 10</small><strong>{summary.matches ? summary.top10 : "—"}</strong></span>
                  </div>
                  <div className="player-card-actions" onClick={(event) => event.stopPropagation()}>
                    <button onClick={() => {
                      setSelectedPlayerId(player.id);
                      const first = data.matches.find((match) => match.playerId === player.id);
                      setSelectedMatchKey(first ? matchKey(first) : "");
                      setSelectedAnalysisAccountId(
                        first?.teammates.find((mate) => mate.isTracked)?.accountId ??
                          first?.teammates[0]?.accountId ??
                          ""
                      );
                      navigateTo("matches");
                    }}>매치 보기</button>
                    {data.permissions.syncPlayers && (
                      <button
                        disabled={Boolean(busy) || !data.apiConfigured}
                        onClick={() => runAction("sync_player", { playerId: player.id }, "")}
                      >
                        {busy === "sync_player" ? "최신화 중…" : "↻ 32매치 최신화"}
                      </button>
                    )}
                  </div>
                </article>
                );
              })}
              </div>
            </>
          ) : (
            <div className="onboarding-empty">
              <div className="empty-silhouette">
                <span /><i />
              </div>
              <p className="eyebrow">ROSTER EMPTY</p>
              <h3>첫 선수를 PUBG API로 등록하세요.</h3>
              <p>닉네임을 검증해 account ID를 저장하고, 최근 매치와 팀원 스탯을 연결합니다.</p>
              {data.permissions.managePlayers && (
                <button
                  className="button primary"
                  onClick={() => setModal("player")}
                  disabled={!data.apiConfigured}
                >
                  선수 등록 시작
                </button>
              )}
            </div>
          )}
        </section>

        <section id="matches" className="match-analysis-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">PUBG MATCH INTELLIGENCE</p>
              <h2>매치 분석</h2>
              <span>전투·생존·운영·팀워크 지표를 분리하고 지도 동선과 교전 지점을 함께 봅니다.</span>
            </div>
            {selectedPlayer && data.permissions.syncPlayers && (
              <button
                className="button ghost compact"
                disabled={Boolean(busy) || !data.apiConfigured}
                onClick={() => runAction("sync_player", { playerId: selectedPlayer.id }, "")}
              >
                ↻ {selectedPlayer.pubgName} 최근 32매치 전체 최신화
              </button>
            )}
          </div>

          <div className="player-filter">
            {data.players.map((player) => (
              <button
                key={player.id}
                className={selectedPlayerId === player.id ? "active" : ""}
                onClick={() => {
                  setSelectedPlayerId(player.id);
                  const first = data.matches.find((match) => match.playerId === player.id);
                  setSelectedMatchKey(first ? matchKey(first) : "");
                  setSelectedAnalysisAccountId(
                    first?.teammates.find((mate) => mate.isTracked)?.accountId ??
                      first?.teammates[0]?.accountId ??
                      ""
                  );
                }}
              >
                <span>{player.pubgName.slice(0, 1).toUpperCase()}</span>
                <strong>{player.pubgName}</strong>
                <small>
                  {data.matches.filter(
                    (match) =>
                      match.playerId === player.id && matchIsIncluded(match)
                  ).length}{" "}
                  선택 조건 매치
                </small>
              </button>
            ))}
          </div>

          {currentMatch ? (
            <div className="match-workbench">
              <aside className="match-list-panel">
                <div className="panel-head">
                  <span>RECENT MATCHES</span>
                  <small>
                    {selectedMatches.length} /{" "}
                    {data.matches.filter(
                      (match) => match.playerId === selectedPlayerId
                    ).length}{" "}
                    FILTERED · 14 DAYS / MAX 32
                  </small>
                </div>
                <div className="match-list">
                  {selectedMatches.map((match) => (
                    <button
                      key={matchKey(match)}
                      className={matchKey(match) === matchKey(currentMatch) ? "active" : ""}
                      onClick={() => {
                        setSelectedMatchKey(matchKey(match));
                        setSelectedAnalysisAccountId(
                          match.teammates.find((mate) => mate.isTracked)?.accountId ??
                            match.teammates[0]?.accountId ??
                            ""
                        );
                      }}
                    >
                      <div>
                        <span className={`placement ${match.teamRank <= 3 ? "top" : ""}`}>
                          #{match.teamRank || "—"}
                        </span>
                        <div>
                          <strong>{match.mapLabel}</strong>
                          <small>
                            {matchCategoryLabel(match)} · {modeLabel(match.gameMode)} ·{" "}
                            {shortDate(match.playedAt)}
                          </small>
                        </div>
                      </div>
                      <div>
                        <span>{stat(match.playerStats, "kills")} K</span>
                        <span>{Math.round(stat(match.playerStats, "damageDealt"))} DMG</span>
                      </div>
                    </button>
                  ))}
                </div>
              </aside>

              <article className="match-detail-panel">
                <div className="match-detail-head">
                  <div>
                    <p>
                      {currentMatch.mapLabel.toUpperCase()} ·{" "}
                      {matchCategoryLabel(currentMatch)} · {modeLabel(currentMatch.gameMode)}
                    </p>
                    <h3>TEAM #{currentMatch.teamRank || "—"} <span>/ {durationLabel(currentMatch.duration)}</span></h3>
                    <div className="analysis-subject">
                      <span>분석 선수</span>
                      <strong>{selectedAnalysisPlayer?.name ?? selectedPlayer?.pubgName}</strong>
                    </div>
                  </div>
                  <div>
                    <span>{dateTime(currentMatch.playedAt)}</span>
                    <code>{currentMatch.matchId.slice(-10)}</code>
                  </div>
                </div>

                <div className="analysis-kpi-grid">
                  {[
                    ["KILLS", stat(selectedAnalysisStats, "kills"), "lime"],
                    ["DAMAGE", Math.round(stat(selectedAnalysisStats, "damageDealt")), "violet"],
                    ["ASSISTS", stat(selectedAnalysisStats, "assists"), "blue"],
                    ["KNOCKS", stat(selectedAnalysisStats, "DBNOs"), "amber"],
                    ["HEADSHOTS", stat(selectedAnalysisStats, "headshotKills"), "rose"],
                    ["SURVIVAL", durationLabel(stat(selectedAnalysisStats, "timeSurvived")), "plain"],
                  ].map(([label, value, tone]) => (
                    <div key={String(label)} className={`analysis-kpi ${tone}`}>
                      <small>{label}</small><strong>{value}</strong>
                    </div>
                  ))}
                </div>

                <div className="map-stats-layout">
                  <TeamTacticalMap
                    key={matchKey(currentMatch)}
                    match={currentMatch}
                    selectedAccountId={selectedAnalysisPlayer?.accountId ?? ""}
                    canHydrate={data.permissions.syncPlayers}
                    busy={busy === "hydrate_telemetry"}
                    onSelectPlayer={setSelectedAnalysisAccountId}
                    onHydrate={() =>
                      runAction(
                        "hydrate_telemetry",
                        {
                          matchId: currentMatch.matchId,
                          playerId: currentMatch.playerId,
                        },
                        "팀원 전체 동선과 교전 타임라인 분석을 완료했습니다."
                      )
                    }
                  />

                  <div className="match-stat-groups">
                    <StatGroup
                      title="COMBAT"
                      items={[
                        ["최장 킬", `${Math.round(stat(selectedAnalysisStats, "longestKill"))}m`],
                        ["킬 스트릭", stat(selectedAnalysisStats, "killStreaks")],
                        ["로드킬", stat(selectedAnalysisStats, "roadKills")],
                        ["팀킬", stat(selectedAnalysisStats, "teamKills")],
                      ]}
                    />
                    <StatGroup
                      title="SURVIVAL · MACRO"
                      items={[
                        ["도보", `${Math.round(stat(selectedAnalysisStats, "walkDistance"))}m`],
                        ["차량", `${Math.round(stat(selectedAnalysisStats, "rideDistance"))}m`],
                        ["회복", stat(selectedAnalysisStats, "heals")],
                        ["부스트", stat(selectedAnalysisStats, "boosts")],
                      ]}
                    />
                    <StatGroup
                      title="TEAMPLAY"
                      items={[
                        ["부활", stat(selectedAnalysisStats, "revives")],
                        ["무기 획득", stat(selectedAnalysisStats, "weaponsAcquired")],
                        ["차량 파괴", stat(selectedAnalysisStats, "vehicleDestroys")],
                        ["킬 순위", `#${stat(selectedAnalysisStats, "killPlace") || "—"}`],
                      ]}
                    />
                  </div>
                </div>

                <div className="teammate-section">
                  <div className="subsection-head">
                    <div>
                      <p>
                        ROSTER SNAPSHOT · {matchCategoryLabel(currentMatch)} ·{" "}
                        {modeLabel(currentMatch.gameMode)}
                      </p>
                      <h3>함께 플레이한 팀원 스탯</h3>
                      <small>선수를 누르면 위 분석 데이터와 강조 동선이 변경됩니다.</small>
                    </div>
                    <span>{currentMatch.teammates.length} PLAYERS</span>
                  </div>
                  <div className="table-wrap teammate-table">
                    <table>
                      <thead>
                        <tr>
                          <th>선수</th><th>킬</th><th>대미지</th><th>기절</th>
                          <th>도움</th><th>생존</th><th>거리</th><th>부활</th>
                        </tr>
                      </thead>
                      <tbody>
                        {currentMatch.teammates.map((mate) => {
                          const routeColor =
                            currentMatch.analysis.players?.find(
                              (player) => player.accountId === mate.accountId
                            )?.color ?? "#70776d";
                          const isSelected =
                            mate.accountId === selectedAnalysisPlayer?.accountId;
                          return (
                          <tr
                            key={mate.accountId}
                            className={[
                              mate.isTracked ? "tracked" : "",
                              isSelected ? "selected" : "",
                            ].join(" ")}
                            role="button"
                            tabIndex={0}
                            aria-label={`${mate.name} 분석 보기`}
                            onClick={() => setSelectedAnalysisAccountId(mate.accountId)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                setSelectedAnalysisAccountId(mate.accountId);
                              }
                            }}
                          >
                            <td>
                              <span
                                className="mini-avatar"
                                style={{
                                  color: routeColor,
                                  boxShadow: `inset 3px 0 ${routeColor}`,
                                }}
                              >
                                {mate.name.slice(0, 1)}
                              </span>
                              <strong>{mate.name}</strong>
                              {mate.isTracked && <small>TRACKED</small>}
                              {isSelected && <small>ANALYZING</small>}
                            </td>
                            <td>{stat(mate.stats, "kills")}</td>
                            <td>{Math.round(stat(mate.stats, "damageDealt"))}</td>
                            <td>{stat(mate.stats, "DBNOs")}</td>
                            <td>{stat(mate.stats, "assists")}</td>
                            <td>{durationLabel(stat(mate.stats, "timeSurvived"))}</td>
                            <td>{comma(Math.round(
                              stat(mate.stats, "walkDistance") +
                              stat(mate.stats, "rideDistance") +
                              stat(mate.stats, "swimDistance")
                            ))}m</td>
                            <td>{stat(mate.stats, "revives")}</td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <details className="raw-data-panel">
                  <summary>
                    <span>제공 데이터 원문 보기</span>
                    <small>
                      {selectedAnalysisPlayer?.name} · {matchCategoryLabel(currentMatch)} ·{" "}
                      {modeLabel(currentMatch.gameMode)}
                    </small>
                  </summary>
                  <div>
                    <pre>{JSON.stringify({
                      gameMode: currentMatch.gameMode,
                      matchType: currentMatch.matchType,
                      matchCategory: matchCategory(currentMatch),
                      selectedPlayer: selectedAnalysisPlayer?.name,
                      playerStats: selectedAnalysisStats,
                      matchAttributes: currentMatch.rawAttributes,
                    }, null, 2)}</pre>
                  </div>
                </details>
              </article>
            </div>
          ) : (
            <div className="analysis-empty">
              <span>⌁</span>
              <h3>
                {selectedPlayer &&
                data.matches.some((match) => match.playerId === selectedPlayer.id)
                  ? "선택한 경기 유형·플레이 모드에 해당하는 매치가 없습니다."
                  : selectedPlayer
                    ? "최근 32매치 전체를 최신화해 주세요."
                    : "먼저 PUBG 선수를 등록해 주세요."}
              </h3>
              <p>
                위 모드 선택을 조정하거나 최근 14일 내 최대 32개 매치를 최신화하면
                지도·전투·생존·팀원 데이터를 분석할 수 있습니다.
              </p>
            </div>
          )}
        </section>

        <section id="calendar" className="calendar-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">TEAM OPERATIONS</p>
              <h2>캘린더</h2>
              <span>대회, 스크림, 팀 훈련과 개인 일정을 한 흐름으로 관리합니다.</span>
            </div>
            {data.permissions.manageSchedule && (
              <button className="button primary compact" onClick={() => setModal("event")}>
                ＋ 일정 추가
              </button>
            )}
          </div>
          <div className="calendar-layout">
            <article className="calendar-card">
              <div className="calendar-toolbar">
                <div>
                  <button onClick={() => setCursor((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1))}>←</button>
                  <button onClick={() => {
                    setCursor(new Date(today.getFullYear(), today.getMonth(), 1));
                    setSelectedDay(dateKey(today));
                  }}>오늘</button>
                  <button onClick={() => setCursor((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1))}>→</button>
                </div>
                <h3>{cursor.getFullYear()} · {monthNames[cursor.getMonth()]}</h3>
                <div className="legend">
                  <span><i className="scrim" />스크림</span>
                  <span><i className="tournament" />대회</span>
                  <span><i className="personal" />개인</span>
                </div>
              </div>
              <div className="calendar-grid weekdays">
                {weekDays.map((day) => <span key={day}>{day}</span>)}
              </div>
              <div className="calendar-grid days">
                {calendarDays.map((day) => {
                  const dayEvents = data.events.filter((item) => item.eventDate === day.date);
                  return (
                    <button
                      key={day.date}
                      className={[
                        "calendar-day",
                        !day.current ? "muted" : "",
                        selectedDay === day.date ? "selected" : "",
                      ].join(" ")}
                      onClick={() => setSelectedDay(day.date)}
                    >
                      <span className={day.date === dateKey(today) ? "today" : ""}>{day.day}</span>
                      <div>
                        {dayEvents.slice(0, 3).map((item) => (
                          <i key={item.id} className={item.eventType}>
                            {item.startTime} {item.title}
                          </i>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </article>
            <aside className="agenda-card">
              <div className="agenda-date">
                <span>{shortDate(selectedDay)}</span>
                <div><small>SELECTED DAY</small><strong>{weekDays[new Date(`${selectedDay}T00:00:00`).getDay()]}요일 일정</strong></div>
              </div>
              <div className="agenda-list">
                {selectedEvents.length ? selectedEvents.map((item) => (
                  <article key={item.id} className={`agenda-item ${item.eventType}`}>
                    <div className="agenda-time">{item.startTime}</div>
                    <div>
                      <span>{eventLabels[item.eventType]} · {item.owner}</span>
                      <h4>{item.title}</h4><p>{item.notes || "세부 메모 없음"}</p><small>{item.map}</small>
                    </div>
                    {data.permissions.manageSchedule && (
                      <button
                        onClick={() => runAction("delete_event", { id: item.id }, "일정을 삭제했습니다.")}
                        aria-label={`${item.title} 삭제`}
                      >×</button>
                    )}
                  </article>
                )) : (
                  <div className="empty-state"><span>＋</span><strong>등록된 일정이 없습니다.</strong><p>스크림이나 팀 훈련을 추가해 보세요.</p></div>
                )}
              </div>
            </aside>
          </div>
        </section>

        <section id="training" className="training-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">PLAYER DEVELOPMENT</p>
              <h2>선수별 개인 훈련 데이터</h2>
              <span>선수 계정으로 접속해 자기 훈련 의도, 결과, 체감과 다음 액션을 기록합니다.</span>
            </div>
            {data.permissions.writeTraining && (
              <button className="button ghost compact" onClick={() => setModal("training")}>＋ 훈련 기록</button>
            )}
          </div>
          <div className="training-layout">
            <article className="log-table-card">
              <div className="log-table-head"><span>최근 기록</span><small>최신순 · 권한 기반 작성/삭제</small></div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>선수</th><th>날짜 / 유형</th><th>모드</th><th>훈련 포커스</th>
                      <th>볼륨</th><th>전투 데이터</th><th>체감</th><th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.trainingLogs.map((log) => (
                      <tr key={log.id}>
                        <td><span className="player-badge">{log.player.slice(0, 1)}</span><strong>{log.player}</strong></td>
                        <td>
                          <span>{shortDate(log.logDate)}</span>
                          <small>{log.category}</small>
                          {log.source === "pubg_api" && <i className="api-auto-badge">API AUTO</i>}
                        </td>
                        <td>
                          <div className="training-mode-list">
                            {log.calculation.matchCategories?.length ||
                            log.calculation.gameModes?.length ? (
                              <>
                                {log.calculation.matchCategories?.map((category) => (
                                  <span key={category} className="category">
                                    {matchCategoryLabel(category)}
                                  </span>
                                ))}
                                {log.calculation.gameModes?.map((mode) => (
                                  <span key={mode}>{modeLabel(mode)}</span>
                                ))}
                              </>
                            ) : (
                              <small>모드 없음</small>
                            )}
                          </div>
                        </td>
                        <td><strong>{log.focus || "자유 훈련"}</strong><small>{log.note || "메모 없음"}</small></td>
                        <td>
                          <strong>{minutesLabel(log.duration)}</strong>
                          <small>{log.matches ? `${log.matches} matches` : "review"}</small>
                          {log.calculation.activeMinutes ? (
                            <small>실경기 {minutesLabel(log.calculation.activeMinutes)}</small>
                          ) : null}
                        </td>
                        <td><strong>{log.damage ? `${log.damage} DMG` : "—"}</strong><small>{log.kills ? `${log.kills} kills` : "non-combat"}</small></td>
                        <td><span className="rating">{"●".repeat(log.rating)}{"○".repeat(5 - log.rating)}</span></td>
                        <td>
                          {data.permissions.writeTraining && (
                            <button
                              onClick={() => runAction("delete_training", { id: log.id }, "훈련 기록을 삭제했습니다.")}
                              aria-label={`${log.player} 기록 삭제`}
                            >×</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
            <aside className="load-card">
              <div className="section-title"><div><p>PLAYER LOAD</p><h3>이번 주 참여도</h3></div><small>7 DAY</small></div>
              <div className="player-load-list">
                {data.players.map((player) => {
                  const logs = weeklyLogs.filter((log) => log.playerId === player.id);
                  const minutes = logs.reduce((sum, log) => sum + log.duration, 0);
                  const score = Math.min(100, Math.round((minutes / 300) * 100));
                  return (
                    <div key={player.id}>
                      <span className="player-badge">{player.pubgName.slice(0, 1)}</span>
                      <div><strong>{player.pubgName}</strong><i><b style={{ width: `${score}%` }} /></i></div>
                      <span className={`load-status ${score >= 70 ? "ready" : score >= 35 ? "build" : "low"}`}>
                        {score >= 70 ? "READY" : score >= 35 ? "BUILD" : "LOW"}
                      </span>
                      <small>{minutesLabel(minutes)}</small>
                    </div>
                  );
                })}
              </div>
              <div className="load-note"><span>!</span><p><strong>성과와 컨디션을 같이 보세요.</strong> API 매치 결과와 자기 기록을 함께 보면 훈련량과 실제 퍼포먼스를 분리할 수 있습니다.</p></div>
            </aside>
          </div>
        </section>

        {data.permissions.evaluateTraining && (
          <section id="evaluation" className="evaluation-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">COACH REVIEW</p>
                <h2>훈련 평가</h2>
                <span>훈련 로그를 기준으로 전투·포지셔닝·팀플레이·소통을 평가하고 다음 목표를 남깁니다.</span>
              </div>
            </div>

            <div className="evaluation-layout">
              <form
                className="evaluation-form"
                onSubmit={(event) =>
                  submitInlineForm(
                    event,
                    "add_training_evaluation",
                    "훈련 평가를 등록했습니다.",
                  )
                }
              >
                <div className="panel-head">
                  <span>새 코치 평가</span>
                  <small>COACH ONLY · 1~5 SCORE</small>
                </div>
                {data.trainingLogs.length ? (
                  <>
                    <label className="field full">
                      <span>평가할 훈련 기록</span>
                      <select name="trainingLogId" required defaultValue="">
                        <option value="" disabled>훈련 기록 선택</option>
                        {data.trainingLogs.map((log) => (
                          <option key={log.id} value={log.id}>
                            {shortDate(log.logDate)} · {log.player} · {log.category} · {log.matches}매치
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="evaluation-score-grid full">
                      {[
                        ["overallScore", "종합"],
                        ["combatScore", "전투"],
                        ["positioningScore", "포지셔닝"],
                        ["teamplayScore", "팀플레이"],
                        ["communicationScore", "소통"],
                      ].map(([name, label]) => (
                        <label key={name}>
                          <span>{label}</span>
                          <select name={name} defaultValue="3">
                            {[1, 2, 3, 4, 5].map((score) => (
                              <option key={score} value={score}>{score}점</option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                    <label className="field full">
                      <span>잘한 점</span>
                      <textarea name="strengths" rows={2} placeholder="유지해야 할 판단, 전투, 팀 합" />
                    </label>
                    <label className="field full">
                      <span>개선할 점</span>
                      <textarea name="improvements" rows={2} placeholder="반복된 실수와 개선 방향" />
                    </label>
                    <label className="field full">
                      <span>다음 훈련 목표</span>
                      <textarea name="nextFocus" rows={2} placeholder="다음 세션에서 확인할 구체적인 액션" />
                    </label>
                    <label className="field full">
                      <span>추가 코멘트</span>
                      <textarea name="note" rows={2} placeholder="선수에게 전달할 세부 피드백" />
                    </label>
                    <button className="button primary evaluation-submit" disabled={Boolean(busy)}>
                      {busy === "add_training_evaluation" ? "등록 중…" : "훈련 평가 등록"}
                    </button>
                  </>
                ) : (
                  <div className="evaluation-empty">
                    <strong>평가할 훈련 로그가 없습니다.</strong>
                    <span>선수의 훈련 기록이 등록되면 이곳에서 평가할 수 있습니다.</span>
                  </div>
                )}
              </form>

              <div className="evaluation-list">
                {data.trainingEvaluations.length ? (
                  data.trainingEvaluations.map((evaluation) => {
                    const log = data.trainingLogs.find(
                      (item) => item.id === evaluation.trainingLogId,
                    );
                    return (
                      <article key={evaluation.id} className="evaluation-card">
                        <div className="evaluation-card-head">
                          <div>
                            <small>{log ? `${shortDate(log.logDate)} · ${log.category}` : "훈련 기록"}</small>
                            <h3>{log?.player ?? "등록 선수"} 훈련 평가</h3>
                            <span>{evaluation.coachName ?? "COACH"} · {dateTime(evaluation.createdAt)}</span>
                          </div>
                          <strong>{evaluation.overallScore}<small>/5</small></strong>
                        </div>
                        <div className="evaluation-metrics">
                          <span><small>전투</small><b>{evaluation.combatScore}</b></span>
                          <span><small>포지셔닝</small><b>{evaluation.positioningScore}</b></span>
                          <span><small>팀플레이</small><b>{evaluation.teamplayScore}</b></span>
                          <span><small>소통</small><b>{evaluation.communicationScore}</b></span>
                        </div>
                        <div className="evaluation-feedback">
                          <div><small>STRENGTH</small><p>{evaluation.strengths || "기록 없음"}</p></div>
                          <div><small>IMPROVE</small><p>{evaluation.improvements || "기록 없음"}</p></div>
                          <div><small>NEXT FOCUS</small><p>{evaluation.nextFocus || "기록 없음"}</p></div>
                          {evaluation.note && <div><small>COACH NOTE</small><p>{evaluation.note}</p></div>}
                        </div>
                        {(data.session.role === "master" ||
                          evaluation.coachUserId === data.session.id) && (
                          <button
                            className="evaluation-delete"
                            onClick={() => {
                              if (window.confirm("이 훈련 평가를 삭제할까요?")) {
                                runAction(
                                  "delete_training_evaluation",
                                  { id: evaluation.id },
                                  "훈련 평가를 삭제했습니다.",
                                );
                              }
                            }}
                          >
                            평가 삭제
                          </button>
                        )}
                      </article>
                    );
                  })
                ) : (
                  <div className="evaluation-empty list">
                    <strong>등록된 코치 평가가 없습니다.</strong>
                    <span>첫 훈련 평가를 등록해 선수의 다음 액션을 명확하게 만드세요.</span>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {data.permissions.manageAccounts && (
          <section id="admin" className="admin-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">MASTER CONTROL</p>
                <h2>선수 계정과 권한</h2>
                <span>로그인 아이디를 등록하고 역할·활성 상태·PUBG 선수를 연결합니다.</span>
              </div>
              <button className="button primary compact" onClick={() => setModal("account")}>＋ 계정 생성</button>
            </div>
            <div className="admin-grid">
              {data.users.map((account) => (
                <form
                  key={account.id}
                  className="account-card"
                  onSubmit={(event) => submitForm(event, "update_user", "계정 권한을 저장했습니다.")}
                >
                  <input type="hidden" name="id" value={account.id} />
                  <div className="account-avatar">{account.displayName.slice(0, 1).toUpperCase()}</div>
                  <div className="account-heading">
                    <input
                      name="displayName"
                      defaultValue={account.displayName}
                      aria-label="표시 이름"
                      disabled={Boolean(account.isMaster)}
                    />
                    <span>@{account.loginId}{account.isMaster ? " · ENV MASTER" : ""}</span>
                  </div>
                  <label>
                    <small>ROLE</small>
                    <select name="role" defaultValue={account.role} disabled={Boolean(account.isMaster)}>
                      {account.isMaster && <option value="master">마스터</option>}
                      <option value="manager">매니저</option>
                      <option value="coach">코치</option>
                      <option value="player">선수</option>
                      <option value="viewer">뷰어</option>
                    </select>
                  </label>
                  <label>
                    <small>PLAYER LINK</small>
                    <select name="playerId" defaultValue={account.playerId ?? ""} disabled={Boolean(account.isMaster)}>
                      <option value="">연결 없음</option>
                      {data.players.map((player) => (
                        <option key={player.id} value={player.id}>{player.pubgName}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <small>STATUS</small>
                    <select name="active" defaultValue={account.active ? "1" : "0"} disabled={Boolean(account.isMaster)}>
                      <option value="1">활성</option><option value="0">비활성</option>
                    </select>
                  </label>
                  <label className="account-password">
                    <small>RESET PASSWORD</small>
                    <input
                      name="password"
                      type="password"
                      minLength={10}
                      maxLength={128}
                      autoComplete="new-password"
                      placeholder="변경할 때만 입력"
                      disabled={Boolean(account.isMaster)}
                    />
                  </label>
                  <div className="account-actions">
                    {account.isMaster ? (
                      <span className="master-lock">Render 환경변수로 보호되는 마스터 계정</span>
                    ) : (
                      <button type="submit">변경 저장</button>
                    )}
                    {!account.isMaster && account.id !== data.session.id && (
                      <button
                        type="button"
                        className="danger"
                        onClick={() => {
                          if (window.confirm(`${account.loginId} 계정을 삭제할까요?`)) {
                            runAction("delete_user", { id: account.id }, "계정을 삭제했습니다.");
                          }
                        }}
                      >삭제</button>
                    )}
                  </div>
                </form>
              ))}
            </div>
            {data.players.length > 0 && (
              <div className="roster-admin-list">
                <div className="panel-head"><span>PUBG ROSTER CONTROL</span><small>선수 삭제 시 저장된 매치 분석도 함께 삭제됩니다.</small></div>
                {data.players.map((player) => (
                  <div key={player.id}>
                    <span className="mini-avatar">{player.pubgName.slice(0, 1)}</span>
                    <div><strong>{player.pubgName}</strong><small>{player.platform} · {player.accountId}</small></div>
                    <span>{player.userId ? "ACCOUNT LINKED" : "UNASSIGNED"}</span>
                    <button
                      onClick={() => {
                        if (window.confirm(`${player.pubgName} 선수와 저장된 매치 데이터를 삭제할까요?`)) {
                          runAction("delete_player", { playerId: player.id }, "선수를 삭제했습니다.");
                        }
                      }}
                    >선수 삭제</button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <footer>
          <div><strong>404 WORKSTATION</strong><span>AMATEUR TO COMPETITIVE</span></div>
          <p>
            데이터 구조 · <a href="https://documentation.pubg.com/en/getting-started.html" target="_blank" rel="noreferrer">PUBG API</a>
            <span> / </span>
            <a href="https://documentation.pubg.com/en/telemetry-events.html" target="_blank" rel="noreferrer">Telemetry</a>
            <span> / </span>
            <a href="https://github.com/pubg/api-assets/tree/master/Assets/Maps" target="_blank" rel="noreferrer">Official Maps</a>
          </p>
        </footer>
      </section>

      {modal === "player" && (
        <ModalFrame title="PUBG 선수 등록" eyebrow="ROSTER ONBOARDING" onClose={() => setModal(null)}>
          <p className="modal-copy">PUBG API에서 닉네임을 검증하고 고유 account ID를 저장합니다.</p>
          <form onSubmit={(event) => submitForm(event, "register_player", "선수를 등록했습니다.")}>
            <label className="field full"><span>PUBG 인게임 닉네임</span><input name="pubgName" placeholder="정확한 대소문자 포함" required /></label>
            <label className="field"><span>팀 표시 이름</span><input name="displayName" placeholder="비워두면 인게임 닉네임" /></label>
            <label className="field"><span>플랫폼 / 샤드</span>
              <select name="platform" defaultValue="steam">
                <option value="steam">Steam</option><option value="kakao">Kakao</option>
                <option value="psn">PlayStation</option><option value="xbox">Xbox</option>
                <option value="console">Console</option>
              </select>
            </label>
            <div className="form-note full"><strong>API 안전 설정</strong><span>키는 브라우저로 전송되지 않으며 서버 환경 변수에서만 사용합니다.</span></div>
            <ModalActions busy={Boolean(busy)} onClose={() => setModal(null)} label="PUBG에서 확인 후 등록" />
          </form>
        </ModalFrame>
      )}

      {modal === "training" && (
        <ModalFrame title="개인 훈련 데이터 기록" eyebrow="PLAYER DEVELOPMENT" onClose={() => setModal(null)} wide>
          <p className="modal-copy">훈련의 시작 매치와 마지막 매치를 고르면 API 데이터로 기록 수치를 자동 계산합니다.</p>
          <ApiTrainingForm
            key={`${data.matches.length}:${data.session.playerId ?? "team"}`}
            data={data}
            selectedPlayerId={selectedPlayerId}
            busy={Boolean(busy)}
            onClose={() => setModal(null)}
            onSubmit={(event) =>
              submitForm(
                event,
                "add_training_from_matches",
                "PUBG 매치 기준 훈련 기록을 저장했습니다."
              )
            }
            onSync={(playerId) => runAction("sync_player", { playerId }, "")}
          />
        </ModalFrame>
      )}

      {modal === "event" && (
        <ModalFrame title="새 일정 추가" eyebrow="SCHEDULE CONTROL" onClose={() => setModal(null)}>
          <p className="modal-copy">대회, 스크림, 팀 훈련을 공용 캘린더에 등록합니다.</p>
          <form onSubmit={submitEventForm}>
            <label className="field full"><span>일정명</span><input name="title" placeholder="예: KR 아마추어 스크림 SET B" required /></label>
            <label className="field"><span>날짜</span><input name="eventDate" type="date" defaultValue={selectedDay} required /></label>
            <label className="field"><span>시작 시간</span><input name="startTime" type="time" defaultValue="20:00" required /></label>
            <label className="field"><span>일정 유형</span>
              <select name="eventType" defaultValue="scrim">
                <option value="scrim">스크림</option><option value="tournament">대회</option>
                <option value="team">팀 훈련 / 리뷰</option><option value="personal">개인 일정</option>
              </select>
            </label>
            <label className="field"><span>담당</span>
              <select name="owner" defaultValue="TEAM">
                <option value="TEAM">TEAM</option>
                {data.players.map((player) => <option key={player.id}>{player.pubgName}</option>)}
              </select>
            </label>
            <label className="field"><span>맵</span>
              <select name="map" defaultValue="ALL">
                {["ALL", "ERANGEL", "MIRAMAR", "TAEGO", "RONDO", "VIKENDI", "DESTON", "TRAINING"].map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label className="field full"><span>목표 / 체크포인트</span><textarea name="notes" rows={3} placeholder="훈련에서 반드시 확인할 운영 목표" /></label>
            <ModalActions busy={Boolean(busy)} onClose={() => setModal(null)} label="일정 저장" />
          </form>
        </ModalFrame>
      )}

      {modal === "account" && (
        <ModalFrame title="팀 계정 생성" eyebrow="MASTER CONTROL" onClose={() => setModal(null)}>
          <p className="modal-copy">워크스테이션에서 사용할 아이디, 초기 비밀번호, 역할을 등록하세요.</p>
          <form onSubmit={(event) => submitForm(event, "create_user", "팀 계정을 생성했습니다.")}>
            <label className="field full"><span>로그인 아이디</span><input name="loginId" type="text" pattern="[A-Za-z0-9._-]{3,40}" minLength={3} maxLength={40} autoComplete="off" placeholder="예: player01" required /></label>
            <label className="field"><span>표시 이름</span><input name="displayName" placeholder="예: NOAH" required /></label>
            <label className="field"><span>초기 권한</span>
              <select name="role" defaultValue="player">
                <option value="player">선수</option><option value="coach">코치</option>
                <option value="viewer">뷰어</option><option value="manager">매니저</option>
              </select>
            </label>
            <label className="field full"><span>초기 비밀번호</span><input name="password" type="password" minLength={10} maxLength={128} autoComplete="new-password" placeholder="10자 이상" required /></label>
            <div className="form-note full"><strong>역할별 접근 제어</strong><span>뷰어는 조회만 가능하고 선수·코치·매니저는 운영 기능을 사용할 수 있습니다. 코치에는 훈련 평가 탭이 추가됩니다.</span></div>
            <ModalActions busy={Boolean(busy)} onClose={() => setModal(null)} label="계정 생성" />
          </form>
        </ModalFrame>
      )}
    </main>
  );
}

function TeamTacticalMap({
  match,
  selectedAccountId,
  canHydrate,
  busy,
  onSelectPlayer,
  onHydrate,
}: {
  match: Match;
  selectedAccountId: string;
  canHydrate: boolean;
  busy: boolean;
  onSelectPlayer: (accountId: string) => void;
  onHydrate: () => Promise<boolean>;
}) {
  const hasTeamTelemetry = Boolean(match.analysis.players?.length);
  const tracked =
    match.teammates.find((mate) => mate.isTracked) ?? match.teammates[0];
  const analysisPlayers: AnalysisPlayer[] = hasTeamTelemetry
    ? match.analysis.players ?? []
    : match.analysis.route?.length && tracked
      ? [
          {
            accountId: tracked.accountId,
            name: tracked.name,
            color: "#c8ff37",
            isTracked: true,
            route: match.analysis.route,
            fights: match.analysis.fights ?? [],
            positionSamples: match.analysis.positionSamples ?? 0,
          },
        ]
      : [];
  const maxTimeline = Math.max(
    1,
    match.analysis.maxElapsedTime ?? match.duration,
    ...analysisPlayers.flatMap((player) => [
      ...player.route.map((point) => point.elapsedTime),
      ...player.fights.map((point) => point.elapsedTime),
    ])
  );
  const [timeline, setTimeline] = useState(maxTimeline);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setTimeline((current) => {
        if (current >= maxTimeline) {
          setPlaying(false);
          return maxTimeline;
        }
        return Math.min(maxTimeline, current + 5);
      });
    }, 180);
    return () => window.clearInterval(timer);
  }, [maxTimeline, playing]);

  const visibleCircle = [...(match.analysis.circles ?? [])]
    .filter((circle) => circle.elapsedTime <= timeline)
    .sort((left, right) => right.elapsedTime - left.elapsedTime)[0];
  const allFights = analysisPlayers
    .flatMap((player) =>
      player.fights.map((fight) => ({
        ...fight,
        accountId: player.accountId,
        name: player.name,
        color: player.color,
      }))
    )
    .sort((left, right) => left.elapsedTime - right.elapsedTime);
  const recentFights = allFights
    .filter(
      (fight) =>
        fight.elapsedTime <= timeline && fight.elapsedTime >= timeline - 75
    )
    .slice(-4)
    .reverse();
  const positionSamples = analysisPlayers.reduce(
    (sum, player) => sum + player.positionSamples,
    0
  );

  return (
    <div className="match-map-card">
      <div className="map-toolbar">
        <div>
          <strong>
            {match.mapLabel} TEAM TRACKING · {matchCategoryLabel(match)} ·{" "}
            {modeLabel(match.gameMode)}
          </strong>
          <small>
            {analysisPlayers.length
              ? `${analysisPlayers.length} players · ${positionSamples} position samples`
              : "공식 지도 · 팀 동선 분석 대기"}
          </small>
        </div>
        {canHydrate && !hasTeamTelemetry && (
          <button disabled={busy} onClick={onHydrate}>
            {busy ? "분석 중…" : analysisPlayers.length ? "팀 동선으로 갱신" : "팀 동선 불러오기"}
          </button>
        )}
      </div>

      <div className="route-player-legend" aria-label="선수별 동선 색상">
        {analysisPlayers.map((player) => (
          <button
            key={player.accountId}
            className={player.accountId === selectedAccountId ? "active" : ""}
            onClick={() => onSelectPlayer(player.accountId)}
          >
            <i style={{ background: player.color }} />
            <span>{player.name}</span>
            <small>{player.route.length} PT</small>
          </button>
        ))}
      </div>

      <div className="tactical-map">
        {/* Official PUBG map assets are intentionally rendered at their native square aspect ratio. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mapImage(match.mapName)} alt={`${match.mapLabel} 매치 지도`} />
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-label={`${clockLabel(timeline)} 시점 팀원 이동 동선과 교전`}
        >
          {visibleCircle && (
            <circle
              cx={visibleCircle.x}
              cy={visibleCircle.y}
              r={visibleCircle.r}
              className="zone-circle"
            />
          )}
          {analysisPlayers.map((player) => {
            const visibleRoute = player.route.filter(
              (point) => point.elapsedTime <= timeline
            );
            const currentPosition = visibleRoute[visibleRoute.length - 1];
            const selected = player.accountId === selectedAccountId;
            return (
              <g key={player.accountId} className={selected ? "route-player selected" : "route-player"}>
                {visibleRoute.length > 1 && (
                  <polyline
                    points={visibleRoute
                      .map((point) => `${point.x},${point.y}`)
                      .join(" ")}
                    className="route-line"
                    style={{ stroke: player.color }}
                  />
                )}
                {player.fights
                  .filter((fight) => fight.elapsedTime <= timeline)
                  .map((fight, index) => (
                    <circle
                      key={`${fight.elapsedTime}-${fight.type}-${index}`}
                      cx={fight.x}
                      cy={fight.y}
                      r={selected ? 1.25 : 0.85}
                      className={`fight-dot ${fight.type}`}
                      style={{ stroke: player.color }}
                    />
                  ))}
                {currentPosition && (
                  <circle
                    cx={currentPosition.x}
                    cy={currentPosition.y}
                    r={selected ? 1.35 : 0.95}
                    className="position-dot"
                    style={{ fill: player.color }}
                  />
                )}
              </g>
            );
          })}
        </svg>
        <div className="map-timecode">
          <small>MATCH TIME</small>
          <strong>{clockLabel(timeline)}</strong>
        </div>
        <div className="map-legend">
          <span><i className="route" />이동</span>
          <span><i className="attack" />공격/기절</span>
          <span><i className="death" />피격/사망</span>
          <span><i className="zone" />현재 안전구역</span>
        </div>
      </div>

      <div className="match-timeline">
        <div className="timeline-controls">
          <button
            onClick={() => {
              if (timeline >= maxTimeline) setTimeline(0);
              setPlaying((current) => !current);
            }}
            disabled={!analysisPlayers.length}
            aria-label={playing ? "타임라인 일시정지" : "타임라인 재생"}
          >
            {playing ? "Ⅱ" : "▶"}
          </button>
          <strong>{clockLabel(timeline)}</strong>
          <div className="timeline-range-wrap">
            <input
              type="range"
              min="0"
              max={maxTimeline}
              step="1"
              value={timeline}
              disabled={!analysisPlayers.length}
              aria-label="매치 타임라인"
              onChange={(event) => {
                setPlaying(false);
                setTimeline(Number(event.target.value));
              }}
            />
            <div className="fight-marker-rail" aria-hidden="true">
              {allFights.map((fight, index) => (
                <i
                  key={`${fight.accountId}-${fight.elapsedTime}-${index}`}
                  className={fight.type}
                  style={{
                    left: `${(fight.elapsedTime / maxTimeline) * 100}%`,
                    borderColor: fight.color,
                  }}
                />
              ))}
            </div>
          </div>
          <span>{clockLabel(maxTimeline)}</span>
        </div>
        <div className="timeline-events">
          <p>최근 75초 교전</p>
          {recentFights.length ? (
            recentFights.map((fight, index) => (
              <button
                key={`${fight.accountId}-${fight.elapsedTime}-${index}`}
                onClick={() => {
                  onSelectPlayer(fight.accountId);
                  setPlaying(false);
                  setTimeline(fight.elapsedTime);
                }}
              >
                <i style={{ background: fight.color }} />
                <strong>{fight.name}</strong>
                <span>{engagementLabel(fight)}</span>
                <time>{clockLabel(fight.elapsedTime)}</time>
              </button>
            ))
          ) : (
            <span>현재 구간에 기록된 교전이 없습니다.</span>
          )}
        </div>
      </div>
    </div>
  );
}

function StatGroup({
  title,
  items,
}: {
  title: string;
  items: Array<[string, string | number]>;
}) {
  return (
    <div className="stat-group">
      <p>{title}</p>
      {items.map(([label, value]) => (
        <div key={label}><span>{label}</span><strong>{value}</strong></div>
      ))}
    </div>
  );
}

function ModalFrame({
  title,
  eyebrow,
  onClose,
  wide = false,
  children,
}: {
  title: string;
  eyebrow: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true">
        <button className="modal-close" onClick={onClose} aria-label="창 닫기">×</button>
        <p className="eyebrow">{eyebrow}</p><h2>{title}</h2>{children}
      </div>
    </div>
  );
}

function ModalActions({
  busy,
  onClose,
  label,
  disabled = false,
}: {
  busy: boolean;
  onClose: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div className="modal-actions full">
      <button type="button" className="button ghost" onClick={onClose}>취소</button>
      <button type="submit" className="button primary" disabled={busy || disabled}>{busy ? "처리 중…" : label}</button>
    </div>
  );
}

function ApiTrainingForm({
  data,
  selectedPlayerId,
  busy,
  onClose,
  onSubmit,
  onSync,
}: {
  data: PortalData;
  selectedPlayerId: number | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onSync: (playerId: number) => Promise<boolean>;
}) {
  const initialPlayerId =
    data.session.playerId ?? selectedPlayerId ?? data.players[0]?.id ?? 0;
  const matchesFor = (playerId: number) =>
    data.matches
      .filter((match) => match.playerId === playerId)
      .sort(
        (left, right) =>
          new Date(left.playedAt).getTime() - new Date(right.playedAt).getTime()
      );
  const initialMatches = matchesFor(initialPlayerId);
  const [playerId, setPlayerId] = useState(initialPlayerId);
  const [startMatchId, setStartMatchId] = useState(
    initialMatches[Math.max(0, initialMatches.length - 3)]?.matchId ?? ""
  );
  const [endMatchId, setEndMatchId] = useState(
    initialMatches[initialMatches.length - 1]?.matchId ?? ""
  );
  const matches = matchesFor(playerId);
  const calculation = useMemo(() => {
    if (!startMatchId || !endMatchId) return null;
    try {
      return calculateTrainingRange(
        matches.map((match) => ({
          matchId: match.matchId,
          playedAt: match.playedAt,
          duration: match.duration,
          mapName: match.mapLabel,
          gameMode: match.gameMode,
          matchType: match.matchType,
          rawAttributes: match.rawAttributes,
          teamRank: match.teamRank,
          playerStats: match.playerStats,
        })),
        startMatchId,
        endMatchId
      );
    } catch {
      return null;
    }
  }, [endMatchId, matches, startMatchId]);

  const changePlayer = (nextId: number) => {
    const nextMatches = matchesFor(nextId);
    setPlayerId(nextId);
    setStartMatchId(
      nextMatches[Math.max(0, nextMatches.length - 3)]?.matchId ?? ""
    );
    setEndMatchId(nextMatches[nextMatches.length - 1]?.matchId ?? "");
  };

  const matchLabel = (match: Match) =>
    `${dateTime(match.playedAt)} · ${match.mapLabel} · ${matchCategoryLabel(match)} · ${modeLabel(match.gameMode)} · #${match.teamRank || "—"} · ${stat(match.playerStats, "kills")}K / ${Math.round(stat(match.playerStats, "damageDealt"))} DMG`;

  return (
    <form className="api-training-form" onSubmit={onSubmit}>
      <label className="field">
        <span>선수</span>
        <select
          name="playerId"
          value={playerId || ""}
          onChange={(event) => changePlayer(Number(event.target.value))}
        >
          {data.players.map((player) => (
            <option key={player.id} value={player.id}>{player.pubgName}</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>훈련 유형</span>
        <select name="category" defaultValue="RANKED">
          <option>RANKED</option><option>SCRIM</option><option>TEAM PRACTICE</option>
        </select>
      </label>

      {matches.length ? (
        <>
          <label className="field match-picker start">
            <span>① 훈련 시작 매치</span>
            <select
              name="startMatchId"
              value={startMatchId}
              onChange={(event) => setStartMatchId(event.target.value)}
              required
            >
              {matches.map((match) => (
                <option key={match.matchId} value={match.matchId}>{matchLabel(match)}</option>
              ))}
            </select>
          </label>
          <label className="field match-picker end">
            <span>② 마지막 매치</span>
            <select
              name="endMatchId"
              value={endMatchId}
              onChange={(event) => setEndMatchId(event.target.value)}
              required
            >
              {matches.map((match) => (
                <option key={match.matchId} value={match.matchId}>{matchLabel(match)}</option>
              ))}
            </select>
          </label>
          {calculation && (
            <div className="training-auto-preview full">
              <div className="training-preview-head">
                <div>
                  <span className="live-dot" />
                  <strong>PUBG API 자동 계산</strong>
                </div>
                <small>첫 매치 시작부터 마지막 매치 종료까지 · KST</small>
              </div>
              <div className="training-preview-grid">
                <span><small>날짜</small><strong>{calculation.logDate}</strong></span>
                <span><small>훈련시간</small><strong>{minutesLabel(calculation.duration)}</strong></span>
                <span><small>매치</small><strong>{calculation.matches}</strong></span>
                <span><small>킬</small><strong>{calculation.kills}</strong></span>
                <span><small>총 대미지</small><strong>{comma(calculation.damage)}</strong></span>
              </div>
              <p>
                실경기 시간 {minutesLabel(calculation.activeMinutes)} · 평균 순위 #{calculation.averageRank}
                {" · "}
                {Object.entries(calculation.mapCounts).map(([map, count]) => `${map} ${count}`).join(" / ")}
              </p>
              <div className="training-preview-modes">
                <small>경기 유형</small>
                {calculation.matchCategories.map((category) => (
                  <span key={category} className="category">
                    {matchCategoryLabel(category)}
                  </span>
                ))}
                <small>플레이 모드</small>
                {calculation.gameModes.map((mode) => (
                  <span key={mode}>{modeLabel(mode)}</span>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="training-match-empty full">
          <span>⌁</span>
          <div>
            <strong>선택할 최근 매치가 없습니다.</strong>
            <p>선수의 최근 14일 내 최대 32개 PUBG 매치를 먼저 최신화한 뒤 훈련 범위를 선택해 주세요.</p>
          </div>
          {data.permissions.syncPlayers && (
            <button
              type="button"
              disabled={busy || !data.apiConfigured || !playerId}
              onClick={() => onSync(playerId)}
            >↻ 최근 32매치 전체 최신화</button>
          )}
        </div>
      )}

      <label className="field">
        <span>체감 컨디션</span>
        <select name="rating" defaultValue="3">
          <option value="1">1 · 매우 낮음</option><option value="2">2 · 낮음</option>
          <option value="3">3 · 보통</option><option value="4">4 · 좋음</option>
          <option value="5">5 · 매우 좋음</option>
        </select>
      </label>
      <label className="field full">
        <span>오늘의 포커스</span>
        <input name="focus" placeholder="예: 2페이즈 차량 보존, DMR 트래킹" />
      </label>
      <label className="field full">
        <span>배운 점 / 다음 액션</span>
        <textarea name="note" rows={3} placeholder="잘된 점, 반복된 실수, 다음 훈련에서 바꿀 한 가지" />
      </label>
      <ModalActions
        busy={busy}
        disabled={!calculation}
        onClose={onClose}
        label="API 계산값으로 저장"
      />
    </form>
  );
}
