import {
  authenticate,
  getDb,
  HttpError,
  jsonError,
  requireRole,
  requireSameOrigin,
  safeJson,
  type Role,
} from "../../../lib/portal";
import {
  hashPassword,
  validateLoginId,
  validatePassword,
} from "../../../lib/auth";
import {
  analyzeTeamTelemetry,
  findPubgPlayer,
  getMatch,
  getRankedStats,
  isPubgConfigured,
  mapLabels,
  summarizeMatches,
} from "../../../lib/pubg";
import {
  calculateTrainingRange,
  type TrainingMatchInput,
} from "../../../lib/training";
import { matchCategory } from "../../../lib/match-modes";
import {
  MATCH_RETENTION_DAYS,
  RECENT_MATCH_LIMIT,
  recentMatchCutoff,
  selectRecentMatchIds,
  selectRecentMatches,
} from "../../../lib/match-sync";

type RecordValue = Record<string, unknown>;

type PlayerRow = {
  id: number;
  userId: number | null;
  displayName: string;
  pubgName: string;
  accountId: string;
  platform: string;
  apiStatus: string;
  rankedStatsJson: string;
  summaryJson: string;
  lastSyncedAt: string | null;
  createdAt: string;
};

type MatchRow = {
  matchId: string;
  playerId: number;
  mapName: string;
  gameMode: string;
  matchType: string;
  playedAt: string;
  duration: number;
  teamRank: number;
  playerStatsJson: string;
  analysisJson: string;
  rawAttributesJson: string;
};

type ParticipantRow = {
  matchId: string;
  trackedPlayerId: number;
  accountId: string;
  name: string;
  teamId: number;
  isTracked: number;
  statsJson: string;
};

type TrainingLogRow = RecordValue & {
  calculationJson?: string;
};

type TrainingEvaluationRow = RecordValue & {
  trainingLogId: number;
  playerId: number | null;
  coachUserId: number | null;
  coachName: string | null;
};

const assignableRoles: Role[] = ["manager", "coach", "player", "viewer"];
const operatorRoles: Role[] = ["master", "manager", "coach", "player"];
const platforms = ["steam", "kakao", "psn", "xbox", "console"];

function text(value: unknown, max = 500) {
  return String(value ?? "").trim().slice(0, max);
}

function number(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : min;
}

function asId(value: unknown) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, "대상이 올바르지 않습니다.");
  }
  return id;
}

