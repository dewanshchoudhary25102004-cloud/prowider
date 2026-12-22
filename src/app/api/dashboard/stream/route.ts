import { getDatabaseWatermark } from "@/lib/dashboard-service";
import { prisma } from "@/lib/prisma";
import { ensureSeeded } from "@/lib/seed-data";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureSeeded(prisma);

  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      let lastWatermark = "";
      try {
        lastWatermark = await getDatabaseWatermark();
        controller.enqueue(
          encoder.encode(
            `event: connected\ndata: ${JSON.stringify({ watermark: lastWatermark, ts: Date.now() })}\n\n`
          )
        );
      } catch {
        controller.enqueue(encoder.encode(`event: error\ndata: {"message":"db_error"}\n\n`));
      }

      const startedAt = Date.now();
      const maxDurationMs = 55000;

      const interval = setInterval(async () => {
        if (closed || req.signal.aborted) {
          clearInterval(interval);
          try {
            controller.close();
          } catch {
            // ignore already closed
          }
          return;
        }

        if (Date.now() - startedAt > maxDurationMs) {
          clearInterval(interval);
          try {
            controller.enqueue(encoder.encode(`event: reconnect\ndata: {"reason":"cycle"}\n\n`));
            controller.close();
          } catch {
            // ignore
          }
          return;
        }

        try {
          const currentWatermark = await getDatabaseWatermark();
          if (currentWatermark !== lastWatermark) {
            lastWatermark = currentWatermark;
            controller.enqueue(
              encoder.encode(
                `event: dashboard-update\ndata: ${JSON.stringify({ watermark: currentWatermark, ts: Date.now() })}\n\n`
              )
            );
          } else {
            controller.enqueue(encoder.encode(`: keepalive\n\n`));
          }
        } catch {
          // transient DB polling error; keep stream alive
        }
      }, 1000);

      req.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(interval);
        try {
          controller.close();
        } catch {
          // ignore
        }
      });
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
