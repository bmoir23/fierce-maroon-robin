import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key";

export async function POST(request: NextRequest) {
  try {
    const { email, password, name } = await request.json();

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: "User already exists" },
        { status: 400 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const apiKey = `sk_${Math.random().toString(36).substring(2, 15)}`;

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name,
        apiKey,
      },
    });

    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET);

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        apiKey: user.apiKey,
      },
      token,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}