import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// Every supabase .rpc("name", { p_…: … }) call must match the SQL function's parameter names: PostgREST picks
// functions by name AND argument names, so a typo is a 404 at runtime that local (SQLite) tests never see.
const root = process.cwd();
const sql = readdirSync(join(root, "supabase/migrations")).sort().map((f) => readFileSync(join(root, "supabase/migrations", f), "utf8")).join("\n");
const functions = new Map<string, { all: string[]; required: string[] }>();
for (const m of sql.matchAll(/create\s+or\s+replace\s+function\s+quest_coder\.(\w+)\s*\(([\s\S]*?)\)\s*returns/gi)) {
  const params = m[2].split(",").map((p) => p.trim()).filter(Boolean);
  functions.set(m[1], { all: params.map((p) => p.split(/\s+/)[0]), required: params.filter((p) => !/\sdefault\s/i.test(p)).map((p) => p.split(/\s+/)[0]) });
}

function sources(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []);
}

test("supabase rpc calls use the SQL functions' parameter names", () => {
  let calls = 0;
  for (const file of [...sources("lib"), ...sources("app")]) {
    const src = readFileSync(join(root, file), "utf8");
    for (const m of src.matchAll(/\.rpc\(\s*"(\w+)"\s*,\s*\{([^}]*)\}/g)) {
      calls += 1;
      const fn = functions.get(m[1]);
      assert.ok(fn, `${file}: ${m[1]} is not defined in supabase/migrations`);
      const keys = [...m[2].matchAll(/(p_\w+)\s*:/g)].map((k) => k[1]);
      for (const k of keys) assert.ok(fn.all.includes(k), `${file}: ${m[1]} has no parameter ${k} (SQL: ${fn.all.join(", ")})`);
      for (const r of fn.required) assert.ok(keys.includes(r), `${file}: ${m[1]} call is missing ${r}`);
    }
  }
  assert.ok(calls >= 15, `found ${calls} rpc calls`);
});
