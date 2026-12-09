# Quiz Quest: project brief

A tablet-friendly web app for practice quizzes, in three editions that share one app shell:

| Edition | Folder | URL path | Strands |
|---|---|---|---|
| Year 3 NAPLAN-style | repo root | `/` (`/year3/` redirects here) | reading, conventions, numeracy + Times Tables |
| Year 5 NAPLAN-style | `year5/` | `/year5/` | reading, conventions, numeracy + Times Tables |
| CISSP Cryptography (adults) | `cissp/` | `/cissp/` | fundamentals, pki, attacks, scenarios |
 Plain HTML/CSS/JS with **no build step, no backend and no logins**. It is hosted on GitHub Pages and can be installed to the home screen (PWA, works offline).

## Principles
- **Supplement, not replacement.** Use it alongside reading real books. The app is for getting used to the test format and for practising conventions, spelling and numeracy.
- **Privacy.** The repo is public. Never put any real person's name, school or personal details in code, data, commit messages or pull requests. The app asks for a player name on first launch and stores it in `localStorage` only.
- **Players read the questions themselves.** There is deliberately no read-aloud button for questions. The only speech is spelling dictation and single glossary words.
- **Keep it simple.** Vanilla JS, a single `app.js`. Don't add frameworks, bundlers or tracking.

## Layout
```
app.js, styles.css, icons/       shared app shell (hash router: #/, #/strand/:s, #/quiz/:id, #/tables, #/tables/:n, #/tables/play/:n|mix, #/parent, #/progress)
edition.js                       Year 3 edition config (window.QQ_EDITION): strands, skills, wording, storage key, tables/gate on/off
index.html, sw.js, manifest.webmanifest   Year 3 page, offline cache and PWA manifest
data/index.json                  GENERATED. Don't edit by hand
data/sets/<strand>/*.json        one file per quiz
year5/, cissp/                   same files per edition (index.html, edition.js, sw.js, manifest.webmanifest, data/); they load ../app.js and ../styles.css
tools/build-index.mjs            validates all sets + rebuilds every edition's data/index.json
```
- Each edition has its own `storeKey`, so progress is kept separately. Year 3 keeps `quizquest.v1` so existing progress is untouched.
- Each `sw.js` uses its own cache prefix and only clears its own old caches. **When `app.js` or `styles.css` changes, bump VERSION in all three `sw.js` files.**
- A question's `skill` must be listed in that edition's `edition.js` (the build fails otherwise).

## Adding a weekly batch
1. Add new files under the edition's `data/sets/<strand>/` (Year 3: `data/sets/…`, Year 5: `year5/data/sets/…`, CISSP: `cissp/data/sets/fundamentals|pki|attacks|scenarios/`). Use a new unique `id` (e.g. `r-004`) and set `added` to today's date. The newest date gets a "New" badge.
2. Run `node tools/build-index.mjs` (all editions) or `node tools/build-index.mjs year5`. It fails loudly on bad data.
3. Open a pull request (main is protected). Once merged, Pages redeploys and devices pick up new sets next time they are online.

## Set format
```json
{
  "id": "r-004", "strand": "reading", "title": "…", "topic": "…", "level": 1,
  "added": "YYYY-MM-DD",
  "passage": {                       // reading sets only
    "title": "…", "type": "Narrative",
    "paragraphs": [["Sentence one.", "Sentence two."], ["Next paragraph."]],
    "glossary": { "word": "kid-friendly meaning" }   // tap-to-hear-and-explain words
  },
  "questions": [ … ]
}
```
Levels: 1 = on-level (easier), 2 = core, 3 = stretch. Set ids: Year 3 `r-001`, Year 5 `y5-r-001`, CISSP `cr-f-001` / `cr-p-` / `cr-a-` / `cr-s-`.

Question fields common to all types: `id`, `type`, `skill`, `prompt` (HTML allowed), optional `hint`, `stem` (sentence shown under the prompt; `___` renders as a blank), `figure` (inline SVG; use single quotes for attributes), `explain` (shown after answering).

| type | extra fields | notes |
|---|---|---|
| `mc` | `options[]`, `answer` (index) | options are shuffled unless `"shuffle": false` |
| `tap-sentence` | `answer: [sentenceIndex, …]` | index counts sentences across the whole passage from 0. Any listed index is accepted |
| `order` | `items[]` in the CORRECT order | shown shuffled; child taps in order |
| `short` | `accept[]`, optional `prefix`, `suffix`, `exact` | case and trailing full stop are ignored unless `exact: true`; all-numeric accepts show a number keypad |
| `spell` | `word`, `sentence` | read aloud by the device (word, sentence, word) |

Skills (used for the progress page) are defined per edition in `edition.js`. NAPLAN editions: `reading.literal|inference|vocab|sequence|purpose|evidence|language`, `conv.spelling|punctuation|grammar`, `num.number|operations|fractions|money|measure|geometry|patterns|data|problem` (Year 5 adds `num.decimals|algebra`). CISSP: `crypto.symmetric|asymmetric|hashing|services|pki|signatures|keymgmt|attacks|applied|quantum|governance`.

## Writing good questions
- Reading sets should test understanding, not just finding words. Include plenty of **"tap the sentence that gave you the clue"** (`tap-sentence`, skill `reading.evidence`) and inference questions.
- Gloss unfamiliar words in `glossary`. Keep sentences clear, and use full stops properly (the passage has a "show full stops" toggle).
- Use broad, kid-friendly topics: sport, space, robots, animals, building, festivals from different cultures, family and school life. No copyrighted characters.
- Each set should have 8–12 questions and a short explanation for every answer.

## CISSP edition
- Scope is cryptography only (CISSP Domain 3). No times tables and no grown-ups gate on the Progress page.
- Write "best answer" questions with plausible distractors, and explain why the right answer is best. Scenario sets should reward the manager's view (risk, policy, process) as well as technical accuracy.
- Unofficial: never copy or paraphrase real exam questions.

## Times Tables (cricket)
A separate practice area for the 1× to 12× tables, built into `app.js` (no data files). Each answer is a ball: fast right answers score 6 (≤3s) or 4 (≤5s), slower ones 2 or 1, and a wrong answer is a wicket that shows the correct fact. A table innings is 12 balls (each fact once); about 30% are missing-number (`7 × ? = 56`) or division (`56 ÷ 7`) with 2s extra time.
- Ladder order is `TT_ORDER` (1, 2, 10, 5, 11, 3, 4, 9, 6, 8, 7, 12). The first 3 are open; 2 stars (10/12 right) on a table unlocks the next.
- Spaced repetition: each fact (7×8 and 8×7 are one fact) has a Leitner box 0–5 in `state.tables.facts`. Fast right answers move it up (box 3+ needs two different days), wrong answers reset it to 0. "Mixed innings" (18 balls) picks due and wrong facts first.
- The 12×12 grid shows each fact as mastered (box 3+), learning, needs practice or not tried. It's also on the Grown-ups page.

## Testing
`python3 -m http.server 8000` and open http://localhost:8000, http://localhost:8000/year5/ and http://localhost:8000/cissp/. Check at tablet size (e.g. 820×1180 portrait, 1180×820 landscape).

## Possible next steps (not built yet)
- Timed "test mode" (no feedback until the end, like the real test)
- Mixed review quiz drawn from the questions the player got wrong
- Sync progress between devices (would need a backend; keep it optional)
