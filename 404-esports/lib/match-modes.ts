export const matchCategoryOptions = [
  { key: "normal", label: "일반전" },
  { key: "ranked", label: "경쟁전" },
  { key: "custom", label: "커스텀" },
  { key: "esports", label: "이스포츠" },
  { key: "arcade", label: "아케이드 / 워모드" },
  { key: "seasonal", label: "이벤트 / 시즌" },
  { key: "airoyale", label: "AI 로얄" },
  { key: "other", label: "기타" },
] as const;

export const playModeOptions = [
  { key: "solo", label: "솔로 TPP" },
  { key: "solo-fpp", label: "솔로 FPP" },
  { key: "duo", label: "듀오 TPP" },
  { key: "duo-fpp", label: "듀오 FPP" },
  { key: "squad", label: "스쿼드 TPP" },
  { key: "squad-fpp", label: "스쿼드 FPP" },
] as const;

export type MatchCategory = (typeof matchCategoryOptions)[number]["key"];
export type PlayMode = (typeof playModeOptions)[number]["key"];

type MatchModeInput = {
  gameMode: string;
  matchType: string;
  rawAttributes?: Record<string, unknown>;
};

const categoryLabels = Object.fromEntries(
  matchCategoryOptions.map((option) => [option.key, option.label])
) as Record<MatchCategory, string>;
const playModeLabels = Object.fromEntries(
  playModeOptions.map((option) => [option.key, option.label])
) as Record<PlayMode, string>;

export function playModeKey(gameMode: string): PlayMode | "other" {
  const normalized = gameMode.toLowerCase();
  for (const option of [...playModeOptions].reverse()) {
    if (
      normalized === option.key ||
      normalized.endsWith(`-${option.key}`)
    ) {
      return option.key;
    }
  }
  return "other";
}

export function matchCategory(match: MatchModeInput): MatchCategory {
  const gameMode = match.gameMode.toLowerCase();
  const matchType = match.matchType.toLowerCase();
  const raw = match.rawAttributes ?? {};
  const isCustom =
    raw.isCustomMatch === true ||
    String(raw.isCustomMatch ?? "").toLowerCase() === "true";
  const shardId = String(raw.shardId ?? "").toLowerCase();

  if (
    gameMode.startsWith("esports") ||
    matchType === "esports" ||
    shardId === "tournament"
  ) {
    return "esports";
  }
  if (matchType === "competitive" || matchType === "ranked") {
    return "ranked";
  }
  if (matchType === "airoyale" || gameMode.startsWith("airoyale")) {
    return "airoyale";
  }
  if (
    matchType === "seasonal" ||
    matchType === "event" ||
    gameMode.startsWith("seasonal") ||
    gameMode.startsWith("event")
  ) {
    return "seasonal";
  }
  if (
    ["war", "zombie", "conquest", "intensebattle"].some(
      (prefix) => gameMode === prefix || gameMode.startsWith(`${prefix}-`)
    )
  ) {
    return "arcade";
  }
  if (
    matchType === "custom" ||
    isCustom ||
    gameMode === "normal" ||
    gameMode.startsWith("normal-")
  ) {
    return "custom";
  }
  if (
    matchType === "official" ||
    matchType === "normal" ||
    playModeKey(gameMode) !== "other"
  ) {
    return "normal";
  }
  return "other";
}

export function matchCategoryLabel(value: MatchModeInput | MatchCategory) {
  const category =
    typeof value === "string" ? value : matchCategory(value);
  return categoryLabels[category];
}

export function gameModeLabel(gameMode: string) {
  const normalized = gameMode.toLowerCase();
  const baseMode = playModeKey(normalized);
  const baseLabel =
    baseMode === "other"
      ? normalized.replaceAll("-", " ").toUpperCase()
      : playModeLabels[baseMode];
  const prefix = normalized
    .replace(new RegExp(`-?${baseMode === "other" ? "$" : baseMode}$`), "")
    .replace(/-$/, "");
  const prefixLabels: Record<string, string> = {
    normal: "커스텀 일반",
    esports: "이스포츠",
    war: "워모드",
    zombie: "좀비",
    conquest: "컨퀘스트",
    intensebattle: "인텐스 배틀로얄",
    seasonal: "시즌",
    event: "이벤트",
    airoyale: "AI 로얄",
  };
  return prefix && prefixLabels[prefix]
    ? `${prefixLabels[prefix]} · ${baseLabel}`
    : baseLabel;
}
