import { NextResponse } from "next/server";
import { findPublicPack } from "../../../../lib/public-packs";
import { publicTestPack } from "../../../../lib/quests";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  // Test packs (QUEST_CODER_TEST_PACKS_DIR, never in production) are served from the server at runtime, never bundled.
  const pack = findPublicPack(slug) ?? publicTestPack(slug);
  if (!pack) return NextResponse.json({ error: "pack not found" }, { status: 404 });
  return NextResponse.json(pack, { headers: { "cache-control": "public, max-age=300" } });
}
