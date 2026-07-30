export type TelemetryCharacter = {
  accountId?: string;
  name?: string;
  location?: { x?: number; y?: number };
};

export type TelemetryEvent = {
  _T?: string;
  _D?: string;
  elapsedTime?: number;
  character?: TelemetryCharacter;
  attacker?: TelemetryCharacter;
  victim?: TelemetryCharacter;
  killer?: TelemetryCharacter;
  dBNOMaker?: TelemetryCharacter;
  finisher?: TelemetryCharacter;
  gameState?: {
    elapsedTime?: number;
    safetyZonePosition?: { x?: number; y?: number };
    safetyZoneRadius?: number;
    numAlivePlayers?: number;
    numAliveTeams?: number;
  };
};

export type TelemetryParticipant = {
  accountId: string;
  name: string;
  isTracked?: boolean;
};

export type RoutePoint = {
  x: number;
  y: number;
  elapsedTime: number;
};

export type FightPoint = RoutePoint & {
  type: "attack" | "damage" | "death";
  eventType: string;
};

export type TeamTelemetryAnalysis = {
  version: 2;
  players: Array<{
    accountId: string;
    name: string;
    color: string;
    isTracked: boolean;
    route: RoutePoint[];
    fights: FightPoint[];
    positionSamples: number;
  }>;
  circles: Array<{
    x: number;
    y: number;
    r: number;
    alive: number;
    elapsedTime: number;
  }>;
  maxElapsedTime: number;
  generatedAt: string;
};

const mapSizes: Record<string, number> = {
  Baltic_Main: 816000,
  Desert_Main: 816000,
  DihorOtok_Main: 612000,
  Erangel_Main: 816000,
  Kiki_Main: 816000,
  Savage_Main: 408000,
  Tiger_Main: 816000,
  Neon_Main: 816000,
  Chimera_Main: 306000,
  Summerland_Main: 204000,
  Heaven_Main: 102000,
};

const playerColors = [
  "#c8ff37",
  "#a98cff",
  "#7dc9ff",
  "#ffbd59",
  "#ff8096",
  "#68e0c2",
];

function point(
  location: { x?: number; y?: number } | undefined,
  size: number
) {
  if (
    !location ||
    typeof location.x !== "number" ||
    typeof location.y !== "number"
  ) {
    return null;
  }
  return {
    x: Math.max(0, Math.min(100, (location.x / size) * 100)),
    y: Math.max(0, Math.min(100, (location.y / size) * 100)),
  };
}

function eventElapsedTime(event: TelemetryEvent) {
  return Math.max(
    0,
    Number(event.elapsedTime ?? event.gameState?.elapsedTime ?? 0)
  );
}

function samplePositions(
  positions: TelemetryEvent[],
  size: number,
  limit = 240
) {
  const stride = Math.max(1, Math.ceil(positions.length / limit));
  const sampled = positions.filter(
    (_, index) => index % stride === 0 || index === positions.length - 1
  );
  return sampled
    .map((event) => {
      const location = point(event.character?.location, size);
      return location
        ? { ...location, elapsedTime: eventElapsedTime(event) }
        : null;
    })
    .filter((item): item is RoutePoint => Boolean(item));
}

export function buildTeamTelemetryAnalysis(
  events: TelemetryEvent[],
  participants: TelemetryParticipant[],
  mapName: string
): TeamTelemetryAnalysis {
  const size = mapSizes[mapName] ?? 816000;
  const participantMap = new Map(
    participants.map((participant) => [participant.accountId, participant])
  );
  const playerData = new Map(
    participants.map((participant, index) => [
      participant.accountId,
      {
        accountId: participant.accountId,
        name: participant.name,
        color: playerColors[index % playerColors.length],
        isTracked: Boolean(participant.isTracked),
        positionEvents: [] as TelemetryEvent[],
        fights: [] as FightPoint[],
      },
    ])
  );
  let maxElapsedTime = 0;

  for (const event of events) {
    const elapsedTime = eventElapsedTime(event);
    maxElapsedTime = Math.max(maxElapsedTime, elapsedTime);

    if (
      event._T === "LogPlayerPosition" &&
      event.character?.accountId &&
      participantMap.has(event.character.accountId)
    ) {
      playerData.get(event.character.accountId)?.positionEvents.push(event);
      continue;
    }

    if (
      ![
        "LogPlayerTakeDamage",
        "LogPlayerMakeGroggy",
        "LogPlayerKillV2",
        "LogPlayerKill",
      ].includes(
        event._T ?? ""
      )
    ) {
      continue;
    }

    const attacker =
      event.attacker ?? event.killer ?? event.finisher ?? event.dBNOMaker;
    const attackerId = attacker?.accountId;
    const victimId = event.victim?.accountId;

    if (attackerId && playerData.has(attackerId)) {
      const location = point(attacker?.location, size);
      if (location) {
        playerData.get(attackerId)?.fights.push({
          ...location,
          type: "attack",
          eventType: event._T ?? "engagement",
          elapsedTime,
        });
      }
    }
    if (victimId && playerData.has(victimId)) {
      const location = point(event.victim?.location, size);
      if (location) {
        playerData.get(victimId)?.fights.push({
          ...location,
          type:
            event._T === "LogPlayerKillV2" || event._T === "LogPlayerKill"
              ? "death"
              : "damage",
          eventType: event._T ?? "engagement",
          elapsedTime,
        });
      }
    }
  }

  const circles: TeamTelemetryAnalysis["circles"] = [];
  let lastRadius = -1;
  for (const event of events) {
    if (event._T !== "LogGameStatePeriodic") continue;
    const radius = event.gameState?.safetyZoneRadius;
    const center = point(event.gameState?.safetyZonePosition, size);
    if (
      !center ||
      typeof radius !== "number" ||
      Math.abs(radius - lastRadius) < size * 0.01
    ) {
      continue;
    }
    lastRadius = radius;
    circles.push({
      x: center.x,
      y: center.y,
      r: Math.max(0, Math.min(100, (radius / size) * 100)),
      alive: Number(event.gameState?.numAlivePlayers ?? 0),
      elapsedTime: eventElapsedTime(event),
    });
  }

  return {
    version: 2,
    players: [...playerData.values()].map((player) => ({
      accountId: player.accountId,
      name: player.name,
      color: player.color,
      isTracked: player.isTracked,
      route: samplePositions(player.positionEvents, size),
      fights: player.fights,
      positionSamples: player.positionEvents.length,
    })),
    circles: circles.slice(0, 16),
    maxElapsedTime,
    generatedAt: new Date().toISOString(),
  };
}
