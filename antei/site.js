(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const top = $(".top"); const onScroll = () => top && top.classList.toggle("scrolled", scrollY > 8); addEventListener("scroll", onScroll, { passive: true }); onScroll();
  $$("[data-copy]").forEach((b) => b.addEventListener("click", () => { navigator.clipboard.writeText(b.dataset.copy); const t = b.textContent; b.textContent = "copied"; setTimeout(() => (b.textContent = t), 1300); }));
  const io = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12 }) : null;
  $$(".rv").forEach((el) => (io ? io.observe(el) : el.classList.add("in")));

  // terminal replay (real output from the antei demo, evidence/demo-repeat30-log.txt)
  const term = $("#term");
  if (term) {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const S = [
      ["cmd", "npx antei scan tests/orders.spec.ts"],
      ["out", '<span class="r">high</span>  orders.spec.ts:5  <span class="b">Hard-coded sleep</span>'],
      ["out", '<span class="r">high</span>  orders.spec.ts:6  <span class="b">Assertion reads the page once</span>'],
      ["out", '<span class="m2">scanned in 331 ms, no browser launched</span>'],
      ["gap"],
      ["cmd", "npx antei verify tests/orders.spec.ts --repeat 30"],
      ["bar", "before"],
      ["out", '<span class="b">18/30 runs passed</span>  <span class="r">1 flaky</span>, 0 always failing, 49.4s'],
      ["out", '  <span class="y">api_race</span>: data arrived late or out of order'],
      ["gap"],
      ["out", '<span class="m2"># apply the suggested web-first assertion</span>'],
      ["out", '<span class="r">-  await page.waitForTimeout(800);</span>'],
      ["out", '<span class="r">-  expect(await page.locator("#status").textContent())</span>\n<span class="r">-    .toBe("Loaded");</span>'],
      ["out", '<span class="g">+  await expect(page.locator("#status"))</span>\n<span class="g">+    .toHaveText("Loaded");</span>'],
      ["gap"],
      ["cmd", "npx antei verify tests/orders.spec.ts --repeat 30"],
      ["bar", "after"],
      ["out", '<span class="b">30/30 runs passed</span>  <span class="g">0 flaky</span>, 0 always failing, 51.7s'],
      ["out", '<span class="g b">SUPPORTED</span> 18/30 → 30/30  <span class="m2">p &lt; 0.001</span>\n<span class="m2">failure rate likely below 10%, not zero</span>'],
    ];
    const BEFORE = "✓✓✗✓✗✓✓✗✓✗✓✓✗✓✗✗✓✗✓✓✗✓✗✓✓✗✓✗✓✓".split(""); // 18 pass, 12 fail, like the real run
    let html = "";
    const pre = term, cur = '<span class="cursor"></span>';
    const sleep = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));
    const paint = (extra = "") => { pre.innerHTML = html + extra; pre.scrollTop = pre.scrollHeight; };
    const play = async () => {
      html = "";
      for (const [k, v] of S) {
        if (k === "cmd") { let t = ""; for (const ch of v) { t += ch; paint(`<span class="pr">$</span> <span class="c">${t}</span>${cur}`); await sleep(18 + Math.random() * 28); } html += `<span class="pr">$</span> <span class="c">${v}</span>\n`; paint(cur); await sleep(350); }
        else if (k === "out") { html += v + "\n"; paint(cur); await sleep(420); }
        else if (k === "gap") { html += "\n"; await sleep(250); }
        else if (k === "bar") { let line = ""; const arr = v === "before" ? BEFORE : Array(30).fill("✓"); for (const c of arr) { line += c === "✓" ? '<span class="g">▪</span>' : '<span class="r">▪</span>'; paint(line + "\n" + cur); await sleep(38); } html += line + "\n"; }
      }
      paint(cur); await sleep(6000); if (!reduce) play();
    };
    const start = () => { play(); };
    if (io) { const o = new IntersectionObserver((e) => { if (e[0].isIntersecting) { o.disconnect(); start(); } }); o.observe(pre); } else start();
  }

  // playground: antei's real scanner, bundled for the browser
  const code = $("#code");
  if (code) {
    const SAMPLES = JSON.parse($("#samples").textContent);
    const out = $("#out"), status = $("#status");
    code.value = SAMPLES[0];
    let files = null, loading = null;
    const load = () => window.antei ? Promise.resolve() : (loading ||= new Promise((ok, bad) => { const s = document.createElement("script"); s.src = "antei-browser.js"; s.onload = ok; s.onerror = () => bad(new Error("couldn't load the scanner")); document.head.appendChild(s); }));
    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    $$(".chip[data-s]").forEach((c) => c.addEventListener("click", () => { $$(".chip[data-s]").forEach((x) => x.classList.remove("on")); c.classList.add("on"); code.value = SAMPLES[+c.dataset.s]; files = null; scan(); }));
    $("#file").addEventListener("change", async (e) => { files = await Promise.all([...e.target.files].slice(0, 50).map(async (f) => ({ name: f.name, text: await f.text() }))); if (files.length) { code.value = files[0].text; $$(".chip[data-s]").forEach((x) => x.classList.remove("on")); } scan(); });
    const one = (name, src) => {
      const a = window.antei, fs = a.scanSource(src, name);
      if (!fs.length) return { h: `<p class="good">No known flaky patterns in ${esc(name)}.</p>`, n: 0, risk: 0 };
      let h = "";
      for (const f of fs) { const r = a.RULES[f.rule] || { title: f.rule, severity: "medium" }; const sg = a.suggestionFor(f, src); h += `<div class="f ${r.severity}"><span class="t">${esc(r.title)}</span><span class="ln">${esc(name)}:${f.line}</span><div class="m">${esc(f.message)}</div>${sg ? `<pre>${esc(sg)}</pre>` : ""}</div>`; }
      const fx = a.fixSource(src, name);
      if (fx.fixed !== src) { const d = a.unifiedDiff(src, fx.fixed, name).split("\n").map((l) => `<span class="${l[0] === "+" && !l.startsWith("+++") ? "a" : l[0] === "-" && !l.startsWith("---") ? "d" : l.startsWith("@@") ? "h" : ""}">${esc(l)}</span>`).join("\n"); h += `<div class="diff"><b>Safe automatic fix</b><span class="ln">antei fix ${esc(name)}</span><pre>${d}</pre></div>`; }
      return { h, n: fs.length, risk: a.riskScore(fs) };
    };
    const scan = async () => {
      status.textContent = "loading the scanner…";
      try { await load(); } catch (e) { status.textContent = e.message; return; }
      const t0 = performance.now();
      const list = files && files.length ? files.map((f, i) => (i === 0 ? { name: f.name, text: code.value } : f)) : [{ name: "example.spec.ts", text: code.value }];
      let h = "", n = 0, risk = 0;
      for (const f of list) { try { const r = one(f.name, f.text); n += r.n; risk = Math.max(risk, r.risk); h += (list.length > 1 ? `<h3 style="margin:18px 0 8px;font-size:15px">${esc(f.name)}</h3>` : "") + r.h; } catch (e) { h += `<p class="empty">${esc(f.name)}: couldn't parse (${esc(e.message || e)})</p>`; } }
      out.innerHTML = `<div class="score"><b>${n}</b><span>finding${n === 1 ? "" : "s"}${list.length > 1 ? ` in ${list.length} files` : ""} · risk ${risk}/100 · ${Math.round(performance.now() - t0)} ms</span></div>${h}<p class="note">A finding is a likely cause, not proof. Confirm it on real runs with <code>npx @nancys6549/antei verify &lt;spec&gt;</code>.</p>`;
      status.textContent = `antei v${window.antei.version} · scanned in your browser`;
    };
    $("#scan").addEventListener("click", scan);
    code.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") scan(); });
  }
})();

