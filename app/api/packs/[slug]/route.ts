import { NextResponse } from "next/server";
import { findPublicPack } from "../../../../lib/public-packs";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const pack = findPublicPack(slug);
  if (!pack) return NextResponse.json({ error: "pack not found" }, { status: 404 });
  return NextResponse.json(pack, { headers: { "cache-control": "public, max-age=300" } });
}
