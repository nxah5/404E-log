import { HttpError } from "./portal";
import {
  buildTeamTelemetryAnalysis,
  type TelemetryEvent,
  type TelemetryParticipant,
} from "./telemetry";

type JsonApiItem = {
  type?: string;
  id?: string;
  attributes?: Record<string, unknown>;
  relationships?: Record<string, { data?: Array<{ id?: string; type?: string }> }>;
};

type JsonApiDocument = {
  data?: JsonApiItem | JsonApiItem[];
  included?: JsonApiItem[];
  errors?: Array<{ title?: string; detail?: string }>;
};

const PUBG_BASE = "https://api.pubg.com";

export const mapLabels: Record<string, string> = {
  Baltic_Main: "Erangel",
  Chimera_Main: "Paramo",
  Desert_Main: "Miramar",
  DihorOtok_Main: "Vikendi",
  Erangel_Main: "Erangel",
  Heaven_Main: "Haven",
  Kiki_Main: "Deston",
  Range_Main: "Camp Jackal",
  Savage_Main: "Sanhok",
  Summerland_Main: "Karakin",
  Tiger_Main: "Taego",
  Neon_Main: "Rondo",
};

function apiKey() {
  return process.env.PUBG_API_KEY?.trim() ?? "";
}

export function isPubgConfigured() {
  return Boolean(apiKey());
}

async function requestPubg(path: string, needsKey = true) {
  const key = apiKey();
  if (needsKey && !key) {
    throw new HttpError(
      503,
      "PUBG API 키가 아직 연결되지 않았습니다. 배포 환경 변수 PUBG_API_KEY를 등록해 주세요."
    );
  }

  const response = await fetch(`${PUBG_BASE}${path}`, {
    headers: {
      accept: "application/vnd.api+json",
      ...(needsKey ? { authorization: `Bearer ${key}` } : {}),
    },
  });
  const payload = (await response.json()) as JsonApiDocument;
  if (!response.ok) {
    const detail = payload.errors?.[0]?.detail || payload.errors?.[0]?.title;
    if (response.status === 404) {
      throw new HttpError(404, detail || "PUBG에서 해당 데이터를 찾지 못했습니다.");
    }
    if (response.status === 429) {
      throw new HttpError(429, "PUBG API 호출 제한에 도달했습니다. 잠시 후 다시 시도해 주세요.");
    }
    throw new HttpError(response.status, detail || `PUBG API 오류 (${response.status})`);
  }
  return payload;
}

export async function findPubgPlayer(platform: string, playerName: string) {
  const payload = await requestPubg(
    `/shards/${encodeURIComponent(platform)}/players?filter[playerNames]=${encodeURIComponent(playerName)}`
  );
  const item = Array.isArray(payload.data) ? payload.data[0] : payload.data;
  if (!item?.id) {
    throw new HttpError(404, "정확히 일치하는 PUBG 선수를 찾지 못했습니다.");
  }
  const attributes = item.attributes ?? {};
  const matches = item.relationships?.matches?.data ?? [];
  return {
    accountId: item.id,
    name: String(attributes.name ?? playerName),
    shardId: String(attributes.shardId ?? platform),
    matchIds: matches.map((match) => match.id).filter(Boolean) as string[],
  };
}

export async function getRankedStats(platform: string, accountId: string) {
  try {
    const seasons = await requestPubg(`/shards/${encodeURIComponent(platform)}/seasons`);
    const seasonItems = Array.isArray(seasons.data) ? seasons.data : [];
    const current = seasonItems.find((item) => item.attributes?.isCurrentSeason === true);
    if (!current?.id) return {};
    const stats = await requestPubg(
      `/shards/${encodeURIComponent(platform)}/players/${encodeURIComponent(accountId)}/seasons/${encodeURIComponent(current.id)}/ranked`
    );
    const item = Array.isArray(stats.data) ? stats.data[0] : stats.data;
    return {
      seasonId: current.id,
      ...(item?.attributes ?? {}),
    };
  } catch (error) {
    if (error instanceof HttpError && (error.status === 404 || error.status === 400)) {
      return {};
    }
    throw error;
  }
}

export type ParsedMatch = {
  matchId: string;
  mapName: string;
  mapLabel: string;
  gameMode: string;
  matchType: string;
  playedAt: string;
  duration: number;
  teamRank: number;
  telemetryUrl: string;
  playerStats: Record<string, unknown>;
  rawAttributes: Record<string, unknown>;
  teammates: Array<{
    accountId: string;
    name: string;
    teamId: number;
    isTracked: boolean;
    stats: Record<string, unknown>;
  }>;
};