// flaky-test cost calculator: purely the visitor's own inputs, no claims
(() => {
  const root = document.getElementById("calc"); if (!root) return;
  const v = (id) => +document.getElementById(id).value;
  const fmt = (n) => n >= 1000 ? Math.round(n).toLocaleString("en-US") : (Math.round(n * 10) / 10).toString();
  const upd = () => {
    const f = v("c-fails"), eng = v("c-eng"), ci = v("c-ci"), rate = v("c-rate"), cpm = v("c-cpm") / 1000;
    document.getElementById("o-fails").textContent = f;
    document.getElementById("o-eng").textContent = eng + " min";
    document.getElementById("o-ci").textContent = ci + " min";
    document.getElementById("o-rate").textContent = "$" + rate;
    document.getElementById("o-cpm").textContent = "$" + cpm.toFixed(3);
    const perMonth = f * 52 / 12;
    const hours = perMonth * eng / 60, ciMin = perMonth * ci;
    const cost = hours * rate + ciMin * cpm;
    document.getElementById("r-cost").textContent = "$" + fmt(cost);
    document.getElementById("r-hours").textContent = fmt(hours) + " h";
    document.getElementById("r-ci").textContent = fmt(ciMin) + " min";
    document.getElementById("r-year").textContent = "$" + fmt(cost * 12);
  };
  root.querySelectorAll("input").forEach((i) => i.addEventListener("input", upd)); upd();
})();

