"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/client";

const PREFIX = "mec:v1:daily:";

interface LocalDaily {
  results?: { receipt?: string }[];
  claimed?: boolean;
}

/** After a guest signs in, moves their signed daily results onto the account. */
export function GuestClaim() {
  const [toast, setToast] = useState<{ text: string; needsName: boolean } | null>(null);

  useEffect(() => {
    const supabase = getBrowserClient();
    let running = false;

    async function claim() {
      if (running) return;
      running = true;
      try {
        const { data } = await supabase.auth.getUser();
        if (!data.user) return;
        let keys: string[] = [];
        try {
          keys = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX));
        } catch {
          return;
        }
        let total = 0;
        let saved = 0;
        for (const key of keys) {
          let local: LocalDaily | null = null;
          try {
            local = JSON.parse(localStorage.getItem(key) ?? "null");
          } catch {
            continue;
          }
          const receipts = (local?.results ?? []).map((r) => r.receipt).filter((r): r is string => !!r);
          if (!local || local.claimed || receipts.length === 0) continue;
          const res = await fetch("/api/claim", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ receipts }),
          });
          if (!res.ok) continue;
          const out = await res.json();
          saved += out.saved ?? 0;
          total += out.points ?? 0;
          try {
            localStorage.setItem(key, JSON.stringify({ ...local, claimed: true }));
          } catch {
            /* ignore */
          }
        }
        try {
          localStorage.removeItem("mec:v1:pending-save");
        } catch {
          /* ignore */
        }
        if (saved > 0) {
          const { data: prof } = await supabase.from("profiles").select("username").eq("id", data.user.id).maybeSingle();
          setToast({ text: `Saved your guest drawing to your account: ${total} points.`, needsName: !prof?.username });
          window.dispatchEvent(new Event("mec:claimed"));
        }
      } finally {
        running = false;
      }
    }

    void claim();
    const { data: sub } = supabase.auth.onAuthStateChange((event: string) => {
      if (event === "SIGNED_IN") void claim();
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 9000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!toast) return null;
  return (
    <div className="toast" role="status">
      ✓ {toast.text}{" "}
      {toast.needsName ? (
        <>Pick a username below so it shows on the <Link href="/leaderboard">leaderboard</Link>.</>
      ) : (
        <>It&apos;s on the <Link href="/leaderboard">leaderboard</Link>.</>
      )}
    </div>
  );
}
