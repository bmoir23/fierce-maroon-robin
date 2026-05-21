import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/auth";
import bcrypt from "bcryptjs";

function generateShortCode(length = 6): string {
  return Math.random().toString(36).substring(2, 2 + length);
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { destination, customCode, title, description, expiredAt, password } = await request.json();

    if (!destination) {
      return NextResponse.json(
        { error: "Destination URL is required" },
        { status: 400 }
      );
    }

    let shortCode = customCode;
    if (!shortCode) {
      shortCode = generateShortCode(6);
      // Ensure unique
      const existing = await prisma.link.findUnique({ where: { shortCode } });
      if (existing) {
        shortCode = generateShortCode(8);
      }
    } else {
      const existing = await prisma.link.findUnique({ where: { shortCode: customCode } });
      if (existing) {
        return NextResponse.json(
          { error: "Custom code already taken" },
          { status: 400 }
        );
      }
    }

    const link = await prisma.link.create({
      data: {
        shortCode,
        destination,
        userId: user.id,
        title,
        description,
        expiredAt: expiredAt ? new Date(expiredAt) : null,
        passwordHash: password ? await bcrypt.hash(password, 10) : null,
      },
    });

    return NextResponse.json({
      link: {
        id: link.id,
        shortCode: link.shortCode,
        destination: link.destination,
        title: link.title,
        url: `${process.env.BASE_URL || "http://localhost:3000"}/${link.shortCode}`,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const links = await prisma.link.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: { clickEvents: true },
        },
      },
    });

    return NextResponse.json({
      links: links.map((link) => ({
        id: link.id,
        shortCode: link.shortCode,
        destination: link.destination,
        title: link.title,
        clicks: link.clicks,
        url: `${process.env.BASE_URL || "http://localhost:3000"}/${link.shortCode}`,
        createdAt: link.createdAt,
      })),
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}