// contact form + call-request picker (no backend: composes an email to antei)
(() => {
  const form = document.getElementById("cform"); if (!form) return;
  const TO = form.dataset.to;
  let topic = "Free first look", pick = null;
  form.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); form.querySelectorAll(".seg button").forEach((x) => x.classList.remove("on")); b.classList.add("on"); topic = b.dataset.t; }));
  const params = new URLSearchParams(location.search); const pre = params.get("topic");
  if (pre) form.querySelectorAll(".seg button").forEach((b) => { if (b.dataset.t.toLowerCase().includes(pre.toLowerCase())) b.click(); });

  // availability: weekdays, 15:00-22:30 India time (covers Europe afternoons and US mornings), shown in the visitor's time zone
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "your time";
  document.getElementById("tzname").textContent = tz.replace(/_/g, " ");
  const days = document.getElementById("days"), slots = document.getElementById("slots"), picked = document.getElementById("picked");
  const now = new Date(); const list = [];
  for (let d = 1; list.length < 7 && d < 14; d++) { const x = new Date(now); x.setDate(now.getDate() + d); const wd = x.getDay(); if (wd !== 0 && wd !== 6) list.push(x); }
  const slotTimes = (day) => { const out = []; for (let m = 15 * 60; m <= 22 * 60 + 30; m += 30) { const utc = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), 0, 0) + (m - 330) * 60000; out.push(new Date(utc)); } return out.filter((t) => t > now); };
  let curDay = 0;
  const renderSlots = () => {
    slots.innerHTML = "";
    slotTimes(list[curDay]).forEach((t) => { const b = document.createElement("button"); b.type = "button"; b.className = "slot"; b.textContent = t.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); b.onclick = () => { slots.querySelectorAll(".slot").forEach((s) => s.classList.remove("on")); b.classList.add("on"); pick = t; picked.innerHTML = `Call request: <b>${t.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })}, ${b.textContent}</b> (${tz.replace(/_/g, " ")}) · 20 min`; }; slots.appendChild(b); });
  };
  list.forEach((d, i) => { const b = document.createElement("button"); b.type = "button"; b.className = "day" + (i === 0 ? " on" : ""); b.innerHTML = `${d.toLocaleDateString([], { weekday: "short" })}<b>${d.getDate()}</b>`; b.onclick = () => { days.querySelectorAll(".day").forEach((x) => x.classList.remove("on")); b.classList.add("on"); curDay = i; pick = null; picked.textContent = "Pick a time."; renderSlots(); }; days.appendChild(b); });
  renderSlots();

  const send = (withCall) => {
    const g = (n) => (form.elements[n] ? form.elements[n].value.trim() : "");
    if (!g("name") || !g("email")) { form.reportValidity(); return; }
    if (withCall && !pick) { picked.innerHTML = '<span style="color:var(--shu)">Pick a day and a time first.</span>'; return; }
    const when = withCall && pick ? `${pick.toLocaleString([], { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} (${tz}) / ${pick.toISOString().slice(0, 16).replace("T", " ")} UTC` : "";
    const subject = `antei · ${withCall ? "Call request" : topic} · ${g("company") || g("name")}`;
    const body = [
      `Topic: ${topic}`, when && `Preferred call time: ${when}`, "",
      `Name: ${g("name")}`, `Email: ${g("email")}`, `Company: ${g("company")}`, `Repo: ${g("repo")}`, `Playwright tests: ${g("size")}`, "",
      g("msg"),
    ].filter((l) => l !== false && l !== null).join("\n");
    location.href = `mailto:${TO}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    document.getElementById("okmsg").style.display = "block";
  };
  form.addEventListener("submit", (e) => { e.preventDefault(); send(false); });
  document.getElementById("bookbtn").addEventListener("click", () => send(true));
})();

// hero preview: recorded run (examples/demo, 1 Jan 2027), interactive
(() => {
  const pv = document.getElementById("pv"); if (!pv) return;
  const tabs = [...pv.querySelectorAll(".pv-tabs button")], panes = [...pv.querySelectorAll(".pv-pane")];
  let cur = 0, auto = true, timer;
  const show = (i) => { cur = i; tabs.forEach((t, j) => { t.classList.toggle("on", j === i); t.setAttribute("aria-selected", j === i); }); panes.forEach((p, j) => p.classList.toggle("on", j === i)); };
  tabs.forEach((t, i) => t.addEventListener("click", () => { auto = false; clearInterval(timer); show(i); }));
  const info = document.getElementById("pv-info");
  pv.querySelectorAll(".pv-pix").forEach((row) => {
    const side = row.parentElement.querySelector("span").textContent;
    [...row.dataset.seq].forEach((c, n) => {
      const i = document.createElement("i"); i.className = c === "f" ? "f" : ""; i.tabIndex = 0;
      i.setAttribute("aria-label", `${side} run ${n + 1}: ${c === "f" ? "failed" : "passed"}`);
      const pick = () => { auto = false; clearInterval(timer); pv.querySelectorAll(".pv-pix i").forEach((x) => x.classList.remove("sel")); i.classList.add("sel");
        info.innerHTML = c === "f" ? `<b style="color:var(--shu)">${side} · run ${n + 1} failed.</b> Expected "Loaded", received "Loading...": the page hadn't finished.` : `<b style="color:var(--ok)">${side} · run ${n + 1} passed.</b> ${side === "after" ? "The assertion waited until the page said Loaded." : "The page happened to load within 800 ms this time."}`; };
      i.addEventListener("click", pick); i.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
      row.appendChild(i);
    });
  });
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) timer = setInterval(() => { if (auto) show((cur + 1) % tabs.length); }, 4200);
  pv.addEventListener("mouseenter", () => (auto = false)); pv.addEventListener("focusin", () => (auto = false));
})();
