import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import crypto from "crypto";

function hashIP(ip: string): string {
  return crypto.createHash("sha256").update(ip).digest("hex").substring(0, 16);
}

function parseUserAgent(ua: string | null): { browser: string; os: string; deviceType: string } {
  if (!ua) return { browser: "Unknown", os: "Unknown", deviceType: "Unknown" };
  
  let browser = "Unknown";
  let os = "Unknown";
  let deviceType = "desktop";

  if (ua.includes("Mobile")) deviceType = "mobile";
  if (ua.includes("Tablet")) deviceType = "tablet";

  if (ua.includes("Chrome")) browser = "Chrome";
  else if (ua.includes("Firefox")) browser = "Firefox";
  else if (ua.includes("Safari")) browser = "Safari";

  if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("Mac")) os = "macOS";
  else if (ua.includes("Linux")) os = "Linux";
  else if (ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";
  else if (ua.includes("Android")) os = "Android";

  return { browser, os, deviceType };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ shortCode: string }> }
) {
  const { shortCode } = await params;

  try {
    const link = await prisma.link.findUnique({
      where: { shortCode },
    });

    if (!link) {
      return NextResponse.redirect(new URL("/404", request.url));
    }

    // Check expiration
    if (link.expiredAt && link.expiredAt < new Date()) {
      return NextResponse.redirect(new URL("/expired", request.url));
    }

    // Check password
    if (link.passwordHash) {
      const password = request.nextUrl.searchParams.get("password");
      if (!password) {
        return NextResponse.redirect(new URL(`/${shortCode}/password`, request.url));
      }
      const bcrypt = await import("bcryptjs");
      const isValid = await bcrypt.compare(password, link.passwordHash);
      if (!isValid) {
        return new NextResponse("Invalid password", { status: 401 });
      }
    }

    // Track click
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0] || 
               request.headers.get("x-real-ip") || 
               "unknown";
    
    const country = request.headers.get("cf-ipcountry") || "Unknown";
    const city = request.headers.get("cf-ipcity") || undefined;
    
    const userAgent = request.headers.get("user-agent");
    const { browser, os, deviceType } = parseUserAgent(userAgent);

    await prisma.clickEvent.create({
      data: {
        linkId: link.id,
        country,
        city: city,
        referrer: request.headers.get("referer") || undefined,
        userAgent: userAgent,
        deviceType,
        browser,
        os,
        ipHash: hashIP(ip),
      },
    });

    await prisma.link.update({
      where: { id: link.id },
      data: { clicks: { increment: 1 } },
    });

    // A/B Testing
    const abTests = await prisma.aBTest.findMany({
      where: { linkId: link.id },
    });

    let destination = link.destination;
    if (abTests.length > 0) {
      const random = Math.random() * 100;
      let cumulative = 0;
      for (const test of abTests) {
        cumulative += test.weight;
        if (random <= cumulative) {
          destination = test.destination;
          break;
        }
      }
    }

    return NextResponse.redirect(destination);
  } catch (error) {
    console.error("Redirect error:", error);
    return NextResponse.redirect(new URL("/500", request.url));
  }
}