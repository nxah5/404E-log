import {
  matchCategory,
  type MatchCategory,
} from "./match-modes";

export type TrainingMatchInput = {
  matchId: string;
  playedAt: string;
  duration: number;
  mapName: string;
  gameMode: string;
  matchType: string;
  rawAttributes?: Record<string, unknown>;
  teamRank: number;
  playerStats: Record<string, unknown>;
};

export type TrainingRangeCalculation = {
  logDate: string;
  duration: number;
  activeMinutes: number;
  matches: number;
  kills: number;
  damage: number;
  startMatchId: string;
  endMatchId: string;
  startAt: string;
  endAt: string;
  matchIds: string[];
  mapCounts: Record<string, number>;
  gameModes: string[];
  matchTypes: string[];
  matchCategories: MatchCategory[];
  averageRank: number;
};

function numeric(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function dateInSeoul(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

export function calculateTrainingRange(
  matches: TrainingMatchInput[],
  requestedStartId: string,
  requestedEndId: string
): TrainingRangeCalculation {
  const ordered = [...matches].sort(
    (left, right) =>
      new Date(left.playedAt).getTime() - new Date(right.playedAt).getTime()
  );
  const startIndex = ordered.findIndex((match) => match.matchId === requestedStartId);
  const endIndex = ordered.findIndex((match) => match.matchId === requestedEndId);
  if (startIndex < 0 || endIndex < 0) {
    throw new Error("선택한 매치를 저장된 PUBG 데이터에서 찾지 못했습니다.");
  }

  const firstIndex = Math.min(startIndex, endIndex);
  const lastIndex = Math.max(startIndex, endIndex);
  const selected = ordered.slice(firstIndex, lastIndex + 1);
  const first = selected[0];
  const last = selected[selected.length - 1];
  const startMs = new Date(first.playedAt).getTime();
  const lastStartMs = new Date(last.playedAt).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(lastStartMs)) {
    throw new Error("매치 시작 시간을 계산할 수 없습니다.");
  }

  const endMs = lastStartMs + Math.max(0, numeric(last.duration)) * 1000;
  const duration = Math.max(1, Math.ceil((endMs - startMs) / 60000));
  const activeMinutes = Math.max(
    1,
    Math.ceil(
      selected.reduce((sum, match) => sum + Math.max(0, numeric(match.duration)), 0) /
        60
    )
  );
  const kills = selected.reduce(
    (sum, match) => sum + numeric(match.playerStats.kills),
    0
  );
  const damage = selected.reduce(
    (sum, match) => sum + numeric(match.playerStats.damageDealt),
    0
  );
  const rankTotal = selected.reduce(
    (sum, match) => sum + Math.max(0, numeric(match.teamRank)),
    0
  );
  const mapCounts: Record<string, number> = {};
  const gameModes = new Set<string>();
  const matchTypes = new Set<string>();
  const matchCategories = new Set<MatchCategory>();
  for (const match of selected) {
    mapCounts[match.mapName] = (mapCounts[match.mapName] ?? 0) + 1;
    if (match.gameMode) gameModes.add(match.gameMode);
    if (match.matchType) matchTypes.add(match.matchType);
    matchCategories.add(matchCategory(match));
  }

  return {
    logDate: dateInSeoul(first.playedAt),
    duration,
    activeMinutes,
    matches: selected.length,
    kills: Math.round(kills),
    damage: Math.round(damage),
    startMatchId: first.matchId,
    endMatchId: last.matchId,
    startAt: first.playedAt,
    endAt: new Date(endMs).toISOString(),
    matchIds: selected.map((match) => match.matchId),
    mapCounts,
    gameModes: [...gameModes],
    matchTypes: [...matchTypes],
    matchCategories: [...matchCategories],
    averageRank: Number((rankTotal / selected.length).toFixed(1)),
  };
}
