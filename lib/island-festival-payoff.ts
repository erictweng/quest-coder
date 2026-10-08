import { teachingSuccess, teachingValue, type TeachingValue, type TutorialWorkflow, type TeachingSubmit } from "./tutorial-workflow.ts";

/** Player-facing transitions, projected from approved story directions, not raw mockup review instructions. */
export const FESTIVAL_HANDOFFS: Record<string, string> = {
  "dragon-chests-wanted": "Marigold opens a practice chest. ‘Now help with these pouches—I’ve only eight claws.’",
  "dragon-count-one-chest": "Marigold brings out fresh total cards. ‘Which number is biggest?’",
  "dragon-ooh-shiny": "Marigold sets the cards aside and waves over a fresh queue of chests. ‘A total for every chest, in queue order.’",
  "dragon-whole-queue": "Marigold studies the queue. ‘Now for my Big Pick.’",
  "boss-big-pick": "The festival programme points to Wobblesworth’s lane. Grizzle’s stall is an optional detour; the village can wait for that visit.",
  "wobble-read-dance-card": "Wobblesworth unrolls a fresh card. ‘How many lefts this time?’",
  "wobble-so-many-lefts": "‘Enough counting. Let’s account for one step on the map.’",
  "wobble-one-step": "‘Ah. The rest of the dance!’ Wobblesworth takes a fresh card for a new journey.",
  "wobble-whole-dance": "‘One last check: after the whole card, am I home?’",
  "boss-home-yet": "From where he stands, Wobblesworth offers an invitation to Lady Featherwhistle’s afternoon preparations.",
  "masq-mirror-spell": "Lady Featherwhistle turns to the guest masks. ‘A different duty: count one requested kind.’",
  "masq-how-many-dukes": "‘Now a tally for every kind of mask.’ Lady Featherwhistle opens a fresh guest list.",
  "masq-tally-book": "Lady Featherwhistle brings out the alphabet board for a separate attendance check.",
  "masq-every-letter": "‘Report received. Now for originality, not attendance.’",
  "masq-one-of-a-kind": "‘Next, find the first eligible guest in a fresh line.’",
  "boss-prize-originality": "Afternoon preparations are settled. The programme leads to Herald Pip’s sunset tournament desk.",
  "joust-read-the-shout": "Pip sets out a fresh scroll. ‘Write this score down.’",
  "joust-write-it-down": "Pip brings out a fresh score record for the next duty. ‘That last one doesn’t count.’",
  "joust-doesnt-count": "The crowd calls again. Pip keeps the surviving scores ready.",
  "joust-crowd-goes-wild": "Dame Pokesalot arrives. ‘Two hits in one pass!’",
  "joust-combo": "Pip opens a fresh tournament record. ‘Now keep the whole day’s score.’",
  "boss-grand-tournament": "Bertram rings the closing bell. ‘Splendid. Everyone may stop shouting numbers.’ The festival is resolved; your companions are waiting at the dock.",
  "goblin-peek-last-coin": "Grizzle raises the other claw. ‘Now for a snip.’",
  "goblin-snip": "‘Two working claws. Now let’s make stew.’",
  "goblin-digit-stew": "‘Lovely. Now the paperwork. My favourite flavour.’",
  "goblin-tax-form": "‘Which digits are loyal to the whole number? Keep the original safe.’",
  "goblin-digits-divide": "Grizzle brings out a fresh number for his shrinking spell.",
  "boss-shrinking-spell": "Grizzle waves you back toward the festival. This stall remains an optional visit."
};
export function festivalPayoff(lesson: TutorialWorkflow | undefined, result: TeachingSubmit | null | undefined): string | undefined {
  const checked = teachingSuccess(lesson, result);
  if (!checked || !lesson || !FESTIVAL_HANDOFFS[lesson.id]) return checked;
  const actual = result?.replay?.actual;
  const returned = actual === undefined ? "" : `Returned ${teachingValue(actual as TeachingValue)}. `;
  let payoff = lesson.success;
  // Legacy teaching copy also contains authoring directions; only player-facing prose crosses this boundary.
  const clean: Record<string,string> = {
    "dragon-whole-queue": "‘No borrowed coins. Good.’ Every chest has its own total.",
    "boss-big-pick": "‘Ooh. Now we’re talking.’ Marigold accepts the offering; Puddlewick gets a quiet year.",
    "goblin-peek-last-coin": "‘A proper peek. Now for the other claw.’",
    "masq-tally-book": "‘Every mask accounted for.’",
    "masq-every-letter": actual === false ? "The attendance report is complete. A letter is missing; the spell remains uncast." : "The attendance report is complete. Every letter is present.",
    "masq-one-of-a-kind": Array.isArray(actual) && actual.length === 0 ? "There are no one-of-a-kind masks in this list." : "‘The shortlist is ready.’"
  };
  payoff = clean[lesson.id] ?? payoff;
  if (lesson.id === "boss-home-yet") payoff += actual === true ? " ‘Home! At last.’" : " Wobblesworth remains away from home; the answer is still a correct report.";
  if (lesson.id === "boss-prize-originality") payoff += actual === -1 ? " No original masks qualify; no prize is awarded." : ` Guest ${teachingValue(actual as TeachingValue)} receives the prize.`;
  if (lesson.id === "masq-mirror-spell" && actual === "") payoff = "The empty password returns an empty answer. The mirror remains closed; no password has been invented.";
  return `${returned}${payoff} ${FESTIVAL_HANDOFFS[lesson.id]}`;
}
