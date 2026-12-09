# Quiz Quest

Practice quizzes that work on tablets, phones and laptops, in three editions:

- **Year 3 NAPLAN-style**: https://manniethewall.github.io/naplan-practice/
- **Year 5 NAPLAN-style**: https://manniethewall.github.io/naplan-practice/year5/
- **CISSP Cryptography** (for grown-ups): https://manniethewall.github.io/naplan-practice/cissp/

Each edition keeps its own progress and can be installed to the home screen separately.

- Works offline after the first visit. Add it to the home screen: **Share → Add to Home Screen** on iPad, or **⋮ → Install app** on Android/Chrome.
- Question types: multiple choice, tap-the-sentence (find the evidence in the text), put in order, typed answers, and spelling read aloud.
- **Times Tables Cricket**: learn the 1× to 12× tables. Fast answers score 4s and 6s, wrong answers are wickets, tricky facts come back more often, and a 12×12 grid turns green as facts are mastered.
- Tap a blue word in a reading passage to hear it and see what it means. "Show full stops" highlights where each sentence ends.
- **Grown-ups** (top right, behind a times-tables question) shows accuracy by skill, recent quizzes, and lets you download or reset progress.
- Progress is stored only on the device. No accounts, no tracking.

## Run locally
```
python3 -m http.server 8000
```
Then open http://localhost:8000.

## Add quizzes
Add a JSON file under the edition's `data/sets/…` (root for Year 3, `year5/` or `cissp/`), then run `node tools/build-index.mjs`. See [CLAUDE.md](CLAUDE.md) for the format.

Practice material only. Not affiliated with ACARA or NAPLAN, or with ISC2.

## Licence
Code: [MIT](LICENSE). Quiz content in `data/`: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). You're welcome to fork it and adapt it for your own family or class.

Questions are written with AI help and reviewed before publishing, but mistakes can happen. If you find one, please open an issue.
