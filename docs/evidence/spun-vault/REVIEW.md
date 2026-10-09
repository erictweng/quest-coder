# Spun Vault — review findings and remediation

Implementation baseline: `f2382b63ee1017abf763d1b2624fc6cded297708`.
Approved phase: native implementation and review PR; no automatic merge or deployment.

## Independent review

The first read-only review found two P2 acceptance gaps:

1. Available party grades were dropped when playback was already watched or the fetched result had no animatable events. The live ending therefore lost the actual answer.
2. Editing a failed Submit restored the question but left the prior failing case hidden inside the stale-animation branch.

The first review found no grading/security blocker in its source scope. It independently ran the pure unit checks and all-four executable public verifier. It also identified a marker/value collision risk requiring browser geometry evidence.

Remediation:
- Always fetch the stored party result; separate its authoritative grade from playback eligibility using `partyResultPresentation`. Empty/watched timelines suppress animation only. Preserve zero and missing results and the existing once-key/reward adoption.
- Retain ResultSummary and CasesPanel below the shared question when the Vault's recorded replay becomes stale.
- Move marker lanes upward; the production browser test measures at least 2 px separation between `hi` and its chest value.

The follow-up read-only review found **no remaining concrete blocker in those two scoped fixes**, independently exercised helper/unit and public-verifier checks, and explicitly left browser/build evidence to the parent. It did not review a final commit SHA.

## Parent browser findings

- Reproduced the hidden failing-case bug on the pre-fix production build on **both desktop and phone**; both baseline tests failed on absent CasesPanel. The rebuilt regression retains the actual recorded failure after an edit without selecting another view.
- The Notebook's outer render condition still admitted only the older tutorial registry despite `questionCardFor` supporting Vault data. ProblemDetails now renders the central card lookup for any supported campaign; legacy prose/formal guarantees remain available beneath it.
- The fixed Notebook toggle intercepted a desktop Worked Done click. Reserved scroll space beneath the new worked controls; acceptance requires ordinary clicks, not forced clicks.
- Harness-only corrections: plain-card assertions include the existing heading prefix; finale test ID is `boss-finale`; existing case status is `wrong_answer`; an idle-save observation starts only after pending route/draft saves become quiet and still requires zero further PUTs.

Earlier failing logs/reports are historical checkpoints, not final acceptance. Consult README and final reports for release-head evidence and scope limits.
