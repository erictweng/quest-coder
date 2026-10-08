/** Opening-story projections, NOT a runner or a worked-example trace.
 * Each scene owns its starting state; seeking backwards never inherits a prior frame.
 * All motion is derived from StoryStrip's u and settles before its 0.9 still frame.
 * Values below are the approved public story examples (including requested z, not d).
 */
export type SceneItem = {
  key: string; kind: "card" | "mask" | "book" | "chest" | "bowl" | "boot" | "home" | "cursor" | "line" | "label";
  x: number; y: number; text: string; w?: number; h?: number;
  mark?: "cross" | "ring" | "underline"; detail?: string; x2?: number; y2?: number;
};
export type FestivalSceneState = {
  items: SceneItem[]; cursor: number | null; checked: number[]; end: boolean;
  count: number | null; book: Record<string, number>; result: string | null;
  position: [number, number] | null; scores: number[] | null;
};
const progress = (u: number) => Math.max(0, Math.min(1, (Number.isFinite(u) ? u : 0) / 0.8));
export function festivalSceneState(id: string, scene: number, u: number): FestivalSceneState | null {
  // Opening character hooks keep the approved art. Only the fixed guest row is
  // shared across the Duke's hook and the later instructional scenes.
  if (scene < 0 || !Number.isInteger(scene)) return null;
  const s: FestivalSceneState = { items: [], cursor: null, checked: [], end: false, count: null, book: {}, result: null, position: null, scores: null };
  const t = progress(u);
  const put = (key: string, kind: SceneItem["kind"], text: string, x: number, y: number, w = 60, h = 36, detail?: string) => {
    const item: SceneItem = { key, kind, text, x, y, w, h, ...(detail ? { detail } : {}) }; s.items.push(item); return item;
  };
  const label = (key: string, text: string, x = 190, y = 85) => put(key, "label", text, x, y);
  const line = (key: string, x: number, y: number, x2: number, y2: number) => s.items.push({ key, kind: "line", text: "", x, y, x2, y2 });
  const answer = (text: string, y = 231) => { s.result = text; put("answer", "card", text, 300, y, 220, 30, "RETURN"); };
  const end = (x = 525, y = 148) => { s.end = true; put("end", "card", "END", x, y, 38, 24); };
  const row = (text: string, kind: "card" | "mask" = "card", y = 117) => [...text].map((c, i) => put(`entry-${i}`, kind, c, 190 + i * Math.min(55, 320 / Math.max(1, text.length)), y, 34, 32, kind === "mask" ? String(i) : undefined));
  const scan = (entries: SceneItem[], moving: boolean, done = false) => {
    const n = entries.length, p = done ? n : moving ? Math.min(n, Math.floor(t * (n + 1))) : 0;
    s.cursor = p; s.checked = Array.from({ length: p }, (_, i) => i);
    const x = p < n ? entries[p].x : (entries[n - 1]?.x ?? 190) + 42;
    put("reading-cursor", "cursor", "", x, (entries[0]?.y ?? 117) - 14, 34, 8);
    if (p === n) end(x, (entries[0]?.y ?? 117) + 47);
    return p;
  };
  const book = (text: string, x = 350, y = 180) => put("tally-book", "book", text, x, y, 170, 42);
  const count = (n: number) => { s.count = n; put("counter", "card", String(n), 430, 187, 80, 30, "COUNT"); };

  if (id === "masq-how-many-dukes") {
    if (scene > 4) return null;
    label("row-label", "GUESTS · fixed positions");
    const guests = row("dadbd", "mask");
    if (scene === 1) guests.filter(g => g.text === "d").forEach(g => { g.mark = "ring"; g.y -= 5 * Math.sin(t * Math.PI); });
    if (scene >= 2) {
      put("requested-mask", "card", "z", 220, 187 - (scene === 2 ? 20 * (1 - t) : 0), 85, 30, "REQUEST");
      count(0);
      if (scene >= 3) {
        scan(guests, scene === 3, scene === 4);
        s.checked.forEach(i => { guests[i].mark = "cross"; });
        // Leave the COUNT heading clear on the narrow phone scene.
        const endMarker = s.items.find(item => item.key === "end");
        if (endMarker) endMarker.x = 525;
      }
      if (scene === 4) { answer("0"); put("closed-book", "book", "CLOSED", 185, 233, 95, 28); }
    }
    return s;
  }
  if (scene === 0) return null;
  if (id === "masq-tally-book") {
    if (scene > 4) return null;
    if (scene === 4) { book("CLOSED", 185, 211); alphabet(""); return s; }
    const guests = row("a", "mask"); label("strip", "FRESH GUEST STRIP");
    const written = scene > 2 || (scene === 2 && t >= 0.5);
    if (written) s.book = { a: 1 };
    book(written ? "a : 1" : "");
    if (scene === 2) {
      put("reading-cursor", "cursor", "", 190 + 170 * t, 168 + 7 * t, 24, 8);
      guests[0].mark = "underline";
    }
    if (scene === 3) { end(238); answer('{"a": 1}'); }
    return s;
  }
  function alphabet(marked: string) {
    [..."abcdefghijklmnopqrstuvwxyz"].forEach((c, i) => {
      const a = put(`alphabet-${c}`, "card", c, 185 + (i % 13) * 28, 105 + Math.floor(i / 13) * 45, 24, 30);
      if (marked.includes(c)) a.mark = "ring";
    });
  }
  if (id === "masq-every-letter") {
    if (scene > 4) return null;
    alphabet(scene >= 3 ? "cdelot" : scene === 2 ? "e" : "");
    label("strip", "leetcode", 190, 205);
    if (scene === 2) {
      [0, 1, 2].forEach(i => {
        const x = 365 + i * 55;
        line(`same-e-${i}`, x + 12, 194, x + 12 + (309 - x - 12) * t, 194 - 59 * t);
        put(`e-${i}`, "mask", "e", x, 195, 24, 25);
      });
    }
    if (scene === 3) answer("False");
    if (scene === 4) { put("filed-report", "book", "False · FILED", 190, 223, 160, 36); put("shortlist", "book", "", 385, 223, 140, 36, "NEW SHORTLIST"); }
    return s;
  }
  if (id === "masq-one-of-a-kind" || id === "boss-prize-originality") {
    if (scene > 4) return null;
    const boss = id === "boss-prize-originality", text = boss && scene < 4 ? "leetcode" : "aabb";
    const guests = row(text, "mask"); label("fresh", scene === 4 && boss ? "SEPARATE PUBLIC EXAMPLE" : "PUBLIC EXAMPLE · positions");
    if (scene >= 2) {
      const groups = boss && scene < 4 ? [[1, 2, 7]] : [[0, 1], [2, 3]];
      groups.forEach((group, n) => {
        group.forEach(i => { guests[i].mark = "ring"; });
        line(`pair-${n}`, guests[group[0]].x + 17, 173 + n * 8, guests[group[group.length - 1]].x + 17, 173 + n * 8);
      });
      if (!boss) { s.book = { a: 2, b: 2 }; book("a: 2    b: 2"); }
    }
    if (boss && scene === 3) { guests[0].mark = "underline"; line("position-to-answer", 207, 173, 300, 233); answer("integer: 0"); }
    if (boss && scene === 4) answer("integer: -1");
    if (!boss && scene === 3) answer("[]");
    if (!boss && scene === 4) {
      s.items = []; put("old-shortlist", "book", "[]", 190, 180, 120, 50, "ASIDE"); put("fresh-strip", "card", "FACE DOWN", 360, 117, 175, 35); label("chair", "CHAIR · STILL ROPED OFF", 310, 249);
    }
    return s;
  }
  if (id === "masq-mirror-spell") {
    if (scene > 4) return null;
    label("tray", "ORDERED TRAY →");
    put("word-0", "card", "def", 190, 110, 90, 36);
    put("word-1", "card", "ghi", 305, 110, 90, 36);
    put("door", "book", "SHUT", 455, 102, 70, 97, "DOOR");
    if (scene >= 2) {
      const second = scene >= 3;
      const front = put("mirror-front", "card", second ? "ghi" : "def", 190, 174, 90, 32); front.mark = "underline";
      const back = put("mirror-back", "card", second ? "ihg" : "fed", 305, 174, 90, 32); back.mark = "cross";
      line("reflection", 281, 190, 303, 190);
      if (second) { end(408, 150); answer('"" · empty string'); }
    }
    return s;
  }

  if (id.startsWith("wobble-") || id === "boss-home-yet") {
    if (id === "wobble-read-dance-card" || id === "wobble-so-many-lefts") {
      if (scene > 4) return null;
      const counting = id === "wobble-so-many-lefts", text = counting ? "UUDR" : scene >= 3 ? "URDL" : "";
      label("card-title", !counting && scene >= 3 ? "SEPARATE PUBLIC EXAMPLE" : "DANCE CARD");
      put("card-edge", "book", "", 180, 100, 330, 70);
      const letters = row(text);
      if (!text) label("blank", "BLANK · no letters", 218, 141);
      if (counting) {
        put("requested-letter", "card", "L", 205, 194, 85, 30, "REQUEST");
        if (scene >= 2) { scan(letters, scene === 2, scene > 2); s.checked.forEach(i => { letters[i].mark = "cross"; }); count(0); }
        if (scene >= 3) answer("0");
      } else if (scene === 2 || scene === 4) { answer(scene === 2 ? "0 steps" : "4 steps"); end(518, 125); }
      return s;
    }
    if (!["wobble-one-step", "wobble-whole-dance", "boss-home-yet"].includes(id) || scene > (id === "wobble-whole-dance" ? 5 : 4)) return null;
    const whole = id === "wobble-whole-dance", home = id === "boss-home-yet";
    const path = whole ? (scene >= 2 ? "RRUL" : "") : home ? "UD" : "R";
    label("path-label", whole && scene >= 2 ? "ANOTHER PUBLIC EXAMPLE" : "PUBLIC EXAMPLE");
    const letters = row(path, "card", 94);
    for (let i = 0; i < 6; i++) line(`grid-x-${i}`, 270 + i * 35, 155, 270 + i * 35, 245);
    for (let i = 0; i < 4; i++) line(`grid-y-${i}`, 255, 150 + i * 30, 463, 150 + i * 30);
    put("home", "home", "", 310, 210, 28, 24); label("origin", "(0,0)", 272, 264);
    label("axis-x", "x →", 485, 235); label("axis-y", "y ↑", 485, 172);
    let x = 0, y = 0;
    if (whole && scene === 3) {
      const p = scan(letters, true), points = [[0,0],[1,0],[2,0],[2,1],[1,1]];
      [x,y] = points[p];
      for (let i = 1; i <= p; i++) line(`footprint-${i}`, 324 + points[i-1][0]*35, 225-points[i-1][1]*30, 324+points[i][0]*35, 225-points[i][1]*30);
    } else if (whole && scene >= 4) { x = 1; y = 1; scan(letters, false, true); }
    else if (home && scene === 2) { y = t; letters[0].mark = "underline"; }
    else if (home && scene === 3) { y = 1-t; letters[1].mark = "underline"; if (t === 1) { end(307, 101); answer("True"); } }
    else if (!whole && !home && scene === 3) { x = t; letters[0].mark = "underline"; }
    else if (!whole && !home && scene === 4) x = 1;
    s.position = [x,y]; put("boot", "boot", "", 310+x*35, 204-y*30, 24, 24);
    if (whole && scene === 1) answer("(0, 0)");
    if (whole && scene === 4) answer("(1, 1)");
    if (!whole && !home && scene === 4) answer("(1, 0)");
    if (home && scene === 4) { end(307, 101); answer("True"); }
    if (whole && scene === 5) put("new-card", "card", "UNOPENED", 405, 246, 135, 27);
    return s;
  }

  if (id.startsWith("dragon-") || id === "boss-big-pick") {
    const wanted = id === "dragon-chests-wanted", single = id === "dragon-count-one-chest", biggest = id === "dragon-ooh-shiny", queue = id === "dragon-whole-queue", boss = id === "boss-big-pick";
    if ((!wanted && !single && !biggest && !queue && !boss) || scene > (wanted ? 3 : 4)) return null;
    if (wanted) {
      label("wanted", "CHESTS WANTED"); put("one-chest", "chest", "", 330, 114, 115, 60); put("claw", "cursor", "", 363, 95, 28, 10);
      if (scene === 2) { put("empty-tray", "book", "", 190, 191, 310, 38, "NOTHING SUPPLIED"); }
      if (scene === 3 && t >= 0.5) answer("1 chest");
      return s;
    }
    label("scope", biggest ? "READY-WRITTEN TOTALS" : scene === 4 && queue ? "SEPARATE PUBLIC EXAMPLE" : "THIS CHEST · each pouch once");
    const chest = (key: string, values: number[], x: number, y: number, width = 185) => {
      put(key, "chest", "", x, y, width, 68);
      values.forEach((v,i) => put(`${key}-pouch-${i}`, "card", String(v), x+14+i*43, y+20, 35, 31));
    };
    if (single) {
      chest("chest", scene >= 2 ? [7] : [], 190, 110);
      book(scene === 4 ? "7 coins" : "", 400, 126);
      if (scene === 3) { s.items.find(i => i.key === "chest")!.mark = "ring"; end(420, 194); }
      if (scene === 4) answer("7 coins");
    } else if (biggest) {
      const total = put("total", "card", "5", 205, 124, 85, 42, "COINS");
      book(scene === 4 ? "5 coins" : "", 350, 126); label("biggest", "BIGGEST AMOUNT", 365, 113);
      if (scene === 2) scan([total], true);
      if (scene === 3) line("amount-to-slate", 290, 145, 350, 145);
      if (scene === 4) { label("crown", "♛", 413, 98); answer("5 coins"); }
    } else if (queue) {
      if (scene === 4) { chest("front", [5], 185, 105, 145); chest("rear", [1,1,1], 355, 105); answer("[5, 3]"); end(500, 191); }
      else { chest("chest", [3,0,4], 190, 105); book(scene === 3 ? "[7]" : "", 400, 128); if (scene === 2) s.items.find(i => i.key === "chest")!.mark = "ring"; if (scene === 3) answer("[7]"); if (scene === 1) put("programme", "book", "PROGRAMME", 215, 211-30*t, 130, 35); }
    } else {
      if (scene === 1 || scene === 4) { chest("front", [1,2,3], 180, 108, 172); chest("rear", [3,2,1], 370, 108, 172); put("empty-space", "chest", "EMPTY", 245, 206, 145, 55); if (scene === 4) end(505, 218); }
      if (scene === 2) { chest("front", [1,2,3], 185, 105); book("", 185, 212); label("this-chest", "THIS CHEST", 190, 199); put("biggest-slate", "book", "", 385, 212, 155, 42); label("biggest", "BIGGEST SO FAR", 383, 199); line("compare", 359, 228, 381, 228); }
      if (scene === 3) { chest("front", [1,2,3], 180, 108, 172); chest("rear", [3,2,1], 370, 108, 172); label("total-0", "6 coins", 224, 204); label("total-1", "6 coins", 412, 204); answer("6 coins"); }
    }
    return s;
  }

  if (id.startsWith("joust-") || id === "boss-grand-tournament") {
    if (scene > (id === "boss-grand-tournament" ? 5 : 4)) return null;
    const scores = (values: number[], y = 144) => {
      s.scores = values;
      put("score-rail", "book", values.length ? "" : "[]", 185, y-10, 345, 56, "OLDEST → NEWEST");
      return values.map((v,i) => put(`score-${i}`, "card", String(v), 200+i*70, y, 50, 32));
    };
    if (id === "joust-read-the-shout") {
      label("text-holder", "ONE SCORE · text → integer");
      put("text", "card", scene === 4 ? '"30"' : scene >= 2 ? '"-2"' : "", 195, 121, 120, 42, "TEXT");
      if (scene >= 3) { line("convert", 320, 142, 395, 142); put("integer", "card", scene === 4 ? "30" : "-2", 400, 121, 120, 42, "INTEGER"); if (scene === 4) s.items.filter(i => i.kind === "card").forEach(i => { i.mark = "ring"; }); }
    } else if (id === "joust-write-it-down") {
      label("list", scene === 4 ? "SEPARATE QUIET PUBLIC CASE" : "LIST OF TEXT");
      const values = scene === 4 ? [] : ['"3"','"-1"','"10"'];
      values.forEach((v,i) => put(`shout-${i}`, "card", v, 200+i*70, 99, 50, 32));
      if (!values.length) put("input", "card", "[]", 200, 99, 90, 32, "INPUT");
      if (scene >= 2) { const r = scores(scene === 4 ? [] : [3,-1,10], 174); r.forEach((a,i) => line(`convert-${i}`, 225+i*70, 132, a.x+25, 174)); }
      else put("blank-rail", "book", "", 185, 164, 345, 55, "ANSWER");
      if (scene === 3) {
        s.items.find(i => i.key === "score-rail")!.w = 230;
        put("royal-scroll", "book", "", 433, 102, 108, 138);
        [10,-1,3].forEach((v,i) => put(`scroll-line-${i}`, "card", String(v), 453, 111+i*43, 65, 28));
        label("newest", "NEWEST ↑", 435, 91); label("oldest", "OLDEST ↓", 435, 259);
        line("newest-link", 390, 185, 451, 125);
      }
    } else if (id === "joust-doesnt-count") {
      const removed = scene > 3 || (scene === 3 && t >= 0.5);
      const entries = scores(removed ? [] : [7]);
      if (scene === 2) { entries[0].mark = "cross"; label("stop", "STOP · only newest", 250, 229); }
      if (scene === 3) put("discarded", "card", "7", 200+205*t, 144+81*t*t, 50, 32, "DISCARD");
      if (removed) { s.result = "[]"; label("empty", "RETURN [] · empty list", 192, 234); }
    } else if (id === "joust-crowd-goes-wild" || id === "joust-combo") {
      const combo = id === "joust-combo", base = combo ? [5,2] : [3], added = combo ? 7 : 6;
      const appended = scene === 4 || (scene === 3 && t >= 0.5);
      const entries = scores(appended ? [...base, added] : base);
      if (scene === 1) entries[entries.length-1].mark = "underline";
      if (scene === 2) {
        const newest = put("read-newest", "card", String(base[base.length-1]), 320, 215, 70, 32, "READ");
        line("read-link", entries[base.length-1].x+25, 178, newest.x, 215);
        if (combo && t >= 0.5) put("read-previous", "card", "5", 425, 215, 70, 32, "READ");
        s.cursor = combo && t >= 0.5 ? 0 : base.length-1;
        entries[s.cursor].mark = "underline";
      }
      if (scene === 3) {
        label("arithmetic", combo ? "2 + 5 = 7" : "3 × 2 = 6", 310, 100);
        put("read-newest", "card", String(base[base.length-1]), 320, 215, 70, 32, "SAVED");
        if (combo) put("read-previous", "card", "5", 425, 215, 70, 32, "SAVED");
        if (appended) entries[entries.length-1].mark = "underline";
      }
      if (scene === 4) answer(combo ? "[5, 2, 7]" : "[3, 6]");
    } else if (id === "boss-grand-tournament") {
      if (scene === 1 || scene === 4) {
        row("52CD+", "card", 115); label("calls", "FRESH CALLS →");
        if (scene === 1) scores([], 196);
        else { answer("Total: 30"); end(495, 162); }
      } else if (scene === 2 || scene === 3) {
        label("rules", "RULE DIAGRAM · not a run");
        if (scene === 2) {
          put("number-rule", "card", "number", 190, 111, 94, 34);
          line("write-arrow", 288, 128, 378, 128);
          put("new-line", "book", "new line", 390, 111, 150, 34);
          put("cancel-rule", "card", "C", 190, 193, 94, 34);
          line("cancel-arrow", 288, 210, 378, 210);
          put("cancel-source", "book", "newest", 390, 193, 150, 34).mark = "cross";
        } else {
          put("double-rule", "card", "D", 190, 109, 36, 34);
          put("double-source", "book", "newest", 240, 109, 106, 34).mark = "ring";
          line("double-arrow", 293, 151, 293, 211); label("double", "× 2", 303, 185);
          put("double-new", "book", "new line", 240, 218, 106, 30);
          put("pair-rule", "card", "+", 370, 109, 36, 34);
          put("pair-source-0", "book", "newest", 425, 109, 115, 34).mark = "ring";
          put("pair-source-1", "book", "previous", 425, 159, 115, 34).mark = "ring";
          line("sum-arrow", 482, 201, 482, 211);
          put("pair-new", "book", "new line", 425, 218, 115, 30);
        }
        label("orientation", "SCROLL TOP = LIST END", 250, 269);
      } else { put("question", "book", "YOUR TURN", 195, 134, 170, 80); put("silent-bell", "card", "SILENT BELL", 397, 189, 135, 36); }
    } else return null;
    return s;
  }

  if (id.startsWith("goblin-") || id === "boss-shrinking-spell") {
    if (scene > (id === "boss-shrinking-spell" ? 5 : 4)) return null;
    const digits = (text: string, y = 120, name = "original") => {
      label(`${name}-label`, name.toUpperCase(), 190, y-14);
      return [...text].map((c,i) => put(`${name}-${i}`, "card", c, 200+i*55, y, 40, 34));
    };
    if (id === "goblin-peek-last-coin") {
      const d = digits(scene >= 2 ? "7" : "");
      if (scene === 1) { put("practice-label", "card", "", 200, 120, 95, 42); put("magnifier", "cursor", "", 224, 170, 45, 10); }
      if (scene >= 2 && scene <= 3) { d[0].mark = scene === 3 ? "ring" : "underline"; put("magnifier", "cursor", "", 203, 164, 35, 8); }
      if (scene === 3) answer("7");
      if (scene === 4) { s.items = []; book("YOUR TURN"); label("no-payment", "ONE PEEK · NO PAYMENT"); }
    } else if (id === "goblin-snip") {
      digits("7");
      const cut = scene >= 3 || (scene === 2 && t >= 0.5);
      if (scene < 4) { put("copy-space", "book", "", 185, 185, 150, 55, "WORKING COPY"); if (!cut && scene !== 2) digits("7", 195, "copy"); }
      if (scene === 2) put("offcut", "card", "7", 200+260*t, 195+20*t*t, 40, 34, "OFFCUT");
      if (scene === 3) { put("offcut", "card", "7", 460, 197, 40, 34, "OFFCUT"); answer("0"); }
      if (scene === 4) label("once", "ONCE · claw resting", 260, 205);
    } else if (id === "goblin-digit-stew") {
      if (scene >= 2) digits(scene === 2 ? "0" : "38");
      put("total-bowl", "bowl", scene === 1 ? "" : scene === 2 ? "0" : "11", 391, 158, 115, 60, "TOTAL · ONE PASS");
      if (scene >= 3) label("sum", "3 + 8", 227, 200);
      if (scene === 4) { const bowl = s.items.find(i => i.key === "total-bowl")!; bowl.x += 15*Math.sin(t*Math.PI); label("stop", "ONE PASS", 390, 245); }
    } else if (id === "goblin-tax-form") {
      if (scene >= 2) digits("7", 107);
      put("product", "book", scene >= 2 ? "7" : "", 190, 167, 145, 42, "MULTIPLY DIGITS");
      put("sum", "book", scene >= 2 ? "7" : "", 384, 167, 145, 42, "ADD DIGITS");
      line("product-link", 270, 211, 333, 238); line("sum-link", 452, 211, 427, 238);
      if (scene >= 2) answer("7 − 7 = 0"); else put("difference", "card", "product − sum", 288, 233, 235, 30);
      if (scene === 3) label("all-digits", "ALL DIGITS · repeats + zeros", 244, 143);
      if (scene === 4) {
        s.items.find(i => i.key === "answer")!.mark = "ring";
        if (t >= 0.5) s.items = s.items.filter(i => !["product", "sum", "product-link", "sum-link"].includes(i.key));
      }
    } else if (id === "goblin-digits-divide") {
      if (scene === 1) {
        digits("7", 113); digits("7", 185, "copy");
        put("group-of-seven", "book", "", 355, 98, 140, 78, "ONE GROUP OF 7");
        for (let i=0;i<7;i++) put(`dot-${i}`, "card", "•", 365+(i%4)*30, 107+Math.floor(i/4)*32, 25, 25);
        put("leftover-tray", "book", "empty", 330, 188, 85, 32, "REMAINDER"); count(1);
      } else {
        const d = digits("121", 118); d[0].mark = "ring"; d[2].mark = "ring";
        if (scene === 2) digits("121", 195, "copy");
        if (scene === 3) { d[1].mark = "underline"; line("original-test", 280, 158, 436, 191); put("remainder", "card", "1", 441, 191, 65, 35, "REMAINDER"); }
        if (scene === 4) { d[1].mark = "cross"; count(2); label("done", "ALL POSITIONS CHECKED", 200, 246); }
      }
    } else if (id === "boss-shrinking-spell") {
      if (scene <= 2) {
        put("number", "card", scene === 2 ? "two digits" : "digits", 190 + (scene === 2 ? 25*t : 0), 119, 135, 38);
        put("bowl", "bowl", "", 390, 174, 125, 60, "FRESH BOWL");
        line("sum-digits", 330, 144, 398, 190); line("repeat", 389, 230, 267, 168);
        put("one-digit-display", "card", "one digit", 380, 96, 142, 38);
      } else if (scene === 3) { digits("0"); answer("0"); label("no-rounds", "NO ROUNDS · ladle resting", 235, 192); }
      else if (scene === 4) {
        label("separate", "SEPARATE PUBLIC EXAMPLE");
        ["38","11","2"].forEach((n,i) => put(`round-${i}`, "card", n, 190+i*125, 125, 80, 42));
        line("round-arrow-0", 274, 145, 310, 145); line("round-arrow-1", 399, 145, 435, 145);
        label("sum-0", "8 + 3", 257, 198); label("sum-1", "1 + 1", 383, 198); answer("2");
      } else { book("FRESH INPUT", 190, 153); put("output", "card", "final digit", 395, 178, 130, 38); }
    } else return null;
    return s;
  }
  return null;
}
