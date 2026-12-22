import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureSeeded } from "@/lib/seed-data";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    await ensureSeeded(prisma);
    return NextResponse.json({ ok: true, database: "connected" });
  } catch (err) {
    console.error("Health check failed:", err);
    return NextResponse.json(
      { ok: false, database: "disconnected", error: "Database connection failed" },
      { status: 500 }
    );
  }
}
