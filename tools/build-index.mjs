#!/usr/bin/env node
// Validates every quiz set and rebuilds data/index.json for each edition:
// Year 3 (repo root), Year 5 (year5/) and CISSP (cissp/). Strands and skills come from each edition.js.
// Usage: node tools/build-index.mjs            (all editions)
//        node tools/build-index.mjs year5      (one edition: ".", "year5" or "cissp")
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const EDITIONS = [".", "year5", "cissp"];
const TYPES = ["mc", "tap-sentence", "order", "short", "spell"];

const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : f.endsWith(".json") ? [p] : [];
});

function loadEdition(dir) {
  const src = readFileSync(join(repo, dir, "edition.js"), "utf8");
  return JSON.parse(src.slice(src.indexOf("{"), src.lastIndexOf("}") + 1));
}

let failed = false;

function build(dir) {
  const ed = loadEdition(dir);
  const dataDir = join(repo, dir, "data");
  const setsDir = join(dataDir, "sets");
  const STRANDS = Object.keys(ed.strands);
  const SKILLS = Object.keys(ed.skills);
  const errors = [];
  const sets = [];
  const ids = new Set();

  for (const file of walk(setsDir).sort()) {
    const rel = relative(dataDir, file).split("\\").join("/");
    const err = (m) => errors.push(`${rel}: ${m}`);
    let s;
    try { s = JSON.parse(readFileSync(file, "utf8")); } catch (e) { err("invalid JSON — " + e.message); continue; }

    if (!s.id) err("missing id");
    if (ids.has(s.id)) err(`duplicate set id ${s.id}`);
    ids.add(s.id);
    if (!STRANDS.includes(s.strand)) err(`strand must be one of ${STRANDS.join(", ")}`);
    if (!s.title) err("missing title");
    if (![1, 2, 3].includes(s.level)) err("level must be 1, 2 or 3");
    if (!Array.isArray(s.questions) || !s.questions.length) { err("no questions"); continue; }

    let sentenceCount = 0;
    if (s.passage) {
      if (!Array.isArray(s.passage.paragraphs)) err("passage.paragraphs must be an array of arrays of sentences");
      else sentenceCount = s.passage.paragraphs.reduce((n, p) => n + p.length, 0);
    }

    const qids = new Set();
    s.questions.forEach((q, n) => {
      const qe = (m) => err(`question ${n + 1} (${q.id || "no id"}): ${m}`);
      if (!q.id) qe("missing id");
      if (qids.has(q.id)) qe("duplicate question id");
      qids.add(q.id);
      if (!TYPES.includes(q.type)) qe(`type must be one of ${TYPES.join(", ")}`);
      if (!q.skill) qe("missing skill");
      else if (!SKILLS.includes(q.skill)) qe(`unknown skill ${q.skill} (add it to ${dir}/edition.js)`);
      if (!q.prompt) qe("missing prompt");
      switch (q.type) {
        case "mc":
          if (!Array.isArray(q.options) || q.options.length < 2) qe("needs 2+ options");
          else if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) qe("answer must be a valid option index");
          else if (new Set(q.options).size !== q.options.length) qe("duplicate options");
          break;
        case "tap-sentence":
          if (!s.passage) qe("tap-sentence needs a passage in the set");
          if (!Array.isArray(q.answer) || !q.answer.length) qe("answer must be a non-empty array of sentence indexes");
          else if (q.answer.some((i) => !Number.isInteger(i) || i < 0 || i >= sentenceCount)) qe(`sentence index out of range (0–${sentenceCount - 1})`);
          break;
        case "order":
          if (!Array.isArray(q.items) || q.items.length < 2) qe("needs 2+ items in the correct order");
          break;
        case "short":
          if (!Array.isArray(q.accept) || !q.accept.length) qe("needs accept: [answers]");
          break;
        case "spell":
          if (!q.word || !q.sentence) qe("needs word and sentence");
          else if (!q.sentence.toLowerCase().includes(q.word.toLowerCase())) qe("sentence should contain the word");
          break;
      }
    });

    sets.push({
      id: s.id, strand: s.strand, title: s.title, level: s.level,
      topic: s.topic || undefined, added: s.added || undefined,
      count: s.questions.length, file: rel,
    });
  }

  if (errors.length) {
    console.error(`✗ ${ed.id}: problems found:\n  ` + errors.join("\n  "));
    failed = true;
    return;
  }
  sets.sort((a, b) => STRANDS.indexOf(a.strand) - STRANDS.indexOf(b.strand) || a.level - b.level || a.id.localeCompare(b.id));
  writeFileSync(join(dataDir, "index.json"), JSON.stringify({ version: 1, generated: new Date().toISOString().slice(0, 10), sets }, null, 2) + "\n");
  const byStrand = STRANDS.map((k) => `${k}: ${sets.filter((s) => s.strand === k).length}`).join(", ");
  console.log(`✓ ${ed.id}: ${sets.length} sets, ${sets.reduce((n, s) => n + s.count, 0)} questions (${byStrand}). Wrote ${relative(repo, join(dataDir, "index.json")) || "data/index.json"}`);
}

const only = process.argv[2];
for (const dir of only ? [only] : EDITIONS) build(dir);
if (failed) process.exit(1);
