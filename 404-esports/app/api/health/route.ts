import {
  databaseHealth,
  isDatabaseConfigured,
} from "../../../lib/database";

export async function GET() {
  if (!isDatabaseConfigured()) {
    return Response.json(
      {
        ok: false,
        databaseReady: false,
        storage: "unconfigured",
        error: "DATABASE_URL is missing",
      },
      { status: 503 },
    );
  }

  try {
    const health = await databaseHealth();
    return Response.json({
      ok: true,
      databaseReady: true,
      storage: "neon",
      ...health,
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        databaseReady: false,
        storage: "neon",
        error:
          error instanceof Error ? error.message : "Database connection failed",
      },
      { status: 503 },
    );
  }
}
