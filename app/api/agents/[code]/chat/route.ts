import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import OpenAI from "openai";

const prisma = new PrismaClient();

// Initialize OpenAI client
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || "",
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const { code } = await params;

  try {
    // Find the link
    const link = await prisma.link.findUnique({
      where: { shortCode: code },
    });

    if (!link) {
      return NextResponse.json(
        { error: "Link not found" },
        { status: 404 }
      );
    }

    // Find agent associated with this link
    const agent = await prisma.agent.findFirst({
      where: { linkId: link.id },
    });

    if (!agent) {
      return NextResponse.json(
        { error: "No AI agent configured for this link" },
        { status: 404 }
      );
    }

    // Parse request body
    const body = await request.json();
    const { messages, stream = false, temperature = 0.7 } = body;

    // Get system prompt from agent config if available
    let systemPrompt = agent.systemPrompt || "You are a helpful AI assistant.";
    if (agent.config) {
      try {
        const config = JSON.parse(agent.config);
        if (config.systemPrompt) {
          systemPrompt = config.systemPrompt;
        }
      } catch {
        // Use default
      }
    }

    // Prepare messages with system prompt
    const allMessages = [
      { role: "system", content: systemPrompt },
      ...(messages || [{ role: "user", content: "Hello" }]),
    ];

    if (stream) {
      // Handle streaming response
      const streamResponse = await openai.chat.completions.create({
        model: agent.model || "gpt-4o-mini",
        messages: allMessages,
        temperature,
        stream: true,
      });

      const encoder = new TextEncoder();
      const customStream = new ReadableStream({
        async start(controller) {
          for await (const chunk of streamResponse) {
            const content = chunk.choices[0]?.delta?.content || "";
            if (content) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content })}\n\n`));
            }
          }
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      });

      return new Response(customStream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          "Connection": "keep-alive",
        },
      });
    }

    // Non-streaming response
    const completion = await openai.chat.completions.create({
      model: agent.model || "gpt-4o-mini",
      messages: allMessages,
      temperature,
    });

    return NextResponse.json({
      id: `chatcmpl-${Date.now()}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: agent.model || "gpt-4o-mini",
      choices: completion.choices,
    });
  } catch (error) {
    console.error("AI agent error:", error);
    return NextResponse.json(
      { error: "Failed to process request" },
      { status: 500 }
    );
  }
}