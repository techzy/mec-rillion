import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { verify, writeSecret, type Receipt } from "@/lib/game/server";
import { dailyPromptIds, todayKey } from "@/lib/game/daily";

export const dynamic = "force-dynamic";

/** Saves a guest's signed daily results to the signed-in player's account. */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "sign in first" }, { status: 401 });

  let receipts: unknown;
  try {
    receipts = (await req.json()).receipts;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  if (!Array.isArray(receipts) || receipts.length > 7) return NextResponse.json({ error: "bad receipts" }, { status: 400 });

  // Allow today's sheet and yesterday's (someone finishing just before midnight).
  const today = todayKey();
  const yesterday = todayKey(new Date(Date.now() - 86_400_000));
  let saved = 0;
  let points = 0;
  let day: string | null = null;
  for (const raw of receipts) {
    const r = verify<Receipt>(raw, "res");
    if (!r || (r.d !== today && r.d !== yesterday)) continue;
    if (dailyPromptIds(r.d)[r.i] !== r.p || r.s < 0 || r.s > 100) continue;
    const { data, error } = await supabase.rpc("daily_claim", {
      p_secret: writeSecret(),
      p_day: r.d,
      p_idx: r.i,
      p_prompt: r.p,
      p_answer: r.a,
      p_points: r.s,
    });
    if (error) return NextResponse.json({ error: "could not save" }, { status: 500 });
    if (data) {
      saved++;
      points += r.s;
      day = r.d;
    }
  }
  return NextResponse.json({ saved, points, day });
}
