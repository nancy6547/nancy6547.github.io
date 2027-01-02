// Scan any public GitHub repo's Playwright tests with antei's real scanner, in the visitor's browser.
// Two GitHub API calls (repo + file tree), then raw file downloads. Nothing is sent to antei.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const form = $("#scan-form"); if (!form) return;
  const input = $("#repo"), out = $("#scan-out"), prog = $("#scan-prog");
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const MAX_FILES = 250, POOL = 8;
  let busy = false;

  const loadScanner = () => window.antei ? Promise.resolve() : new Promise((ok, bad) => {
    const s = document.createElement("script"); s.src = "antei-browser.js"; s.onload = ok; s.onerror = () => bad(new Error("Couldn't load the scanner.")); document.head.appendChild(s);
  });

  function parseRepo(v) {
    v = v.trim().replace(/\.git$/, "").replace(/\/+$/, "");
    const m = v.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)/i) || v.match(/^([\w.-]+)\/([\w.-]+)$/);
    return m ? { owner: m[1], name: m[2] } : null;
  }

  async function gh(url) {
    const r = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
    if (r.status === 404) throw new Error("That repo doesn't exist or isn't public.");
    if (r.status === 403 || r.status === 429) {
      const reset = Number(r.headers.get("x-ratelimit-reset")) * 1000;
      const mins = reset ? Math.max(1, Math.ceil((reset - Date.now()) / 60000)) : null;
      throw new Error(`GitHub allows about 60 anonymous lookups an hour per network, and yours has used them up${mins ? `. It resets in about ${mins} minute${mins === 1 ? "" : "s"}` : ""}. Repos you already scanned still work for an hour, or scan locally right now with: npx @nancys6549/antei audit`);
    }
    if (!r.ok) throw new Error(`GitHub answered ${r.status}.`);
    return r.json();
  }

  const TEST_RE = /\.(spec|e2e|test)\.(t|j)sx?$|\.e2e\.(t|j)s$/i;
  const rank = (p) => (/playwright/i.test(p) ? 0 : /(^|\/)e2e(s)?\//i.test(p) || /\.e2e\./i.test(p) ? 1 : /\.spec\./i.test(p) ? 2 : 3);
  const isPlaywright = (src) => /@playwright\/test|\bpage\.(goto|locator|getBy\w+|click|fill|waitFor\w*)\(/.test(src);

  function step(t, pct) { prog.hidden = false; prog.innerHTML = `<div class="sp-bar"><i style="width:${pct}%"></i></div><span>${esc(t)}</span>`; }

  async function run(repoStr, push = true) {
    if (busy) return; const repo = parseRepo(repoStr);
    if (!repo) { out.innerHTML = `<p class="sc-err">Paste a GitHub link like <code>github.com/owner/repo</code>.</p>`; return; }
    busy = true; form.querySelector("button").disabled = true; out.innerHTML = "";
    if (push) history.replaceState(null, "", `?repo=${repo.owner}/${repo.name}`);
    const t0 = performance.now();
    try {
      step("Loading antei's scanner…", 4); await loadScanner();
      step(`Reading ${repo.owner}/${repo.name}…`, 10);
      // one GitHub API call per scan (anonymous limit: 60 an hour per network), cached for an hour
      const ck = `antei-tree:${repo.owner}/${repo.name}`.toLowerCase(); let tree = null;
      try { const c = JSON.parse(localStorage.getItem(ck) || "null"); if (c && Date.now() - c.at < 3600e3) tree = c.tree; } catch {}
      if (!tree) { tree = await gh(`https://api.github.com/repos/${repo.owner}/${repo.name}/git/trees/HEAD?recursive=1`); try { localStorage.setItem(ck, JSON.stringify({ at: Date.now(), tree: { sha: tree.sha, truncated: tree.truncated, tree: tree.tree.filter((e) => e.type === "blob" && TEST_RE.test(e.path)).map((e) => ({ path: e.path, type: e.type })) } })); } catch {} }
      const branch = "default branch";
      const sha = tree.sha;
      let cands = tree.tree.filter((e) => e.type === "blob" && TEST_RE.test(e.path) && !/node_modules|\/dist\/|\/build\//.test(e.path));
      cands.sort((a, b) => rank(a.path) - rank(b.path) || a.path.localeCompare(b.path));
      const totalCands = cands.length; cands = cands.slice(0, MAX_FILES);
      if (!cands.length) throw new Error("No test files found in this repo.");

      const files = []; let done = 0, i = 0;
      const worker = async () => {
        while (i < cands.length) {
          const e = cands[i++];
          try {
            const r = await fetch(`https://raw.githubusercontent.com/${repo.owner}/${repo.name}/${sha}/${e.path.split("/").map(encodeURIComponent).join("/")}`);
            if (r.ok) { const text = await r.text(); if (isPlaywright(text)) files.push({ path: e.path, text }); }
          } catch {}
          done++; step(`Downloading test files… ${done} of ${cands.length}`, 12 + Math.round((done / cands.length) * 70));
        }
      };
      await Promise.all(Array.from({ length: POOL }, worker));
      if (!files.length) throw new Error("This repo has test files, but none of the ones checked use Playwright.");

      step(`Scanning ${files.length} Playwright files…`, 88);
      await new Promise((r) => setTimeout(r, 30));
      const a = window.antei, results = [], byRule = {};
      let lines = 0, t1 = performance.now(), errors = 0;
      for (const f of files) {
        lines += f.text.split("\n").length;
        let fs = [];
        try { fs = a.scanSource(f.text, f.path).filter((x) => !x.intentional); } catch { errors++; continue; }
        for (const x of fs) byRule[x.rule] = (byRule[x.rule] || 0) + 1;
        if (fs.length) results.push({ ...f, findings: fs, risk: a.riskScore(fs) });
      }
      const scanMs = Math.round(performance.now() - t1);
      results.sort((x, y) => y.risk - x.risk || y.findings.length - x.findings.length);
      render({ repo, branch, sha, files, results, byRule, lines, scanMs, totalMs: Math.round(performance.now() - t0), truncated: tree.truncated || totalCands > MAX_FILES, totalCands, errors });
    } catch (e) {
      out.innerHTML = `<p class="sc-err">${esc(e.message || e)}</p>`;
    } finally { prog.hidden = true; busy = false; form.querySelector("button").disabled = false; }
  }

  function render(d) {
    const a = window.antei, n = d.results.reduce((s, r) => s + r.findings.length, 0);
    const blob = (p, l) => `https://github.com/${d.repo.owner}/${d.repo.name}/blob/${d.sha}/${p.split("/").map(encodeURIComponent).join("/")}#L${l}`;
    const rules = Object.entries(d.byRule).sort((x, y) => y[1] - x[1]);
    const max = rules.length ? rules[0][1] : 1;
    const sevOf = (r) => (a.RULES[r] || {}).severity || "medium";
    const titleOf = (r) => (a.RULES[r] || {}).title || r;
    const share = location.origin + location.pathname + `?repo=${d.repo.owner}/${d.repo.name}`;
    out.innerHTML = `
    <div class="sc-card sc-sum">
      <div class="sc-repo"><span class="sc-dot"></span><a href="https://github.com/${esc(d.repo.owner)}/${esc(d.repo.name)}" target="_blank" rel="noopener">${esc(d.repo.owner)}/${esc(d.repo.name)}</a><span class="sc-meta">commit ${esc(d.sha.slice(0, 7))}</span></div>
      <div class="sc-stats">
        <div><b>${d.files.length}</b><span>Playwright files</span></div>
        <div><b>${d.lines.toLocaleString("en-US")}</b><span>lines read</span></div>
        <div><b class="${n ? "hot" : "ok"}">${n}</b><span>likely flaky spots</span></div>
        <div><b>${d.results.length}</b><span>files affected</span></div>
        <div><b>${d.scanMs} ms</b><span>scan time</span></div>
      </div>
      ${rules.length ? `<div class="sc-rules">${rules.map(([r, c]) => `<div class="sc-rule"><span class="nm"><i class="sev ${sevOf(r)}"></i>${esc(titleOf(r))}</span><span class="meter"><i style="width:${Math.max(4, (c / max) * 100)}%"></i></span><b>${c}</b></div>`).join("")}</div>` : `<p class="sc-good">No known flaky patterns found. That's a good sign, but a clean scan can't prove a test never flakes. Only repeated runs can.</p>`}
      <div class="sc-actions"><button class="btn sm" id="sc-share">Copy link to these results</button><a class="btn sm ghost" href="contact.html?topic=free&repo=${encodeURIComponent(d.repo.owner + "/" + d.repo.name)}">Verify them on real runs</a></div>
      ${d.truncated ? `<p class="sc-note">Big repo: antei read the first ${Math.min(d.totalCands, MAX_FILES)} of ${d.totalCands} test files${d.totalCands > MAX_FILES ? "" : " GitHub listed"}, Playwright folders first. Run <code>npx @nancys6549/antei scan</code> locally for all of them.</p>` : ""}
    </div>
    ${d.results.slice(0, 40).map((r, idx) => `
    <details class="sc-card sc-file" style="--i:${Math.min(idx, 12)}" ${idx < 2 ? "open" : ""}>
      <summary><span class="risk ${r.risk >= 40 ? "hi" : r.risk >= 15 ? "md" : "lo"}">${r.risk}</span><span class="pth">${esc(r.path)}</span><span class="cnt">${r.findings.length} finding${r.findings.length === 1 ? "" : "s"}</span></summary>
      ${r.findings.slice(0, 8).map((f) => { const sg = (() => { try { return a.suggestionFor(f, r.text); } catch { return null; } })(); const src = r.text.split("\n")[f.line - 1] || "";
        return `<div class="sc-f"><div class="hd"><i class="sev ${sevOf(f.rule)}"></i><b>${esc(titleOf(f.rule))}</b><a href="${blob(r.path, f.line)}" target="_blank" rel="noopener">line ${f.line} ↗</a></div>
        <pre class="src"><span class="ln">${f.line}</span>${esc(src.trim())}</pre><p>${esc(f.message)}</p>${sg ? `<pre class="sg">${esc(sg)}</pre>` : ""}</div>`; }).join("")}
      ${r.findings.length > 8 ? `<div class="sc-f"><p>…and ${r.findings.length - 8} more in this file. <a href="https://github.com/${esc(d.repo.owner)}/${esc(d.repo.name)}/blob/${d.sha}/${r.path.split("/").map(encodeURIComponent).join("/")}" target="_blank" rel="noopener">Open the file ↗</a></p></div>` : ""}
    </details>`).join("")}
    ${d.results.length > 40 ? `<p class="sc-note">Showing the 40 riskiest files of ${d.results.length}.</p>` : ""}
    <p class="sc-note">Scanned in your browser with antei v${esc(a.version)} in ${(d.totalMs / 1000).toFixed(1)} s. Nothing was uploaded. A finding is a likely cause, not proof. <code>npx @nancys6549/antei verify &lt;spec&gt;</code> measures it on real runs.</p>`;
    $("#sc-share").addEventListener("click", async (e) => { try { await navigator.clipboard.writeText(share); e.target.textContent = "Link copied"; } catch { prompt("Copy this link", share); } });
    out.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  form.addEventListener("submit", (e) => { e.preventDefault(); run(input.value); });
  document.querySelectorAll("[data-repo]").forEach((b) => b.addEventListener("click", () => { input.value = b.dataset.repo; run(b.dataset.repo); }));
  const q = new URLSearchParams(location.search).get("repo");
  if (q) { input.value = q; run(q, false); }
})();
