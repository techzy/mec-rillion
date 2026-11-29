import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { packById, promptById } from "@/data/catalog";
import type { Prompt, PromptResult } from "./types";
import { dailyPromptIds, sheetNumber, todayKey } from "./daily";
import { PROMPTS_PER_ROUND, PROMPT_SECONDS } from "./tiers";

export const ANSWER_WINDOW_MS = PROMPT_SECONDS * 1000;
/** Server-side grace for network lag, must match the 28 s window in the database functions. */
const SERVER_WINDOW_MS = 28_000;

export interface RoundRef {
  mode: "daily" | "pack";
  pack?: string;
  chapter?: number;
}

export interface ResolvedRound {
  mode: "daily" | "pack";
  day: string;
  sheet: number;
  pack?: string;
  chapter?: number;
  promptIds: string[];
}

export function resolveRound(ref: RoundRef): ResolvedRound | null {
  const day = todayKey();
  if (ref.mode === "daily") {
    return { mode: "daily", day, sheet: sheetNumber(day), promptIds: dailyPromptIds(day) };
  }
  const pack = ref.pack ? packById(ref.pack) : undefined;
  const chapter = Number(ref.chapter);
  if (!pack || !Number.isInteger(chapter) || chapter < 1 || chapter > pack.chapters.length) return null;
  return { mode: "pack", day, sheet: sheetNumber(day), pack: pack.id, chapter, promptIds: pack.chapters[chapter - 1].map((p) => p.id) };
}

export function promptAt(round: ResolvedRound, idx: unknown): Prompt | null {
  const i = Number(idx);
  if (!Number.isInteger(i) || i < 0 || i >= PROMPTS_PER_ROUND) return null;
  return promptById(round.promptIds[i]) ?? null;
}

export function buildResult(prompt: Prompt, idx: number, answerName: string | null, points: number): PromptResult {
  return {
    idx,
    prompt: prompt.text,
    answer: answerName,
    points,
    accepted: prompt.answers.length,
    ...(answerName ? {} : { common: commonAnswers(prompt) }),
  };
}

/** The three most everyday answers (lowest tiers first, in authoring order). */
export function commonAnswers(prompt: Prompt): string[] {
  return [...prompt.answers]
    .map((a, i) => ({ a, i }))
    .sort((x, y) => x.a.tier - y.a.tier || x.i - y.i)
    .slice(0, 3)
    .map((x) => x.a.name);
}

// ---------- signed tokens for guest play ----------
export interface StartToken { k: "start"; d: string; i: number; p: string; t: number }
export interface Receipt { k: "res"; d: string; i: number; p: string; a: string | null; s: number }

export function sign(payload: StartToken | Receipt): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const mac = createHmac("sha256", writeSecret()).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function verify<T extends StartToken | Receipt>(token: unknown, kind: T["k"]): T | null {
  if (typeof token !== "string" || token.length > 2000) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = createHmac("sha256", writeSecret()).update(body).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as T;
    return payload.k === kind ? payload : null;
  } catch {
    return null;
  }
}

export function withinWindow(startedAtMs: number): boolean {
  return Date.now() - startedAtMs <= SERVER_WINDOW_MS;
}

export function remainingMs(startedAt: string): number {
  return Math.max(0, ANSWER_WINDOW_MS - (Date.now() - Date.parse(startedAt)));
}

export function isExpired(startedAt: string): boolean {
  return Date.now() - Date.parse(startedAt) > SERVER_WINDOW_MS;
}

export function writeSecret(): string {
  const s = process.env.GAME_WRITE_SECRET;
  if (!s) throw new Error("GAME_WRITE_SECRET is not set");
  return s;
}