async function loadPortal(user: Awaited<ReturnType<typeof authenticate>>) {
  const db = getDb();
  const recentCutoff = recentMatchCutoff();
  const [
    usersResult,
    playersResult,
    matchesResult,
    participantsResult,
    eventsResult,
    logsResult,
    evaluationsResult,
  ] = await Promise.all([
    user.role === "master"
      ? db
          .prepare(
            `SELECT u.id, u.login_id AS loginId, u.display_name AS displayName,
              CASE WHEN u.is_master = 1 THEN 'master' ELSE u.role END AS role,
              u.is_master AS isMaster, u.active,
              u.created_at AS createdAt, p.id AS playerId, p.pubg_name AS pubgName
             FROM users u LEFT JOIN players p ON p.user_id = u.id
             ORDER BY u.is_master DESC, u.active DESC, u.role, u.display_name`
          )
          .all()
      : Promise.resolve({ results: [] }),
    db
      .prepare(
        `SELECT id, user_id AS userId, display_name AS displayName,
          pubg_name AS pubgName, account_id AS accountId, platform,
          api_status AS apiStatus, ranked_stats_json AS rankedStatsJson,
          summary_json AS summaryJson, last_synced_at AS lastSyncedAt,
          created_at AS createdAt
         FROM players ORDER BY created_at ASC`
      )
      .all<PlayerRow>(),
    db
      .prepare(
        `WITH recent_matches AS (
           SELECT match_id AS matchId, player_id AS playerId, map_name AS mapName,
             game_mode AS gameMode, match_type AS matchType, played_at AS playedAt,
             duration, team_rank AS teamRank, player_stats_json AS playerStatsJson,
             analysis_json AS analysisJson, raw_attributes_json AS rawAttributesJson,
             ROW_NUMBER() OVER (
               PARTITION BY player_id ORDER BY played_at DESC, match_id DESC
             ) AS recentRank
           FROM pubg_matches
           WHERE played_at >= ?
         )
         SELECT matchId, playerId, mapName, gameMode, matchType, playedAt,
           duration, teamRank, playerStatsJson, analysisJson, rawAttributesJson
         FROM recent_matches
         WHERE recentRank <= ${RECENT_MATCH_LIMIT}
         ORDER BY playedAt DESC`
      )
      .bind(recentCutoff)
      .all<MatchRow>(),
    db
      .prepare(
        `WITH recent_matches AS (
           SELECT match_id AS matchId, player_id AS playerId,
             ROW_NUMBER() OVER (
               PARTITION BY player_id ORDER BY played_at DESC, match_id DESC
             ) AS recentRank
           FROM pubg_matches
           WHERE played_at >= ?
         )
         SELECT p.match_id AS matchId, p.tracked_player_id AS trackedPlayerId,
           p.account_id AS accountId, p.name, p.team_id AS teamId,
           p.is_tracked AS isTracked, p.stats_json AS statsJson
         FROM match_participants p
         JOIN recent_matches r
           ON r.matchId = p.match_id AND r.playerId = p.tracked_player_id
         WHERE r.recentRank <= ${RECENT_MATCH_LIMIT}`
      )
      .bind(recentCutoff)
      .all<ParticipantRow>(),
    db
      .prepare(
        `SELECT id, title, event_date::text AS eventDate,
          to_char(start_time, 'HH24:MI') AS startTime,
          event_type AS eventType, owner, map, notes, created_at AS createdAt
         FROM events ORDER BY event_date ASC, start_time ASC, id ASC`
      )
      .all(),
    db
      .prepare(
        `SELECT id, player, log_date::text AS logDate, category, duration, matches,
          kills, damage, rating, focus, note, user_id AS userId,
          player_id AS playerId, source, start_match_id AS startMatchId,
          end_match_id AS endMatchId, calculation_json AS calculationJson,
          created_at AS createdAt
         FROM training_logs ORDER BY log_date DESC, id DESC LIMIT 120`
      )
      .all<TrainingLogRow>(),
    user.role === "master" || user.role === "coach"
      ? db
          .prepare(
            `SELECT e.id, e.training_log_id AS trainingLogId,
              e.player_id AS playerId, e.coach_user_id AS coachUserId,
              u.display_name AS coachName,
              e.overall_score AS overallScore,
              e.combat_score AS combatScore,
              e.positioning_score AS positioningScore,
              e.teamplay_score AS teamplayScore,
              e.communication_score AS communicationScore,
              e.strengths, e.improvements, e.next_focus AS nextFocus, e.note,
              e.created_at AS createdAt, e.updated_at AS updatedAt
             FROM training_evaluations e
             LEFT JOIN users u ON u.id = e.coach_user_id
             ORDER BY e.created_at DESC, e.id DESC
             LIMIT 200`,
          )
          .all<TrainingEvaluationRow>()
      : Promise.resolve({ results: [] as TrainingEvaluationRow[] }),
  ]);

  const participantMap = new Map<string, Array<RecordValue>>();
  for (const row of participantsResult.results ?? []) {
    const key = `${row.matchId}:${row.trackedPlayerId}`;
    const entries = participantMap.get(key) ?? [];
    entries.push({
      accountId: row.accountId,
      name: row.name,
      teamId: row.teamId,
      isTracked: Boolean(row.isTracked),
      stats: safeJson(row.statsJson, {}),
    });
    participantMap.set(key, entries);
  }

  return {
    session: user,
    permissions: {
      manageAccounts: user.role === "master",
      managePlayers: user.role !== "viewer",
      syncPlayers: user.role !== "viewer",
      manageSchedule: user.role !== "viewer",
      writeTraining: user.role !== "viewer",
      evaluateTraining: user.role === "master" || user.role === "coach",
    },
    apiConfigured: isPubgConfigured(),
    users: usersResult.results ?? [],
    players: (playersResult.results ?? []).map((player) => ({
      id: player.id,
      userId: player.userId,
      displayName: player.displayName,
      pubgName: player.pubgName,
      accountId: player.accountId,
      platform: player.platform,
      apiStatus: player.apiStatus,
      rankedStats: safeJson(player.rankedStatsJson, {}),
      summary: safeJson(player.summaryJson, {}),
      lastSyncedAt: player.lastSyncedAt,
      createdAt: player.createdAt,
    })),
    matches: (matchesResult.results ?? []).map((match) => ({
      matchId: match.matchId,
      playerId: match.playerId,
      mapName: match.mapName,
      mapLabel: mapLabels[match.mapName] ?? match.mapName,
      gameMode: match.gameMode,
      matchType: match.matchType,
      playedAt: match.playedAt,
      duration: match.duration,
      teamRank: match.teamRank,
      playerStats: safeJson(match.playerStatsJson, {}),
      analysis: safeJson(match.analysisJson, {}),
      rawAttributes: safeJson(match.rawAttributesJson, {}),
      teammates: participantMap.get(`${match.matchId}:${match.playerId}`) ?? [],
    })),
    events: eventsResult.results ?? [],
    trainingLogs: (logsResult.results ?? []).map((log) => ({
      ...log,
      calculation: (() => {
        const calculation = safeJson<RecordValue>(log.calculationJson, {});
        const matchIds = new Set(
          Array.isArray(calculation.matchIds)
            ? calculation.matchIds.map((value) => String(value))
            : []
        );
        const relatedMatches = (matchesResult.results ?? []).filter((match) =>
          matchIds.has(match.matchId)
        );
        return {
          ...calculation,
          matchTypes:
            Array.isArray(calculation.matchTypes) && calculation.matchTypes.length
              ? calculation.matchTypes
              : [...new Set(relatedMatches.map((match) => match.matchType).filter(Boolean))],
          matchCategories:
            Array.isArray(calculation.matchCategories) &&
            calculation.matchCategories.length
              ? calculation.matchCategories
              : [
                  ...new Set(
                    relatedMatches.map((match) =>
                      matchCategory({
                        gameMode: match.gameMode,
                        matchType: match.matchType,
                        rawAttributes: safeJson(match.rawAttributesJson, {}),
                      })
                    )
                  ),
                ],
        };
      })(),
      calculationJson: undefined,
    })),
    trainingEvaluations: evaluationsResult.results ?? [],
  };
}

