export const RECENT_MATCH_LIMIT = 32;
export const MATCH_RETENTION_DAYS = 14;

export function recentMatchCutoff(now = Date.now()) {
  return new Date(
    now - MATCH_RETENTION_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();
}

export function selectRecentMatchIds(matchIds: string[]) {
  return [...new Set(matchIds.filter(Boolean))].slice(0, RECENT_MATCH_LIMIT);
}

export function selectRecentMatches<T extends { playedAt: string }>(
  matches: T[],
  now = Date.now()
) {
  const cutoff = new Date(recentMatchCutoff(now)).getTime();
  return [...matches]
    .filter((match) => {
      const playedAt = new Date(match.playedAt).getTime();
      return Number.isFinite(playedAt) && playedAt >= cutoff && playedAt <= now;
    })
    .sort(
      (left, right) =>
        new Date(right.playedAt).getTime() - new Date(left.playedAt).getTime()
    )
    .slice(0, RECENT_MATCH_LIMIT);
}
