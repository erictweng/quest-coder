import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PLAYGROUNDS, hasPlayground } from "../../components/playground";
import { styleguideEnabled } from "../../lib/styleguide";

export const metadata: Metadata = { title: "Playground preview · Quest Coder", robots: { index: false, follow: false } };
// Read the gate per request (like /styleguide: dev + Vercel preview only, 404 on production).
export const dynamic = "force-dynamic";

const NAMES: Record<string, string> = {
  "boss-pennywhistle-1": "1 · Two Sum",
  "lc-200-number-of-islands": "200 · Number of Islands",
  "boss-old-bramblehorn": "70 · Climbing Stairs"
};

type Search = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Dev-only review page for the problem playgrounds: `/playground-preview?id=<challengeId>&compact=1`. */
export default async function PlaygroundPreviewPage({ searchParams }: { searchParams: Promise<Search> }) {
  if (!styleguideEnabled()) notFound();
  const params = await searchParams;
  const id = first(params.id);
  const compact = first(params.compact) === "1";
  const ids = id && hasPlayground(id) ? [id] : Object.keys(PLAYGROUNDS);
  const href = (next: { id?: string; compact?: boolean }) => {
    const query = new URLSearchParams();
    if (next.id) query.set("id", next.id);
    if (next.compact) query.set("compact", "1");
    const text = query.toString();
    return text ? `/playground-preview?${text}` : "/playground-preview";
  };
  return (
    <div className="mq">
      <main className="mq-pg-preview">
        <h1 className="mb-2 text-2xl">Problem playgrounds · preview</h1>
        <nav className="mq-pg-preview__nav" aria-label="Playgrounds">
          <Link href={href({ compact })} aria-current={!id ? "page" : undefined}>
            All
          </Link>
          {Object.keys(PLAYGROUNDS).map((key) => (
            <Link key={key} href={href({ id: key, compact })} aria-current={key === id ? "page" : undefined}>
              {NAMES[key] ?? key}
            </Link>
          ))}
          <Link href={href({ id, compact: !compact })}>{compact ? "Full size" : "Compact (combat log)"}</Link>
        </nav>
        {ids.map((key) => {
          const Playground = PLAYGROUNDS[key];
          return (
            <section key={key} className="mq-pg-preview__item" aria-label={NAMES[key] ?? key}>
              <h2>
                {NAMES[key] ?? key} <small className="mq-pg-preview__id">({key})</small>
              </h2>
              <div className={`mq-pg-preview__frame${compact ? " is-compact" : ""}`}>
                <Playground compact={compact} />
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}
