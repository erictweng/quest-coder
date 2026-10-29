import { NextResponse } from "next/server";
import { listPackSlugs, problemSetPacks } from "../../../lib/quests";

export async function GET() {
  return NextResponse.json({ packs: [...listPackSlugs(), ...problemSetPacks().map((pack) => pack.slug)] });
}
