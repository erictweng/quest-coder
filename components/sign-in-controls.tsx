import { RETURN_TO_KEY } from "../lib/route";

/**
 * Supabase mode signs in with Google only; local/test mode keeps the display-name form.
 * Until /api/session reports the provider, show a disabled placeholder rather than the wrong form.
 */
export function SignInControls({ provider, loading, draft, onDraft, onSignIn, compact = false }: { provider: "local" | "supabase" | null; loading: boolean; draft: string; onDraft: (value: string) => void; onSignIn: () => void; compact?: boolean }) {
  const size = compact ? "rounded-lg px-3 py-1" : "rounded-xl px-4 py-2 text-sm";
  if (provider === "supabase") {
    // Remember this screen: Google sends the player back to `/`, and the page returns them here (lib/route.ts).
    const remember = () => { try { window.sessionStorage.setItem(RETURN_TO_KEY, window.location.pathname + window.location.search); } catch { /* storage blocked: land on Home */ } };
    return <a className={`${size} inline-flex items-center gap-2 border border-white/20 bg-white font-bold text-stone-900 hover:bg-stone-100`} href="/auth/google" onClick={remember}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" /><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.4-4.7 7l7.6 5.9c4.4-4.1 6.8-10.1 6.8-17.4z" /><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" /></svg>
      Sign in with Google
    </a>;
  }
  if (provider === null && loading) return <button className={`${size} bg-gold-300 font-bold text-stone-950 opacity-60`} disabled>Sign in</button>;
  return <>
    <input className={`${compact ? "w-32 rounded-lg px-2 py-1" : "rounded-xl px-3 py-2 text-sm"} border border-white/10 bg-stone-950`} value={draft} placeholder="Display name" onChange={(event) => onDraft(event.target.value)} aria-label="User name" disabled={loading} />
    <button className={`${size} bg-gold-300 font-bold text-stone-950 disabled:opacity-60`} disabled={loading} onClick={onSignIn}>Sign in</button>
  </>;
}
