import type { Probe, ProbeContext, Route, RouteResult } from "../types.js";

/** The statuses the contract gives a server to turn a clip away: not a broken route. */
const CLIP_REFUSED = [400, 413, 415, 429];
const SAMPLE_BYTES = 4096;

function littleEndian(value: number, size: number): string {
  return String.fromCharCode(
    ...Array.from({ length: size }, (_, index) => (value >>> (8 * index)) & 0xff),
  );
}

// A silent 16-bit mono WAV. Its numbers are chosen so every byte is ASCII: the part's
// content is a string, which reaches the wire as UTF-8.
const SILENCE = [
  "RIFF",
  littleEndian(36 + SAMPLE_BYTES, 4),
  "WAVEfmt ",
  littleEndian(16, 4),
  littleEndian(1, 2),
  littleEndian(1, 2),
  littleEndian(11025, 4),
  littleEndian(22050, 4),
  littleEndian(2, 2),
  littleEndian(16, 2),
  "data",
  littleEndian(SAMPLE_BYTES, 4),
  "\0".repeat(SAMPLE_BYTES),
].join("");

async function sendClip(ctx: ProbeContext, route: Route): Promise<RouteResult> {
  const clip: Route = {
    ...route,
    request: {
      multipart: {
        field: "audio",
        filename: "agui-conformance.wav",
        type: "audio/wav",
        content: SILENCE,
      },
    },
  };
  if (route.writes && !ctx.writes) {
    return ctx.route(clip);
  }
  try {
    const answer = await ctx.send(clip);
    if (!CLIP_REFUSED.includes(answer.status)) {
      return await ctx.check(clip, answer);
    }
    const refusal = await ctx.check({ ...clip, def: "error", status: [answer.status] }, answer);
    if (refusal.state !== "pass") {
      return refusal;
    }
    const { error } = answer.body as { error: string };
    return {
      ...refusal,
      state: "skipped",
      reason: `refused the kit's silent clip (${answer.status}: ${error}), so no transcript was checked`,
    };
  } catch (error) {
    const { method, path } = route;
    return {
      surface: ctx.name,
      method,
      path,
      state: "fail",
      errors: [],
      warnings: [],
      reason: String(error),
    };
  }
}

export const transcribeProbe: Probe = async (ctx) => {
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    results.push(await sendClip(ctx, route));
  }
  return results;
};
