import { LABEL_PROMPT, parseLabel } from "@/lib/ai/label";
import { AiError, ask } from "@/lib/ai/providers";
import { aiProblem, aiRoute, withAi } from "@/lib/ai/server";
import { MAX_PHOTO_BYTES } from "@/lib/ai/types";

export const maxDuration = 60;

/** Reads a nutrition label. The body is a JPEG. It is passed on to the AI and not kept. */
export async function POST(request: Request) {
  return aiRoute(async () => {
    if (Number(request.headers.get("Content-Length")) > MAX_PHOTO_BYTES) return aiProblem("too_large");
    const photo = Buffer.from(await request.arrayBuffer());
    if (photo.length > MAX_PHOTO_BYTES) return aiProblem("too_large");
    if (photo[0] !== 0xff || photo[1] !== 0xd8) return aiProblem("invalid"); // not a JPEG

    return withAi(async (connection) => {
      const answer = await ask(connection, {
        turns: [{ role: "user", content: LABEL_PROMPT }],
        photo: photo.toString("base64"),
        temperature: 0,
      });
      const facts = parseLabel(answer);
      if (!facts) throw new AiError("unreadable");
      return facts;
    });
  });
}
