/* Quiz Quest — NAPLAN-style practice. Plain JS, no build step.
 * Data lives in data/index.json + data/sets/**.json (see CLAUDE.md for the format).
 * Progress is stored only on this device (localStorage).
 */
(() => {
  "use strict";

  const STORE_KEY = "quizquest.v1";
  // Where "report a mistake" goes. Change this if the repo moves.
  const REPORT_URL = "https://github.com/MannieTheWall/naplan-practice/issues/new";
  const STRANDS = {
    reading: { label: "Reading", emoji: "📖", blurb: "Read a story or article, then find the clues." },
    conventions: { label: "Spelling & Grammar", emoji: "✏️", blurb: "Spelling, punctuation and grammar." },
    numeracy: { label: "Numbers & Maths", emoji: "🔢", blurb: "Number, measuring, shapes and problems." },
  };
  const SKILLS = {
    "reading.literal": "Finding facts in the text",
    "reading.inference": "Working out clues (inference)",
    "reading.vocab": "Word meanings",
    "reading.sequence": "Order of events",
    "reading.purpose": "Author's purpose",
    "reading.evidence": "Finding the clue sentence",
    "conv.spelling": "Spelling",
    "conv.punctuation": "Punctuation",
    "conv.grammar": "Grammar",
    "num.number": "Number & place value",
    "num.operations": "Adding, subtracting, times, sharing",
    "num.fractions": "Fractions",
    "num.money": "Money",
    "num.measure": "Measuring & time",
    "num.geometry": "Shapes & position",
    "num.patterns": "Patterns",
    "num.data": "Graphs & chance",
    "num.problem": "Word problems",
  };
  const skillLabel = (s) => SKILLS[s] || s;

  const $app = document.getElementById("app");
  const $popup = document.getElementById("popup");

  // ---------- storage ----------
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return { player: null, attempts: [], sessions: [], settings: { showStops: false } };
  }
  let state = load();
  state.settings = state.settings || { showStops: false };
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
  }

  // ---------- helpers ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const norm = (s) => String(s ?? "").trim().replace(/\s+/g, " ").replace(/[.!]$/, "").toLowerCase();
  const starsFor = (pct) => (pct >= 0.9 ? 3 : pct >= 0.7 ? 2 : pct >= 0.4 ? 1 : 0);
  const starStr = (n, max = 3) => "★".repeat(n) + "☆".repeat(max - n);

  function popup(html, ms = 4000) {
    $popup.innerHTML = html;
    $popup.hidden = false;
    clearTimeout(popup._t);
    popup._t = setTimeout(() => { $popup.hidden = true; }, ms);
  }
  $popup.addEventListener("click", () => { $popup.hidden = true; });

  // ---------- speech ----------
  let voice = null;
  function pickVoice() {
    if (!("speechSynthesis" in window)) return;
    const vs = speechSynthesis.getVoices();
    voice = vs.find((v) => /en-AU/i.test(v.lang)) || vs.find((v) => /en-GB/i.test(v.lang)) || vs.find((v) => /^en/i.test(v.lang)) || null;
  }
  if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  function speak(parts) {
    if (!("speechSynthesis" in window)) { popup("Sorry, this device can't read aloud."); return; }
    speechSynthesis.cancel();
    (Array.isArray(parts) ? parts : [parts]).forEach((t) => {
      const u = new SpeechSynthesisUtterance(t);
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang : "en-AU";
      u.rate = 0.85;
      speechSynthesis.speak(u);
    });
  }
  const plain = (html) => { const d = document.createElement("div"); d.innerHTML = html; return d.textContent; };

  // ---------- data ----------
  let INDEX = null;
  const setCache = {};
  async function getIndex() {
    if (INDEX) return INDEX;
    const r = await fetch("data/index.json", { cache: "no-cache" });
    INDEX = await r.json();
    // Warm the offline cache in the background.
    INDEX.sets.forEach((s) => fetch("data/" + s.file).catch(() => {}));
    return INDEX;
  }
  async function getSet(id) {
    if (setCache[id]) return setCache[id];
    const idx = await getIndex();
    const meta = idx.sets.find((s) => s.id === id);
    if (!meta) throw new Error("Quiz not found: " + id);
    const r = await fetch("data/" + meta.file);
    const data = await r.json();
    setCache[id] = { ...meta, ...data };
    return setCache[id];
  }
  function bestFor(setId) {
    const ss = state.sessions.filter((s) => s.set === setId);
    if (!ss.length) return null;
    return ss.reduce((b, s) => (s.score / s.total > b.score / b.total ? s : b));
  }

  // ---------- router ----------
  const routes = [
    [/^#\/?$/, viewHome],
    [/^#\/strand\/(\w+)$/, viewStrand],
    [/^#\/quiz\/([\w-]+)$/, viewQuiz],
    [/^#\/parent$/, viewParentGate],
    [/^#\/progress$/, viewProgress],
    [/^#\/about$/, viewAbout],
    [/^#\/tables$/, viewTables],
    [/^#\/tables\/(\d+)$/, viewTableLearn],
    [/^#\/tables\/play\/(\d+|mix)$/, viewTablePlay],
  ];
  let parentUnlocked = false;
  async function route() {
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    $popup.hidden = true;
    const h = location.hash || "#/";
    if (!state.player && !/^#\/(parent|progress|about)/.test(h)) return viewWelcome();
    for (const [re, fn] of routes) {
      const m = h.match(re);
      if (m) {
        try { await fn(...m.slice(1)); } catch (e) { $app.innerHTML = `<div class="panel"><h2>Oops</h2><p>${esc(e.message)}</p><a class="btn" href="#/">Home</a></div>`; }
        window.scrollTo(0, 0);
        return;
      }
    }
    location.hash = "#/";
  }
  window.addEventListener("hashchange", route);

  // ---------- views ----------
  function viewWelcome() {
    $app.innerHTML = `
      <div class="welcome">
        <div style="font-size:56px">👋</div>
        <h1>Welcome to Quiz Quest!</h1>
        <p class="tagline">Year 3 NAPLAN-style practice</p>
        <p class="sub">What's your name?</p>
        <form id="nameForm">
          <input class="text-input" id="nameInput" autocomplete="off" autocapitalize="words" maxlength="24" placeholder="Type your name" required>
          <div class="actions" style="justify-content:center"><button class="btn" type="submit">Let's go!</button></div>
        </form>
        <p class="muted" style="font-size:14px;margin-top:18px">Your name stays on this device only. <a href="#/about">About &amp; privacy</a></p>
      </div>`;
    const input = document.getElementById("nameInput");
    input.focus();
    document.getElementById("nameForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const n = input.value.trim();
      if (!n) return;
      state.player = { name: n, created: Date.now() };
      save();
      location.hash = "#/";
      route();
    });
  }

  async function viewHome() {
    const idx = await getIndex();
    const name = state.player?.name || "";
    const today = state.sessions.filter((s) => new Date(s.t).toDateString() === new Date().toDateString()).length;
    const cards = Object.entries(STRANDS).map(([k, v]) => {
      const sets = idx.sets.filter((s) => s.strand === k);
      const done = sets.filter((s) => bestFor(s.id)).length;
      return `<a class="strand-card ${k}" href="#/strand/${k}">
        <div class="emoji">${v.emoji}</div>
        <h3>${esc(v.label)}</h3>
        <p>${esc(v.blurb)}</p>
        <p style="margin-top:8px"><b>${done}</b> of ${sets.length} quizzes done</p>
      </a>`;
    }).join("") + `<a class="strand-card tables" href="#/tables">
        <div class="emoji">🏏</div>
        <h3>Times Tables</h3>
        <p>Learn your tables from 1× to 12× with cricket.</p>
        <p style="margin-top:8px"><b>${knownCount()}</b> of 78 facts mastered</p>
      </a>`;
    $app.innerHTML = `
      <p class="tagline">Year 3 NAPLAN-style practice</p>
      <h1>Hi ${esc(name)}! 🌟</h1>
      <p class="sub">${today ? `You've done ${today} quiz${today > 1 ? "zes" : ""} today. Great work!` : "Pick something to practise today."}</p>
      <div class="strands">${cards}</div>`;
  }

  async function viewStrand(strand) {
    const idx = await getIndex();
    const s = STRANDS[strand];
    if (!s) { location.hash = "#/"; return; }
    const sets = idx.sets.filter((x) => x.strand === strand)
      .sort((a, b) => (a.level - b.level) || String(a.id).localeCompare(String(b.id)));
    const newest = sets.reduce((m, x) => (x.added && x.added > m ? x.added : m), "");
    const rows = sets.map((x) => {
      const best = bestFor(x.id);
      const right = best
        ? `<span class="stars" title="Best score ${best.score}/${best.total}">${starStr(starsFor(best.score / best.total))}</span>`
        : (x.added === newest ? `<span class="badge new">New</span>` : `<span class="badge">Not tried</span>`);
      return `<a class="set-row" href="#/quiz/${esc(x.id)}">
        <div class="grow"><div class="title">${esc(x.title)}</div>
        <div class="meta">Level ${x.level} · ${x.count ?? ""} questions${x.topic ? " · " + esc(x.topic) : ""}</div></div>
        ${right}</a>`;
    }).join("");
    $app.innerHTML = `
      <a href="#/" class="btn secondary small">← Home</a>
      <h1 style="margin-top:14px">${s.emoji} ${esc(s.label)}</h1>
      <p class="sub">${esc(s.blurb)}</p>
      <div class="set-list">${rows || '<p class="muted">No quizzes yet.</p>'}</div>`;
  }

  // ---------- passage rendering ----------
  function renderPassage(p) {
    let n = 0;
    const gloss = p.glossary || {};
    const keys = Object.keys(gloss).sort((a, b) => b.length - a.length);
    const glossRe = keys.length ? new RegExp("\\b(" + keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")\\b", "gi") : null;
    const fmt = (sentence) => {
      let h = esc(sentence);
      if (glossRe) h = h.replace(glossRe, (m) => `<button type="button" class="gloss" data-word="${esc(m.toLowerCase())}">${m}</button>`);
      // wrap the sentence-ending punctuation so it can be highlighted
      h = h.replace(/([.!?])((?:&quot;|&#39;|”|’)?)\s*$/, '<span class="stop">$1</span>$2');
      return h;
    };
    const paras = p.paragraphs.map((para) =>
      `<p>${para.map((s) => `<span class="sent" data-i="${n++}">${fmt(s)}</span>`).join(" ")}</p>`).join("");
    return `<section class="passage ${state.settings.showStops ? "show-stops" : ""}" id="passage">
      <div class="passage-head">
        <h2>${esc(p.title || "")}</h2>
        <button type="button" class="toggle" id="stopsToggle" aria-pressed="${state.settings.showStops}">● Show full stops</button>
      </div>
      ${p.type ? `<div class="passage-type">${esc(p.type)}</div>` : ""}
      ${keys.length ? `<p class="muted" style="font-size:15px;margin:4px 0 10px">Tap a <span class="gloss" style="cursor:default">blue word</span> to hear it and see what it means.</p>` : ""}
      <div class="text">${paras}</div>
    </section>`;
  }
  function wirePassage(p) {
    const el = document.getElementById("passage");
    if (!el) return;
    document.getElementById("stopsToggle").addEventListener("click", (e) => {
      state.settings.showStops = !state.settings.showStops;
      save();
      el.classList.toggle("show-stops", state.settings.showStops);
      e.currentTarget.setAttribute("aria-pressed", state.settings.showStops);
    });
    el.addEventListener("click", (e) => {
      const g = e.target.closest(".gloss[data-word]");
      if (!g || el.classList.contains("tap-mode")) return;
      const w = g.dataset.word;
      const key = Object.keys(p.glossary).find((k) => k.toLowerCase() === w) || w;
      popup(`<b>${esc(g.textContent)}</b><br>${esc(p.glossary[key])}`, 6000);
      speak([g.textContent, p.glossary[key]]);
    });
  }

  // ---------- quiz ----------
  async function viewQuiz(id) {
    const set = await getSet(id);
    const qs = set.questions.map((q) => ({ ...q }));
    let i = 0;
    const results = [];

    const hasPassage = !!set.passage;
    $app.innerHTML = `
      <div class="quiz-head">
        <a href="#/strand/${esc(set.strand)}" class="icon-btn" aria-label="Back">←</a>
        <div class="grow"><div style="font-weight:700">${esc(set.title)}</div><div class="progress"><div id="bar" style="width:0%"></div></div></div>
        <div class="counter" id="counter"></div>
      </div>
      <div class="quiz-body ${hasPassage ? "with-passage" : ""}">
        ${hasPassage ? renderPassage(set.passage) : ""}
        <div id="qwrap"></div>
      </div>`;
    if (hasPassage) wirePassage(set.passage);
    const $q = document.getElementById("qwrap");
    const $bar = document.getElementById("bar");
    const $counter = document.getElementById("counter");
    const $passage = document.getElementById("passage");

    function clearPassageMarks() {
      if (!$passage) return;
      $passage.classList.remove("tap-mode");
      $passage.querySelectorAll(".sent").forEach((s) => s.classList.remove("picked", "right", "wrong"));
    }

    function show() {
      clearPassageMarks();
      $bar.style.width = (i / qs.length) * 100 + "%";
      $counter.textContent = `${i + 1} of ${qs.length}`;
      const q = qs[i];
      const handler = TYPES[q.type];
      if (!handler) { $q.innerHTML = `<div class="qcard">Unknown question type: ${esc(q.type)}</div>`; return; }

      $q.innerHTML = `<div class="qcard">
        <div class="prompt-row">
          <p class="prompt">${q.prompt}${q.hint ? `<span class="hint">${esc(q.hint)}</span>` : ""}</p>
        </div>
        ${q.figure ? `<div class="figure">${q.figure}</div>` : ""}
        ${q.stem ? `<p class="stem">${q.stem.replace(/___/g, '<span class="blank"></span>')}</p>` : ""}
        <div id="answerArea"></div>
        <div class="actions"><div class="grow"></div><button class="btn" id="checkBtn" disabled>Check</button></div>
        <div id="fb"></div>
      </div>`;
      const $check = document.getElementById("checkBtn");
      const ctl = handler.render(q, document.getElementById("answerArea"), {
        passage: $passage,
        setReady: (ok) => { $check.disabled = !ok; },
        submit: () => { if (!$check.disabled) $check.click(); },
      });
      // No read-aloud for questions, by design: players read them. Only spelling dictation speaks.
      if (q.type === "spell") setTimeout(() => speak(TYPES.spell.sayExtra(q)), 300);

      $check.addEventListener("click", () => {
        if ($check.dataset.state === "next") { i++; i < qs.length ? show() : finish(); return; }
        const ok = ctl.check();
        results.push({ q, ok });
        state.attempts.push({ set: set.id, q: q.id, skill: q.skill, ok, t: Date.now() });
        save();
        const fb = document.getElementById("fb");
        const correctText = handler.answerText ? handler.answerText(q) : "";
        fb.innerHTML = `<div class="feedback ${ok ? "good" : "bad"}">
          <strong>${ok ? pick(["Correct! 🎉", "Well done! ✅", "Nailed it! 🌟", "Yes! 👏"]) : "Not quite."}</strong>
          ${!ok && correctText ? `<div>The answer is: <b>${esc(correctText)}</b></div>` : ""}
          ${q.explain ? `<div>${q.explain}</div>` : ""}
        </div>`;
        $check.textContent = i + 1 < qs.length ? "Next →" : "See my score";
        $check.dataset.state = "next";
        $check.disabled = false;
        fb.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }

    function finish() {
      clearPassageMarks();
      const score = results.filter((r) => r.ok).length;
      state.sessions.push({ set: set.id, strand: set.strand, score, total: qs.length, t: Date.now() });
      save();
      const bySkill = {};
      results.forEach((r) => {
        const k = r.q.skill || "other";
        bySkill[k] = bySkill[k] || { ok: 0, n: 0 };
        bySkill[k].n++; if (r.ok) bySkill[k].ok++;
      });
      const st = starsFor(score / qs.length);
      $app.innerHTML = `<div class="results">
        <div class="big-stars">${starStr(st)}</div>
        <div class="score">${score} / ${qs.length}</div>
        <p>${["Good try! Every quiz makes your brain stronger. 💪", "Nice work! Keep practising. 👍", "Great job! 🎉", "Superstar! 🏆"][st]}</p>
        <div class="skill-list">${Object.entries(bySkill).map(([k, v]) =>
          `<div class="skill-item"><span>${esc(skillLabel(k))}</span><b>${v.ok}/${v.n}</b></div>`).join("")}</div>
        <div class="actions" style="justify-content:center">
          <a class="btn secondary" href="#/quiz/${esc(set.id)}" id="again">Try again</a>
          <a class="btn" href="#/strand/${esc(set.strand)}">More quizzes</a>
        </div>
      </div>`;
      document.getElementById("again").addEventListener("click", (e) => { e.preventDefault(); route(); });
    }

    show();
  }
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // ---------- question types ----------
  const TYPES = {
    // Multiple choice. answer = index into options (as written in the file).
    mc: {
      render(q, el, ctx) {
        const order = q.shuffle === false ? q.options.map((_, k) => k) : shuffle(q.options.map((_, k) => k));
        const short = q.options.every((o) => plain(o).length <= 14);
        el.innerHTML = `<div class="options ${short ? "grid2" : ""}">${order.map((k) =>
          `<button type="button" class="option" data-k="${k}"><span class="dot"></span><span>${q.options[k]}</span></button>`).join("")}</div>`;
        let chosen = null;
        el.querySelectorAll(".option").forEach((b) => b.addEventListener("click", () => {
          if (el.dataset.locked) return;
          el.querySelectorAll(".option").forEach((x) => x.classList.remove("picked"));
          b.classList.add("picked");
          chosen = +b.dataset.k;
          ctx.setReady(true);
        }));
        return {
          check() {
            el.dataset.locked = 1;
            el.querySelectorAll(".option").forEach((b) => {
              const k = +b.dataset.k;
              if (k === q.answer) b.classList.add("right");
              else if (k === chosen) b.classList.add("wrong");
              b.classList.remove("picked");
            });
            return chosen === q.answer;
          },
        };
      },
    },

    // Tap the sentence in the passage. answer = array of acceptable sentence indexes (0-based, across the whole passage).
    "tap-sentence": {
      render(q, el, ctx) {
        const p = ctx.passage;
        if (!p) { el.textContent = "(This question needs a passage.)"; return { check: () => false }; }
        p.classList.add("tap-mode");
        el.innerHTML = `<p class="muted" style="margin:0">👆 Tap a sentence in the ${window.innerWidth >= 900 ? "story on the left" : "story above"}. It will turn yellow.</p>
          <p id="pickedSent" class="stem" style="display:none;margin-top:12px"></p>`;
        let chosen = null;
        const onTap = (e) => {
          if (!p.classList.contains("tap-mode")) return;
          const s = e.target.closest(".sent");
          if (!s) return;
          p.querySelectorAll(".sent").forEach((x) => x.classList.remove("picked"));
          s.classList.add("picked");
          chosen = +s.dataset.i;
          const ps = document.getElementById("pickedSent");
          ps.style.display = "block";
          ps.textContent = "You picked: " + s.textContent.trim();
          ctx.setReady(true);
        };
        p.addEventListener("click", onTap);
        if (window.innerWidth < 900) p.scrollIntoView({ behavior: "smooth", block: "start" });
        return {
          check() {
            p.removeEventListener("click", onTap);
            p.classList.remove("tap-mode");
            const ok = q.answer.includes(chosen);
            p.querySelectorAll(".sent").forEach((x) => {
              x.classList.remove("picked");
              const k = +x.dataset.i;
              if (q.answer.includes(k) && (ok ? k === chosen : k === q.answer[0])) x.classList.add("right");
              else if (k === chosen) x.classList.add("wrong");
            });
            return ok;
          },
        };
      },
    },

    // Put in order. items = correct order; shown shuffled. Child taps them in order.
    order: {
      render(q, el, ctx) {
        let pool = shuffle(q.items.map((_, k) => k));
        // avoid presenting already in correct order
        if (pool.every((v, k) => v === k) && pool.length > 1) pool = pool.reverse();
        const placed = [];
        const draw = () => {
          el.innerHTML = `<div class="order-answer">${placed.map((k, n) =>
              `<button type="button" class="chip placed" data-k="${k}"><span class="num">${n + 1}</span><span>${q.items[k]}</span></button>`).join("")}</div>
            <div class="order-pool">${pool.filter((k) => !placed.includes(k)).map((k) =>
              `<button type="button" class="chip" data-k="${k}">${q.items[k]}</button>`).join("")}</div>
            ${placed.length ? `<div class="actions"><button type="button" class="btn secondary small" id="undo">↩ Undo</button></div>` : ""}`;
          el.querySelectorAll(".order-pool .chip").forEach((b) => b.addEventListener("click", () => { placed.push(+b.dataset.k); draw(); }));
          el.querySelectorAll(".order-answer .chip").forEach((b) => b.addEventListener("click", () => {
            if (el.dataset.locked) return;
            placed.splice(placed.indexOf(+b.dataset.k), 1); draw();
          }));
          const u = el.querySelector("#undo");
          if (u) u.addEventListener("click", () => { placed.pop(); draw(); });
          ctx.setReady(placed.length === q.items.length);
        };
        draw();
        return {
          check() {
            el.dataset.locked = 1;
            const u = el.querySelector("#undo"); if (u) u.remove();
            el.querySelectorAll(".order-answer .chip").forEach((b, n) => b.classList.add(+b.dataset.k === n ? "right" : "wrong"));
            return placed.every((k, n) => k === n);
          },
        };
      },
      answerText: (q) => q.items.map((t, n) => `${n + 1}. ${plain(t)}`).join("  "),
    },

    // Typed answer. accept = list of acceptable answers. exact:true keeps case (e.g. capital letters questions).
    short: {
      render(q, el, ctx) {
        const numeric = q.accept.every((a) => /^-?[\d.,]+$/.test(a));
        el.innerHTML = `<div class="short-row">
          ${q.prefix ? `<span style="font-size:22px">${esc(q.prefix)}</span>` : ""}
          <input class="text-input" id="shortIn" autocomplete="off" autocapitalize="off" spellcheck="false" autocorrect="off" ${numeric ? 'inputmode="decimal"' : ""} placeholder="Type your answer">
          ${q.suffix ? `<span style="font-size:22px">${esc(q.suffix)}</span>` : ""}
        </div>`;
        const inp = el.querySelector("#shortIn");
        inp.addEventListener("input", () => ctx.setReady(inp.value.trim().length > 0));
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") ctx.submit(); });
        setTimeout(() => inp.focus(), 50);
        return {
          check() {
            inp.disabled = true;
            const v = inp.value;
            const clean = (s) => (numeric ? String(s).replace(/[,\s]/g, "") : q.exact ? String(s).trim().replace(/\s+/g, " ") : norm(s));
            const ok = q.accept.some((a) => clean(a) === clean(v));
            inp.style.borderColor = ok ? "var(--good)" : "var(--bad)";
            inp.style.background = ok ? "var(--good-soft)" : "var(--bad-soft)";
            return ok;
          },
        };
      },
      answerText: (q) => (q.prefix || "") + q.accept[0] + (q.suffix ? " " + q.suffix : ""),
    },

    // Spelling dictation: word is read aloud in a sentence, child types it.
    spell: {
      render(q, el, ctx) {
        el.innerHTML = `<div class="actions" style="margin-top:0;margin-bottom:12px">
            <button type="button" class="btn secondary" id="hearBtn">🔊 Hear the word</button></div>
          <div class="short-row"><input class="text-input" id="spellIn" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Type the word"></div>`;
        const inp = el.querySelector("#spellIn");
        el.querySelector("#hearBtn").addEventListener("click", () => speak(TYPES.spell.sayExtra(q)));
        inp.addEventListener("input", () => ctx.setReady(inp.value.trim().length > 0));
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") ctx.submit(); });
        return {
          check() {
            inp.disabled = true;
            const ok = norm(inp.value) === norm(q.word);
            inp.style.borderColor = ok ? "var(--good)" : "var(--bad)";
            inp.style.background = ok ? "var(--good-soft)" : "var(--bad-soft)";
            return ok;
          },
        };
      },
      sayExtra: (q) => [q.word, q.sentence, q.word],
      answerText: (q) => q.word,
    },
  };

  // ---------- times tables (cricket) ----------
  // Progress lives in state.tables: { facts: { "7x8": {box, seen, right, last, day, due} }, best: { "7": runs, "mix": runs }, stars: { "7": n } }.
  // A fact is keyed smallest-first, so 7×8 and 8×7 share one record.
  // Box (0–5) is a simple Leitner box: a fast right answer moves it up, a wrong one sends it back to 0.
  // Box 3+ needs right answers on at least two different days, and counts as "mastered".
  const TT_ORDER = [1, 2, 10, 5, 11, 3, 4, 9, 6, 8, 7, 12];
  const TT_START_UNLOCKED = 3;
  const TT_DUE_DAYS = [0, 0, 1, 3, 7, 14];
  const TT_BALLS = 12, TT_MIX_BALLS = 18;
  function tt() {
    state.tables = state.tables || {};
    state.tables.facts = state.tables.facts || {};
    state.tables.best = state.tables.best || {};
    state.tables.stars = state.tables.stars || {};
    return state.tables;
  }
  const factKey = (a, b) => (a <= b ? `${a}x${b}` : `${b}x${a}`);
  const dayStr = (t = Date.now()) => new Date(t).toDateString();
  function factStatus(a, b) {
    const f = tt().facts[factKey(a, b)];
    if (!f || !f.seen) return "new";
    if (f.box >= 3) return "known";
    if (f.box === 0) return "oops";
    return "learning";
  }
  function unlockedTables() {
    const s = tt().stars;
    let n = TT_START_UNLOCKED;
    // each table played with 2+ stars unlocks the next one in the ladder
    while (n < TT_ORDER.length && (s[TT_ORDER[n - 1]] || 0) >= 2) n++;
    // also keep anything already earned (e.g. if stars were earned out of order)
    return TT_ORDER.filter((t, k) => k < n || (s[t] || 0) > 0);
  }
  function recordFact(a, b, ok, secs, slack) {
    const facts = tt().facts;
    const k = factKey(a, b);
    const f = facts[k] || { box: 0, seen: 0, right: 0 };
    const now = Date.now();
    f.seen++;
    if (ok) {
      f.right++;
      const fast = secs <= 5 + slack;
      const canClimb = f.box < 2 || f.day !== dayStr(now);
      if (fast && canClimb) { f.box = Math.min(5, f.box + 1); f.day = dayStr(now); }
      else if (f.box === 0) f.box = 1;
    } else {
      f.box = 0;
    }
    f.last = now;
    f.due = now + TT_DUE_DAYS[f.box] * 864e5;
    facts[k] = f;
  }
  function runsFor(secs, slack) {
    const t = secs - slack;
    return t <= 3 ? 6 : t <= 5 ? 4 : t <= 8 ? 2 : 1;
  }
  // A ball: { a, b, kind: "x" | "missing" | "div" }
  function makeBall(a, b, allowTwists) {
    const r = Math.random();
    const kind = !allowTwists || a === 1 || b === 1 ? "x" : r < 0.7 ? "x" : r < 0.88 ? "missing" : "div";
    return { a, b, kind };
  }
  function ballText(ball) {
    const { a, b, kind } = ball;
    if (kind === "missing") return { q: `${a} × <span class="tt-gap">?</span> = ${a * b}`, ans: b, full: `${a} × ${b} = ${a * b}` };
    if (kind === "div") return { q: `${a * b} ÷ ${a} = <span class="tt-gap">?</span>`, ans: b, full: `${a * b} ÷ ${a} = ${b}` };
    return { q: `${a} × ${b} = <span class="tt-gap">?</span>`, ans: a * b, full: `${a} × ${b} = ${a * b}` };
  }
  function ttStars(right, total) {
    const p = right / total;
    return p >= 1 ? 3 : p >= 0.8 ? 2 : p >= 0.55 ? 1 : 0;
  }
  function masteryGrid(small) {
    let h = `<div class="tt-grid ${small ? "small" : ""}" role="table" aria-label="Times tables grid"><div class="tt-cell head corner">×</div>`;
    for (let c = 1; c <= 12; c++) h += `<div class="tt-cell head">${c}</div>`;
    for (let r = 1; r <= 12; r++) {
      h += `<div class="tt-cell head">${r}</div>`;
      for (let c = 1; c <= 12; c++) {
        const st = factStatus(r, c);
        h += `<div class="tt-cell ${st}" title="${r} × ${c}">${st === "known" ? r * c : ""}</div>`;
      }
    }
    return h + "</div>";
  }
  function knownCount() {
    let n = 0;
    for (let r = 1; r <= 12; r++) for (let c = r; c <= 12; c++) if (factStatus(r, c) === "known") n++;
    return n; // out of 78 different facts
  }

  function viewTables() {
    const T = tt();
    const open = unlockedTables();
    const cards = TT_ORDER.map((t, k) => {
      const isOpen = open.includes(t);
      const st = T.stars[t] || 0;
      const best = T.best[t];
      if (!isOpen) {
        const prev = TT_ORDER[k - 1];
        return `<button type="button" class="tt-card locked" data-prev="${prev}"><div class="tt-num">🔒 ${t}×</div><div class="meta">Locked</div></button>`;
      }
      return `<a class="tt-card" href="#/tables/${t}"><div class="tt-num">${t}×</div>
        <div class="stars">${starStr(st)}</div>
        <div class="meta">${best != null ? `Best ${best} runs` : "Not played"}</div></a>`;
    }).join("");
    $app.innerHTML = `
      <a href="#/" class="btn secondary small">← Home</a>
      <h1 style="margin-top:14px">🏏 Times Tables Cricket</h1>
      <p class="sub">Answer fast to hit 4s and 6s. A wrong answer is a wicket! Get 2 stars on a table to unlock the next one.</p>
      <a class="tt-mix" href="#/tables/play/mix">
        <div style="font-size:34px">⚡</div>
        <div class="grow"><div class="title">Mixed innings</div>
        <div class="meta">${TT_MIX_BALLS} balls from your tables. Tricky ones come back more often.${T.best.mix != null ? ` Best ${T.best.mix} runs.` : ""}</div></div>
      </a>
      <h2>Pick a table</h2>
      <div class="tt-cards">${cards}</div>
      <h2>Your tables grid</h2>
      <p class="sub">${knownCount()} of 78 facts mastered. A square turns green when you answer it quickly on two different days.</p>
      ${masteryGrid()}
      <div class="tt-legend"><span><i class="tt-cell known"></i>Mastered</span><span><i class="tt-cell learning"></i>Learning</span><span><i class="tt-cell oops"></i>Needs practice</span><span><i class="tt-cell new"></i>Not tried</span></div>`;
    $app.querySelectorAll(".tt-card.locked").forEach((b) => b.addEventListener("click", () =>
      popup(`Get 2 stars on the <b>${b.dataset.prev}×</b> table to unlock this one.`)));
  }

  function viewTableLearn(n) {
    n = +n;
    if (!unlockedTables().includes(n)) { location.hash = "#/tables"; return; }
    const rows = Array.from({ length: 12 }, (_, k) => k + 1).map((m) =>
      `<button type="button" class="tt-row" data-m="${m}"><span>${n} × ${m} =</span><b class="ans">${n * m}</b></button>`).join("");
    $app.innerHTML = `
      <a href="#/tables" class="btn secondary small">← Tables</a>
      <h1 style="margin-top:14px">The ${n}× table</h1>
      <p class="sub">Read it through. Then tap <b>Cover up</b> and test yourself: tap a row to check.</p>
      <div class="tt-skip">${Array.from({ length: 12 }, (_, k) => `<span>${n * (k + 1)}</span>`).join("")}</div>
      <div class="tt-rows" id="rows">${rows}</div>
      <div class="actions">
        <button type="button" class="btn secondary" id="coverBtn">🙈 Cover up</button>
        <div class="grow"></div>
        <a class="btn" href="#/tables/play/${n}">🏏 Play innings</a>
      </div>`;
    const $rows = document.getElementById("rows");
    const $cover = document.getElementById("coverBtn");
    let covered = false;
    $cover.addEventListener("click", () => {
      covered = !covered;
      $rows.classList.toggle("covered", covered);
      $rows.querySelectorAll(".tt-row").forEach((r) => r.classList.remove("shown"));
      $cover.textContent = covered ? "👀 Show all" : "🙈 Cover up";
    });
    $rows.addEventListener("click", (e) => {
      const r = e.target.closest(".tt-row");
      if (r && covered) r.classList.toggle("shown");
    });
  }

  function mixBalls() {
    const open = unlockedTables();
    const facts = tt().facts;
    const now = Date.now();
    const pool = [];
    const seen = new Set();
    open.forEach((a) => {
      for (let b = 1; b <= 12; b++) {
        const k = factKey(a, b);
        if (seen.has(k)) continue;
        seen.add(k);
        const f = facts[k];
        // lower = sooner. Due or wrong facts first, then untried, then ones not due yet.
        let p = !f || !f.seen ? 1 : f.due <= now ? 0 : 2 + (f.due - now) / 864e5;
        if (f && f.box === 0 && f.seen) p -= 0.5;
        if (a === 1 || b === 1) p += 1.5; // ones are too easy to fill an innings with
        pool.push({ a, b, p: p + Math.random() * 0.8 });
      }
    });
    pool.sort((x, y) => x.p - y.p);
    return shuffle(pool.slice(0, TT_MIX_BALLS)).map(({ a, b }) => {
      const [x, y] = Math.random() < 0.5 ? [a, b] : [b, a];
      return makeBall(x, y, true);
    });
  }

  function viewTablePlay(which) {
    const isMix = which === "mix";
    const n = +which;
    if (!isMix && !unlockedTables().includes(n)) { location.hash = "#/tables"; return; }
    const balls = isMix ? mixBalls()
      : shuffle(Array.from({ length: TT_BALLS }, (_, k) => k + 1)).map((m) => makeBall(n, m, n !== 1));
    const T = tt();
    const log = []; // { ball, ok, runs, given }
    let i = 0, runs = 0, wkts = 0, entry = "", t0 = 0, busy = false;

    $app.innerHTML = `
      <div class="quiz-head">
        <a href="#/tables" class="icon-btn" aria-label="Back">←</a>
        <div class="grow"><div style="font-weight:700">${isMix ? "Mixed innings" : `${n}× table innings`}</div>
          <div class="progress"><div id="bar" style="width:0%"></div></div></div>
        <div class="tt-score" id="score">0/0</div>
      </div>
      <div class="tt-play">
        <div class="tt-over" id="over"></div>
        <div class="tt-q" id="q"></div>
        <div class="tt-entry" id="entry">&nbsp;</div>
        <div class="tt-flash" id="flash" aria-live="polite"></div>
        <div class="tt-pad" id="pad">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button type="button" data-d="${d}">${d}</button>`).join("")}
          <button type="button" data-d="back" aria-label="Delete">⌫</button>
          <button type="button" data-d="0">0</button>
          <button type="button" data-d="ok" class="ok" aria-label="Check">✓</button>
        </div>
        <p class="muted tt-tip">⚡ Answer in 3 seconds for a SIX, 5 seconds for a FOUR.</p>
      </div>`;
    const $q = document.getElementById("q"), $entry = document.getElementById("entry"), $flash = document.getElementById("flash");
    const $score = document.getElementById("score"), $bar = document.getElementById("bar"), $over = document.getElementById("over");
    const $pad = document.getElementById("pad");

    function overText(k) {
      const o = Math.floor(k / 6), b = k % 6;
      return `Over ${o + 1} · Ball ${b + 1}`;
    }
    function showBall() {
      busy = false;
      entry = "";
      $entry.innerHTML = "&nbsp;";
      $entry.className = "tt-entry";
      $flash.innerHTML = "";
      $q.innerHTML = ballText(balls[i]).q;
      $over.textContent = overText(i);
      $bar.style.width = (i / balls.length) * 100 + "%";
      $pad.classList.remove("done");
      t0 = performance.now();
    }
    function press(d) {
      if (busy) return;
      if (d === "back") entry = entry.slice(0, -1);
      else if (d === "ok") { if (entry) submit(); return; }
      else if (entry.length < 3) entry += d;
      $entry.textContent = entry || " ";
    }
    function submit() {
      busy = true;
      const ball = balls[i];
      const bt = ballText(ball);
      const secs = (performance.now() - t0) / 1000;
      const slack = ball.kind === "x" ? 0 : 2; // a little extra time for missing-number and division
      const ok = +entry === bt.ans;
      recordFact(ball.a, ball.b, ok, secs, slack);
      let r = 0;
      if (ok) { r = runsFor(secs, slack); runs += r; } else wkts++;
      log.push({ ball, ok, runs: r, given: entry });
      save();
      $score.textContent = `${runs}/${wkts}`;
      $pad.classList.add("done");
      if (ok) {
        const word = { 6: "SIX! 🚀", 4: "FOUR! 🏏", 2: "Two runs 🏃", 1: "One run 🏃" }[r];
        $entry.className = "tt-entry right";
        $flash.innerHTML = `<div class="tt-call good r${r}">${word}</div>`;
        setTimeout(next, r >= 4 ? 900 : 700);
      } else {
        $entry.className = "tt-entry wrong";
        $flash.innerHTML = `<div class="tt-call bad">OUT! ☝️</div>
          <div class="tt-fix">${esc(bt.full)}</div>
          <button type="button" class="btn" id="nextBall">Next ball →</button>`;
        const nb = document.getElementById("nextBall");
        nb.addEventListener("click", next);
        setTimeout(() => nb.focus(), 50);
      }
    }
    function next() {
      if (!document.body.contains($q)) return; // left the page
      i++;
      i < balls.length ? showBall() : finish();
    }
    function onKey(e) {
      if (!document.body.contains($q)) { document.removeEventListener("keydown", onKey); return; }
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("back");
      else if (e.key === "Enter") {
        if (busy) { const nb = document.getElementById("nextBall"); if (nb) { e.preventDefault(); nb.click(); } }
        else press("ok");
      }
    }
    document.addEventListener("keydown", onKey);
    $pad.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-d]");
      if (b) press(b.dataset.d);
    });

    function finish() {
      document.removeEventListener("keydown", onKey);
      const key = isMix ? "mix" : String(n);
      const right = log.filter((l) => l.ok).length;
      const st = ttStars(right, log.length);
      const before = unlockedTables();
      const newBest = T.best[key] == null || runs > T.best[key];
      if (newBest) T.best[key] = runs;
      if (!isMix) T.stars[key] = Math.max(T.stars[key] || 0, st);
      T.innings = (T.innings || []).concat({ key, runs, wkts, balls: log.length, t: Date.now() }).slice(-200);
      save();
      const unlocked = unlockedTables().filter((t) => !before.includes(t));
      const card = log.map((l) => `<span class="tt-ball ${l.ok ? "r" + l.runs : "w"}">${l.ok ? l.runs : "W"}</span>`).join("");
      const misses = log.filter((l) => !l.ok);
      const fixes = misses.length
        ? `<div class="panel" style="text-align:left"><h2 style="margin-top:0">Practise these</h2>
            ${misses.map((l) => `<div class="tt-missed"><b>${esc(ballText(l.ball).full)}</b> <span class="muted">(you said ${esc(l.given)})</span></div>`).join("")}</div>`
        : "";
      $app.innerHTML = `<div class="results">
        <div class="big-stars">${starStr(st)}</div>
        <div class="score">${runs}/${wkts}</div>
        <p>${right} of ${log.length} right${newBest && log.length ? " · 🏆 New best score!" : ""}</p>
        <div class="tt-card-line">${card}</div>
        ${unlocked.length ? `<p class="tt-unlock">🔓 You unlocked the <b>${unlocked.join("×, ")}×</b> table!</p>` : ""}
        ${!isMix && st < 2 ? `<p class="muted">Get 2 stars (10 or more right) to unlock the next table.</p>` : ""}
        ${fixes}
        <div class="actions" style="justify-content:center">
          <a class="btn secondary" href="#/tables/play/${key}" id="again">Bat again</a>
          ${isMix ? "" : `<a class="btn secondary" href="#/tables/${n}">See the table</a>`}
          <a class="btn" href="#/tables">All tables</a>
        </div>
      </div>`;
      document.getElementById("again").addEventListener("click", (e) => { e.preventDefault(); route(); });
    }

    showBall();
  }

  // ---------- about ----------
  function viewAbout() {
    $app.innerHTML = `
      <a href="#/" class="btn secondary small">← Home</a>
      <h1 style="margin-top:14px">About Quiz Quest</h1>
      <p class="sub">Free practice quizzes in the style of the Year 3 NAPLAN tests: reading, spelling &amp; grammar, and numbers &amp; maths.</p>
      <div class="panel"><h2 style="margin-top:0">🔒 Privacy</h2>
        <ul class="about-list">
          <li>No accounts, no ads and no tracking.</li>
          <li>Your name and quiz results are saved only in this browser on this device. They are never sent anywhere.</li>
          <li>Clearing your browser data removes them. Grown-ups can download a copy from the Grown-ups page.</li>
        </ul>
      </div>
      <div class="panel"><h2 style="margin-top:0">📝 About the questions</h2>
        <ul class="about-list">
          <li>Questions are written with the help of AI and checked before they are published. New quizzes are added regularly.</li>
          <li>This is unofficial practice material. It is not NAPLAN, and it is not affiliated with or endorsed by ACARA.</li>
          <li>For official NAPLAN information, visit <a href="https://www.nap.edu.au" target="_blank" rel="noopener noreferrer">nap.edu.au</a>.</li>
        </ul>
      </div>
      <div class="panel"><h2 style="margin-top:0">🐞 Found a mistake?</h2>
        <p style="margin-top:0">Wrong answer, typo or something confusing? Tell us so it can be fixed.</p>
        <a class="btn secondary small" href="${REPORT_URL}" target="_blank" rel="noopener noreferrer">Report a mistake</a>
        <p class="muted" style="font-size:14px">Opens GitHub. You'll need a free GitHub account to post.</p>
      </div>`;
  }

  // ---------- parent area ----------
  function viewParentGate() {
    if (parentUnlocked) { location.hash = "#/progress"; return; }
    const a = 6 + Math.floor(Math.random() * 7), b = 12 + Math.floor(Math.random() * 8);
    $app.innerHTML = `<div class="welcome">
      <h1>Grown-ups only</h1>
      <p class="sub">What is ${a} × ${b}?</p>
      <form id="gate"><input class="text-input" id="gateIn" inputmode="numeric" autocomplete="off">
      <div class="actions" style="justify-content:center"><a class="btn secondary" href="#/">Cancel</a><button class="btn" type="submit">Open</button></div></form>
    </div>`;
    document.getElementById("gate").addEventListener("submit", (e) => {
      e.preventDefault();
      if (+document.getElementById("gateIn").value === a * b) { parentUnlocked = true; location.hash = "#/progress"; }
      else popup("That's not right.");
    });
  }

  async function viewProgress() {
    if (!parentUnlocked) { location.hash = "#/parent"; return; }
    const idx = await getIndex();
    const att = state.attempts;
    const since = (days) => att.filter((a) => a.t >= Date.now() - days * 864e5);
    const tally = (list) => {
      const m = {};
      list.forEach((a) => { const k = a.skill || "other"; m[k] = m[k] || { ok: 0, n: 0 }; m[k].n++; if (a.ok) m[k].ok++; });
      return m;
    };
    const all = tally(att), recent = tally(since(14));
    const rows = Object.keys(all).sort((x, y) => all[x].ok / all[x].n - all[y].ok / all[y].n).map((k) => {
      const p = all[k].ok / all[k].n;
      const r = recent[k];
      const cls = p >= 0.8 ? "lvl-good" : p >= 0.6 ? "lvl-ok" : "lvl-low";
      return `<tr><td>${esc(skillLabel(k))}</td>
        <td style="width:30%"><div class="bar"><div class="${cls}" style="width:${Math.round(p * 100)}%"></div></div></td>
        <td>${Math.round(p * 100)}% <span class="muted">(${all[k].ok}/${all[k].n})</span></td>
        <td>${r ? Math.round((r.ok / r.n) * 100) + "%" : "–"}</td></tr>`;
    }).join("");
    const titleOf = (id) => idx.sets.find((s) => s.id === id)?.title || id;
    const sess = state.sessions.slice(-15).reverse().map((s) =>
      `<tr><td>${new Date(s.t).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}</td>
       <td>${esc(titleOf(s.set))}</td><td>${s.score}/${s.total}</td></tr>`).join("");
    const days = new Set(state.sessions.map((s) => new Date(s.t).toDateString())).size;

    $app.innerHTML = `
      <a href="#/" class="btn secondary small">← Home</a>
      <h1 style="margin-top:14px">Progress for ${esc(state.player?.name || "player")}</h1>
      <p class="sub">${state.sessions.length} quizzes on ${days} day${days === 1 ? "" : "s"} · ${att.length} questions answered. Weakest skills are listed first.</p>
      <div class="panel"><h2 style="margin-top:0">By skill</h2>
        ${rows ? `<table><thead><tr><th>Skill</th><th></th><th>All time</th><th>Last 14 days</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">No answers yet.</p>'}
      </div>
      <div class="panel"><h2 style="margin-top:0">Recent quizzes</h2>
        ${sess ? `<table><thead><tr><th>Day</th><th>Quiz</th><th>Score</th></tr></thead><tbody>${sess}</tbody></table>` : '<p class="muted">None yet.</p>'}
      </div>
      <div class="panel"><h2 style="margin-top:0">Times tables</h2>
        <p class="muted" style="margin-top:0">${knownCount()} of 78 facts mastered (answered quickly on two different days). Red squares need practice.</p>
        ${masteryGrid(true)}
      </div>
      <div class="panel"><h2 style="margin-top:0">Settings</h2>
        <div class="actions" style="margin-top:0">
          <button class="btn secondary small" id="exportBtn">Download progress (JSON)</button>
          <button class="btn secondary small" id="renameBtn">Change name</button>
          <button class="btn danger small" id="resetBtn">Reset all progress</button>
        </div>
        <p class="muted" style="font-size:14px">Progress is saved in this browser on this device only. Clearing browser data removes it, so download a copy now and then.</p>
      </div>`;
    document.getElementById("exportBtn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `quizquest-progress-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
    });
    document.getElementById("renameBtn").addEventListener("click", () => {
      const n = prompt("New name:", state.player?.name || "");
      if (n && n.trim()) { state.player = { ...(state.player || {}), name: n.trim() }; save(); viewProgress(); }
    });
    document.getElementById("resetBtn").addEventListener("click", () => {
      if (confirm("Delete all quiz results on this device? This can't be undone.")) {
        state.attempts = []; state.sessions = []; state.tables = {}; save(); viewProgress();
      }
    });
  }

  // ---------- boot ----------
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  route();
})();