export async function GET(request: Request) {
  try {
    const user = await authenticate(request);
    return Response.json(await loadPortal(user));
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const user = await authenticate(request);
    const payload = (await request.json()) as RecordValue;
    const action = text(payload.action, 50);
    const data = (payload.data ?? {}) as RecordValue;
    const db = getDb();

    if (action === "create_user") {
      requireRole(user, "master");
      const loginId = text(data.loginId, 40);
      const displayName = text(data.displayName, 60);
      const role = text(data.role, 20) as Role;
      const password = String(data.password ?? "");
      if (!displayName || !assignableRoles.includes(role)) {
        throw new HttpError(400, "아이디, 표시 이름, 역할을 확인해 주세요.");
      }
      try {
        validateLoginId(loginId);
      } catch (error) {
        throw new HttpError(
          400,
          error instanceof Error ? error.message : "아이디를 확인해 주세요.",
        );
      }
      try {
        validatePassword(password);
      } catch (error) {
        throw new HttpError(
          400,
          error instanceof Error ? error.message : "비밀번호를 확인해 주세요.",
        );
      }
      const passwordHash = await hashPassword(password);
      const result = await db
        .prepare(
          `INSERT INTO users
            (login_id, email, display_name, password_hash, role, active)
           VALUES (?, ?, ?, ?, ?, 1)
           RETURNING id, login_id AS loginId,
             display_name AS displayName, role, active,
             created_at AS createdAt`
        )
        .bind(
          loginId,
          `${loginId.toLowerCase()}@account.404esports.local`,
          displayName,
          passwordHash,
          role,
        )
        .first();
      return Response.json({ item: result }, { status: 201 });
    }

    if (action === "update_user") {
      requireRole(user, "master");
      const id = asId(data.id);
      const role = text(data.role, 20) as Role;
      const active = data.active === false || Number(data.active) === 0 ? 0 : 1;
      const displayName = text(data.displayName, 60);
      if (!assignableRoles.includes(role) || !displayName) {
        throw new HttpError(400, "표시 이름과 권한을 확인해 주세요.");
      }
      const target = await db
        .prepare("SELECT is_master AS isMaster FROM users WHERE id = ?")
        .bind(id)
        .first<{ isMaster: number }>();
      if (!target) {
        throw new HttpError(404, "계정을 찾지 못했습니다.");
      }
      if (target.isMaster) {
        throw new HttpError(
          400,
          "마스터 계정은 Render 환경변수에서 관리합니다.",
        );
      }
      await db
        .prepare(
          `UPDATE users SET display_name = ?, role = ?, active = ?,
             updated_at = CURRENT_TIMESTAMP WHERE id = ?`
        )
        .bind(displayName, role, active, id)
        .run();
      const password = String(data.password ?? "");
      if (password) {
        try {
          validatePassword(password);
        } catch (error) {
          throw new HttpError(
            400,
            error instanceof Error ? error.message : "비밀번호를 확인해 주세요.",
          );
        }
        await db
          .prepare(
            `UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
          )
          .bind(await hashPassword(password), id)
          .run();
      }
      const playerId = data.playerId ? asId(data.playerId) : null;
      await db.prepare("UPDATE players SET user_id = NULL WHERE user_id = ?").bind(id).run();
      if (playerId) {
        await db
          .prepare("UPDATE players SET user_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
          .bind(id, playerId)
          .run();
      }
      return Response.json({ ok: true });
    }

    if (action === "delete_user") {
      requireRole(user, "master");
      const id = asId(data.id);
      if (id === user.id) {
        throw new HttpError(400, "현재 로그인한 계정은 삭제할 수 없습니다.");
      }
      const target = await db
        .prepare("SELECT is_master AS isMaster FROM users WHERE id = ?")
        .bind(id)
        .first<{ isMaster: number }>();
      if (!target) throw new HttpError(404, "계정을 찾지 못했습니다.");
      if (target.isMaster) {
        throw new HttpError(400, "마스터 계정은 삭제할 수 없습니다.");
      }
      await db.batch([
        db.prepare("UPDATE players SET user_id = NULL WHERE user_id = ?").bind(id),
        db.prepare("DELETE FROM users WHERE id = ?").bind(id),
      ]);
      return Response.json({ ok: true });
    }

    if (action === "register_player") {
      requireRole(user, ...operatorRoles);
      const playerName = text(data.pubgName, 60);
      const platform = text(data.platform, 20).toLowerCase();
      if (!playerName || !platforms.includes(platform)) {
        throw new HttpError(400, "PUBG 닉네임과 플랫폼을 확인해 주세요.");
      }
      const found = await findPubgPlayer(platform, playerName);
      const result = await db
        .prepare(
          `INSERT INTO players
            (display_name, pubg_name, account_id, platform, api_status)
           VALUES (?, ?, ?, ?, 'connected')
           RETURNING id`
        )
        .bind(text(data.displayName, 60) || found.name, found.name, found.accountId, found.shardId)
        .first<{ id: number }>();
      return Response.json({ item: result, recentMatches: found.matchIds.length }, { status: 201 });
    }

    if (action === "delete_player") {
      requireRole(user, ...operatorRoles);
      const playerId = asId(data.playerId);
      await db.batch([
        db.prepare("DELETE FROM match_participants WHERE tracked_player_id = ?").bind(playerId),
        db.prepare("DELETE FROM pubg_matches WHERE player_id = ?").bind(playerId),
        db.prepare("UPDATE training_logs SET player_id = NULL WHERE player_id = ?").bind(playerId),
        db.prepare("DELETE FROM players WHERE id = ?").bind(playerId),
      ]);
      return Response.json({ ok: true });
    }

    if (action === "sync_player") {
      requireRole(user, ...operatorRoles);
      const playerId = asId(data.playerId);
      const player = await db
        .prepare(
          `SELECT id, pubg_name AS pubgName, platform
           FROM players WHERE id = ?`
        )
        .bind(playerId)
        .first<{ id: number; pubgName: string; platform: string }>();
      if (!player) throw new HttpError(404, "등록 선수를 찾지 못했습니다.");

      const found = await findPubgPlayer(player.platform, player.pubgName);
      const rankedStats = await getRankedStats(player.platform, found.accountId);
      const ids = selectRecentMatchIds(found.matchIds);
      const settled = await Promise.allSettled(
        ids.map((matchId) => getMatch(player.platform, matchId, found.accountId))
      );
      const fetchedMatches = settled
        .filter((item): item is PromiseFulfilledResult<Awaited<ReturnType<typeof getMatch>>> => item.status === "fulfilled")
        .map((item) => item.value);
      const matches = selectRecentMatches(fetchedMatches);

      for (const match of matches) {
        await db.batch([
          db
            .prepare(
              `INSERT INTO pubg_matches
                (match_id, player_id, map_name, game_mode, match_type, played_at,
                 duration, team_rank, telemetry_url, player_stats_json,
                 raw_attributes_json, synced_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
               ON CONFLICT(match_id, player_id) DO UPDATE SET
                 map_name = excluded.map_name,
                 game_mode = excluded.game_mode,
                 match_type = excluded.match_type,
                 played_at = excluded.played_at,
                 duration = excluded.duration,
                 team_rank = excluded.team_rank,
                 telemetry_url = excluded.telemetry_url,
                 player_stats_json = excluded.player_stats_json,
                 raw_attributes_json = excluded.raw_attributes_json,
                 synced_at = CURRENT_TIMESTAMP`
            )
            .bind(
              match.matchId,
              playerId,
              match.mapName,
              match.gameMode,
              match.matchType,
              match.playedAt,
              match.duration,
              match.teamRank,
              match.telemetryUrl,
              JSON.stringify(match.playerStats),
              JSON.stringify(match.rawAttributes)
            ),
          db
            .prepare(
              "DELETE FROM match_participants WHERE match_id = ? AND tracked_player_id = ?"
            )
            .bind(match.matchId, playerId),
          ...match.teammates.map((teammate) =>
            db
              .prepare(
                `INSERT INTO match_participants
                  (match_id, tracked_player_id, account_id, name, team_id,
                   is_tracked, stats_json)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`
              )
              .bind(
                match.matchId,
                playerId,
                teammate.accountId,
                teammate.name,
                teammate.teamId,
                teammate.isTracked ? 1 : 0,
                JSON.stringify(teammate.stats)
              )
          ),
        ]);
      }

      const cutoff = recentMatchCutoff();
      if (ids.length) {
        const placeholders = ids.map(() => "?").join(", ");
        await db.batch([
          db
            .prepare(
              `DELETE FROM match_participants
               WHERE tracked_player_id = ?
                 AND match_id IN (
                   SELECT match_id FROM pubg_matches
                   WHERE player_id = ? AND played_at < ?
                 )`
            )
            .bind(playerId, playerId, cutoff),
          db
            .prepare(
              `DELETE FROM match_participants
               WHERE tracked_player_id = ?
                 AND match_id NOT IN (${placeholders})`
            )
            .bind(playerId, ...ids),
          db
            .prepare(
              `DELETE FROM pubg_matches
               WHERE player_id = ?
                 AND (played_at < ? OR match_id NOT IN (${placeholders}))`
            )
            .bind(playerId, cutoff, ...ids),
        ]);
      } else {
        await db.batch([
          db
            .prepare(
              "DELETE FROM match_participants WHERE tracked_player_id = ?"
            )
            .bind(playerId),
          db
            .prepare("DELETE FROM pubg_matches WHERE player_id = ?")
            .bind(playerId),
        ]);
      }

      const stored = await db
        .prepare(
          `SELECT player_stats_json AS playerStatsJson, team_rank AS teamRank
           FROM pubg_matches
           WHERE player_id = ? AND played_at >= ?
           ORDER BY played_at DESC
           LIMIT ${RECENT_MATCH_LIMIT}`
        )
        .bind(playerId, cutoff)
        .all<{ playerStatsJson: string; teamRank: number }>();
      const summary = summarizeMatches(
        (stored.results ?? []).map((row) => ({
          playerStats: safeJson<RecordValue>(row.playerStatsJson, {}),
          teamRank: row.teamRank,
        }))
      );
      await db
        .prepare(
          `UPDATE players SET account_id = ?, pubg_name = ?,
             ranked_stats_json = ?, summary_json = ?, api_status = 'connected',
             last_synced_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`
        )
        .bind(
          found.accountId,
          found.name,
          JSON.stringify(rankedStats),
          JSON.stringify(summary),
          playerId
        )
        .run();
      return Response.json({
        ok: true,
        synced: matches.length,
        failed: settled.filter((item) => item.status === "rejected").length,
        available: ids.length,
        retentionDays: MATCH_RETENTION_DAYS,
        limit: RECENT_MATCH_LIMIT,
      });
    }

    if (action === "hydrate_telemetry") {
      requireRole(user, ...operatorRoles);
      const playerId = asId(data.playerId);
      const matchId = text(data.matchId, 100);
      const row = await db
        .prepare(
          `SELECT m.telemetry_url AS telemetryUrl, m.map_name AS mapName,
            p.account_id AS accountId
           FROM pubg_matches m JOIN players p ON p.id = m.player_id
           WHERE m.match_id = ? AND m.player_id = ?`
        )
        .bind(matchId, playerId)
        .first<{ telemetryUrl: string; mapName: string; accountId: string }>();
      if (!row) throw new HttpError(404, "분석할 매치를 찾지 못했습니다.");
      const participantRows = await db
        .prepare(
          `SELECT account_id AS accountId, name, is_tracked AS isTracked
           FROM match_participants
           WHERE match_id = ? AND tracked_player_id = ?
           ORDER BY is_tracked DESC, name ASC`
        )
        .bind(matchId, playerId)
        .all<{ accountId: string; name: string; isTracked: number }>();
      const participants = (participantRows.results ?? []).map((participant) => ({
        accountId: participant.accountId,
        name: participant.name,
        isTracked: Boolean(participant.isTracked),
      }));
      if (!participants.some((participant) => participant.accountId === row.accountId)) {
        participants.unshift({
          accountId: row.accountId,
          name: "TRACKED PLAYER",
          isTracked: true,
        });
      }
      const analysis = await analyzeTeamTelemetry(
        row.telemetryUrl,
        participants,
        row.mapName
      );
      await db
        .prepare(
          `UPDATE pubg_matches SET analysis_json = ?
           WHERE match_id = ? AND player_id = ?`
        )
        .bind(JSON.stringify(analysis), matchId, playerId)
        .run();
      return Response.json({ analysis });
    }

    if (action === "add_training_from_matches") {
      requireRole(user, ...operatorRoles);
      const playerId = data.playerId ? asId(data.playerId) : user.playerId;
      if (!playerId) {
        throw new HttpError(400, "이 계정에 연결된 선수가 없습니다. 매니저에게 선수 연결을 요청해 주세요.");
      }
      const player = await db
        .prepare("SELECT display_name AS displayName FROM players WHERE id = ?")
        .bind(playerId)
        .first<{ displayName: string }>();
      if (!player) throw new HttpError(404, "선수 정보를 찾지 못했습니다.");

      const startMatchId = text(data.startMatchId, 100);
      const endMatchId = text(data.endMatchId, 100);
      if (!startMatchId || !endMatchId) {
        throw new HttpError(400, "훈련 시작 매치와 마지막 매치를 선택해 주세요.");
      }
      const matchRows = await db
        .prepare(
          `SELECT match_id AS matchId, played_at AS playedAt, duration,
            map_name AS mapName, game_mode AS gameMode, match_type AS matchType,
            team_rank AS teamRank, player_stats_json AS playerStatsJson,
            raw_attributes_json AS rawAttributesJson
           FROM pubg_matches WHERE player_id = ? ORDER BY played_at ASC`
        )
        .bind(playerId)
        .all<{
          matchId: string;
          playedAt: string;
          duration: number;
          mapName: string;
          gameMode: string;
          matchType: string;
          teamRank: number;
          playerStatsJson: string;
          rawAttributesJson: string;
        }>();
      let calculation;
      try {
        calculation = calculateTrainingRange(
          (matchRows.results ?? []).map(
            (match): TrainingMatchInput => ({
              matchId: match.matchId,
              playedAt: match.playedAt,
              duration: match.duration,
              mapName: match.mapName,
              gameMode: match.gameMode,
              matchType: match.matchType,
              rawAttributes: safeJson(match.rawAttributesJson, {}),
              teamRank: match.teamRank,
              playerStats: safeJson(match.playerStatsJson, {}),
            })
          ),
          startMatchId,
          endMatchId
        );
      } catch (error) {
        throw new HttpError(
          400,
          error instanceof Error ? error.message : "훈련 매치 범위를 계산하지 못했습니다."
        );
      }
      const result = await db
        .prepare(
          `INSERT INTO training_logs
            (player, log_date, category, duration, matches, kills, damage,
             rating, focus, note, user_id, player_id, source, start_match_id,
             end_match_id, calculation_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pubg_api', ?, ?, ?)
           RETURNING id`
        )
        .bind(
          player.displayName,
          calculation.logDate,
          text(data.category, 30) || "API SESSION",
          calculation.duration,
          calculation.matches,
          calculation.kills,
          calculation.damage,
          number(data.rating, 1, 5),
          text(data.focus, 160),
          text(data.note, 1200),
          user.id,
          playerId,
          calculation.startMatchId,
          calculation.endMatchId,
          JSON.stringify(calculation)
        )
        .first();
      return Response.json({ item: result, calculation }, { status: 201 });
    }

    if (action === "delete_training") {
      requireRole(user, ...operatorRoles);
      const id = asId(data.id);
      await db.prepare("DELETE FROM training_logs WHERE id = ?").bind(id).run();
      return Response.json({ ok: true });
    }

    if (action === "add_event") {
      requireRole(user, ...operatorRoles);
      const title = text(data.title, 120);
      const eventDate = text(data.eventDate, 10);
      const startTime = text(data.startTime, 5);
      if (!title || !eventDate || !startTime) {
        throw new HttpError(400, "일정명, 날짜, 시작 시간을 입력해 주세요.");
      }
      const result = await db
        .prepare(
          `INSERT INTO events
            (title, event_date, start_time, event_type, owner, map, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`
        )
        .bind(
          title,
          eventDate,
          startTime,
          text(data.eventType, 20) || "team",
          text(data.owner, 60) || "TEAM",
          text(data.map, 40) || "ALL",
          text(data.notes, 1200)
        )
        .first();
      return Response.json({ item: result }, { status: 201 });
    }

    if (action === "delete_event") {
      requireRole(user, ...operatorRoles);
      await db.prepare("DELETE FROM events WHERE id = ?").bind(asId(data.id)).run();
      return Response.json({ ok: true });
    }

    if (action === "add_training_evaluation") {
      requireRole(user, "master", "coach");
      const trainingLogId = asId(data.trainingLogId);
      const log = await db
        .prepare(
          "SELECT id, player_id AS playerId FROM training_logs WHERE id = ?",
        )
        .bind(trainingLogId)
        .first<{ id: number; playerId: number | null }>();
      if (!log) throw new HttpError(404, "평가할 훈련 기록을 찾지 못했습니다.");
      const strengths = text(data.strengths, 1200);
      const improvements = text(data.improvements, 1200);
      const nextFocus = text(data.nextFocus, 1200);
      if (!strengths && !improvements && !nextFocus) {
        throw new HttpError(
          400,
          "강점, 개선점, 다음 훈련 목표 중 하나 이상을 작성해 주세요.",
        );
      }
      const result = await db
        .prepare(
          `INSERT INTO training_evaluations
            (training_log_id, player_id, coach_user_id, overall_score,
             combat_score, positioning_score, teamplay_score,
             communication_score, strengths, improvements, next_focus, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           RETURNING id`,
        )
        .bind(
          trainingLogId,
          log.playerId,
          user.id,
          number(data.overallScore ?? 3, 1, 5),
          number(data.combatScore ?? 3, 1, 5),
          number(data.positioningScore ?? 3, 1, 5),
          number(data.teamplayScore ?? 3, 1, 5),
          number(data.communicationScore ?? 3, 1, 5),
          strengths,
          improvements,
          nextFocus,
          text(data.note, 1600),
        )
        .first();
      return Response.json({ item: result }, { status: 201 });
    }

    if (action === "delete_training_evaluation") {
      requireRole(user, "master", "coach");
      const id = asId(data.id);
      if (user.role === "master") {
        await db
          .prepare("DELETE FROM training_evaluations WHERE id = ?")
          .bind(id)
          .run();
      } else {
        await db
          .prepare(
            "DELETE FROM training_evaluations WHERE id = ? AND coach_user_id = ?",
          )
          .bind(id, user.id)
          .run();
      }
      return Response.json({ ok: true });
    }

    throw new HttpError(400, "지원하지 않는 작업입니다.");
  } catch (error) {
    return jsonError(error);
  }
}
