/**
 * Server → browser "something changed" pings over Supabase Realtime broadcast (REST). Empty payloads: the browser
 * only learns it should fetch again, and the server stays the only source of party state. No-op without Supabase.
 */
export async function pingTopics(topics: string[], fetcher: typeof fetch = fetch, env: Record<string, string | undefined> = process.env): Promise<boolean> {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const unique = [...new Set(topics)].filter((t) => /^(party|inbox):[A-Za-z0-9_-]{8,80}$/.test(t)).slice(0, 20);
  if (!url || !key || unique.length === 0) return false;
  try {
    const response = await fetcher(`${url.replace(/\/$/, "")}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ messages: unique.map((topic) => ({ topic, event: "changed", payload: {}, private: false })) }),
      signal: AbortSignal.timeout(2_000)
    });
    return response.ok;
  } catch {
    // A missed ping only delays the update until the next heartbeat.
    return false;
  }
}
