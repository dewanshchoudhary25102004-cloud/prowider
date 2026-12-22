import { NextRequest, NextResponse } from "next/server";
import { getDashboardData } from "@/lib/dashboard-service";
import { parseServiceId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const url = req.nextUrl;
    const search = url.searchParams.get("search") ?? "";
    const rawService = url.searchParams.get("serviceId");
    const parsedService = parseServiceId(rawService);
    const rawProvider = url.searchParams.get("providerId");
    const providerId =
      rawProvider && rawProvider !== "all" ? Number(rawProvider) : null;
    const page = Number(url.searchParams.get("page") ?? "1") || 1;
    const pageSize = Number(url.searchParams.get("pageSize") ?? "5") || 5;

    const data = await getDashboardData({
      search,
      serviceId: Number.isNaN(parsedService) ? null : parsedService,
      providerId: providerId && Number.isInteger(providerId) ? providerId : null,
      page,
      pageSize,
    });

    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/dashboard failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to load dashboard data." },
      { status: 500 }
    );
  }
}