export async function getMatch(
  platform: string,
  matchId: string,
  accountId: string
): Promise<ParsedMatch> {
  const payload = await requestPubg(
    `/shards/${encodeURIComponent(platform)}/matches/${encodeURIComponent(matchId)}`,
    false
  );
  const root = Array.isArray(payload.data) ? payload.data[0] : payload.data;
  const included = payload.included ?? [];
  const participants = included.filter((item) => item.type === "participant");
  const rosters = included.filter((item) => item.type === "roster");
  const assets = included.filter((item) => item.type === "asset");
  const tracked = participants.find((participant) => {
    const stats = (participant.attributes?.stats ?? {}) as Record<string, unknown>;
    return stats.playerId === accountId;
  });
  if (!root?.id || !tracked?.id) {
    throw new HttpError(422, "매치 안에서 등록 선수를 찾지 못했습니다.");
  }

  const roster = rosters.find((item) =>
    item.relationships?.participants?.data?.some((link) => link.id === tracked.id)
  );
  const teammateIds = new Set(
    roster?.relationships?.participants?.data?.map((item) => item.id) ?? [tracked.id]
  );
  const rosterStats = (roster?.attributes?.stats ?? {}) as Record<string, unknown>;
  const attributes = root.attributes ?? {};
  const teammates = participants
    .filter((participant) => participant.id && teammateIds.has(participant.id))
    .map((participant) => {
      const stats = (participant.attributes?.stats ?? {}) as Record<string, unknown>;
      return {
        accountId: String(stats.playerId ?? participant.id ?? ""),
        name: String(stats.name ?? "UNKNOWN"),
        teamId: Number(stats.teamId ?? 0),
        isTracked: participant.id === tracked.id,
        stats,
      };
    })
    .sort((a, b) => Number(b.isTracked) - Number(a.isTracked));
  const playerStats =
    ((tracked.attributes?.stats ?? {}) as Record<string, unknown>) || {};
  const asset = assets.find((item) => item.attributes?.URL || item.attributes?.url);

  return {
    matchId: root.id,
    mapName: String(attributes.mapName ?? "Unknown"),
    mapLabel:
      mapLabels[String(attributes.mapName ?? "")] ??
      String(attributes.mapName ?? "Unknown"),
    gameMode: String(attributes.gameMode ?? ""),
    matchType: String(attributes.matchType ?? ""),
    playedAt: String(attributes.createdAt ?? new Date().toISOString()),
    duration: Number(attributes.duration ?? 0),
    teamRank: Number(rosterStats.rank ?? playerStats.winPlace ?? 0),
    telemetryUrl: String(asset?.attributes?.URL ?? asset?.attributes?.url ?? ""),
    playerStats,
    rawAttributes: attributes,
    teammates,
  };
}

export async function analyzeTeamTelemetry(
  telemetryUrl: string,
  participants: TelemetryParticipant[],
  mapName: string
) {
  if (!telemetryUrl.startsWith("https://")) {
    throw new HttpError(422, "이 매치에는 텔레메트리 주소가 없습니다.");
  }
  const response = await fetch(telemetryUrl);
  if (!response.ok) {
    throw new HttpError(response.status, "텔레메트리를 불러오지 못했습니다.");
  }
  const events = (await response.json()) as TelemetryEvent[];
  return buildTeamTelemetryAnalysis(events, participants, mapName);
}

export function summarizeMatches(
  matches: Array<{ playerStats: Record<string, unknown>; teamRank: number }>
) {
  const count = matches.length;
  if (!count) {
    return { matches: 0, wins: 0, top10: 0, kills: 0, kd: 0, adr: 0, avgRank: 0, survival: 0 };
  }
  let kills = 0;
  let damage = 0;
  let deaths = 0;
  let wins = 0;
  let top10 = 0;
  let ranks = 0;
  let survival = 0;
  for (const match of matches) {
    const stats = match.playerStats;
    kills += Number(stats.kills ?? 0);
    damage += Number(stats.damageDealt ?? 0);
    deaths += String(stats.deathType ?? "") === "alive" ? 0 : 1;
    wins += match.teamRank === 1 ? 1 : 0;
    top10 += match.teamRank > 0 && match.teamRank <= 10 ? 1 : 0;
    ranks += match.teamRank || 0;
    survival += Number(stats.timeSurvived ?? 0);
  }
  return {
    matches: count,
    wins,
    top10,
    kills,
    kd: Number((kills / Math.max(1, deaths)).toFixed(2)),
    adr: Math.round(damage / count),
    avgRank: Number((ranks / count).toFixed(1)),
    survival: Math.round(survival / count),
  };
}
