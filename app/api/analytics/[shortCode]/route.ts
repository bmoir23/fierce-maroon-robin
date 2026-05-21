import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/auth";

const prisma = new PrismaClient();

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ shortCode: string }> }
) {
  const { shortCode } = await params;
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const link = await prisma.link.findFirst({
      where: { shortCode, userId: user.id },
    });

    if (!link) {
      return NextResponse.json({ error: "Link not found" }, { status: 404 });
    }

    const clickEvents = await prisma.clickEvent.findMany({
      where: { linkId: link.id },
      orderBy: { timestamp: "desc" },
      take: 100,
    });

    // Aggregate analytics
    const countryStats = await prisma.clickEvent.groupBy({
      by: ["country"],
      where: { linkId: link.id },
      _count: { country: true },
      orderBy: { _count: { country: "desc" } },
    });

    const browserStats = await prisma.clickEvent.groupBy({
      by: ["browser"],
      where: { linkId: link.id },
      _count: { browser: true },
    });

    const deviceStats = await prisma.clickEvent.groupBy({
      by: ["deviceType"],
      where: { linkId: link.id },
      _count: { deviceType: true },
    });

    const recentClicks = clickEvents.map((e) => ({
      timestamp: e.timestamp,
      country: e.country,
      city: e.city,
      referrer: e.referrer,
      deviceType: e.deviceType,
      browser: e.browser,
    }));

    return NextResponse.json({
      totalClicks: link.clicks,
      uniqueClicks: link.uniqueClicks,
      countries: countryStats.map((c) => ({
        country: c.country,
        count: c._count.country,
      })),
      browsers: browserStats.map((b) => ({
        browser: b.browser,
        count: b._count.browser,
      })),
      devices: deviceStats.map((d) => ({
        device: d.deviceType,
        count: d._count.deviceType,
      })),
      recentClicks,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}