// Frontend logic: debounced suggestions, keyboard nav, search submit, trending.
const $ = (id) => document.getElementById(id);
const qEl = $("q"), dd = $("dropdown"), statusEl = $("status"),
      sourceEl = $("source"), answerEl = $("answer"), trendingEl = $("trending");

let items = [];        // current suggestions
let active = -1;       // keyboard-highlighted index
let debounceTimer = null;

function mode() {
  return document.querySelector('input[name="mode"]:checked').value;
}

// ---- suggestions (debounced) ----
qEl.addEventListener("input", () => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(fetchSuggestions, 150); // debounce: avoid a call per keystroke
});

document.querySelectorAll('input[name="mode"]').forEach(r =>
  r.addEventListener("change", fetchSuggestions));

async function fetchSuggestions() {
  const q = qEl.value.trim();
  if (!q) { hideDropdown(); sourceEl.textContent = "idle"; sourceEl.className = "badge"; return; }
  statusEl.textContent = "loading…"; statusEl.className = "status";
  try {
    const res = await fetch(`/suggest?q=${encodeURIComponent(q)}&mode=${mode()}`);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    items = data.suggestions || [];
    active = -1;
    renderDropdown();
    const hit = data.source === "cache";
    sourceEl.textContent = data.source === "cache" ? `cache HIT · ${data.node}`
                         : data.source === "trie" ? `cache MISS → trie · ${data.node || ""}`
                         : data.source;
    sourceEl.className = "badge " + (hit ? "hit" : data.source === "trie" ? "miss" : "");
    statusEl.textContent = items.length ? "" : "no matches";
  } catch (e) {
    statusEl.textContent = "Error fetching suggestions: " + e.message;
    statusEl.className = "status err";
    hideDropdown();
  }
}

// magnifier icon reused inside each suggestion row
const ROW_ICO = '<svg class="ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"></circle><path d="m21 21-4.3-4.3"></path></svg>';

// bold the matched prefix at the start of a suggestion
function highlight(text, prefix) {
  const safe = escapeHtml(text);
  if (prefix && text.toLowerCase().startsWith(prefix.toLowerCase())) {
    const n = prefix.length;
    return `<mark>${escapeHtml(text.slice(0, n))}</mark>${escapeHtml(text.slice(n))}`;
  }
  return safe;
}

function renderDropdown() {
  if (!items.length) { hideDropdown(); return; }
  const prefix = qEl.value.trim();
  dd.innerHTML = items.map((it, i) =>
    `<div class="item ${i === active ? "active" : ""}" data-i="${i}">
       <span class="q">${ROW_ICO}<span class="txt">${highlight(it.query, prefix)}</span></span>
       <span class="c">${it.count.toLocaleString()}</span>
     </div>`).join("");
  dd.style.display = "block";
  dd.querySelectorAll(".item").forEach(el =>
    el.addEventListener("mousedown", (ev) => { ev.preventDefault(); submit(items[+el.dataset.i].query); }));
}

function hideDropdown() { dd.style.display = "none"; items = []; active = -1; }

// ---- keyboard navigation ----
qEl.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(active + 1, items.length - 1); renderDropdown(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(active - 1, -1); renderDropdown(); }
  else if (e.key === "Enter") {
    e.preventDefault();
    submit(active >= 0 ? items[active].query : qEl.value.trim());
  } else if (e.key === "Escape") { hideDropdown(); }
});

$("go").addEventListener("click", () => submit(qEl.value.trim()));

// ---- submit search ----
async function submit(query) {
  if (!query) return;
  qEl.value = query;
  hideDropdown();
  try {
    const res = await fetch("/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    answerEl.style.display = "block";
    answerEl.style.color = "";
    answerEl.style.background = "";
    answerEl.style.borderColor = "";
    answerEl.textContent = `✓ ${data.message}: "${query}"`;
    setTimeout(() => loadTrending(), 400); // reflect new activity soon
  } catch (e) {
    answerEl.style.display = "block";
    answerEl.style.color = "#ff8e8e";
    answerEl.style.background = "rgba(255,80,80,.10)";
    answerEl.style.borderColor = "rgba(255,80,80,.35)";
    answerEl.textContent = "Error submitting search: " + e.message;
  }
}

// ---- trending panel ----
async function loadTrending() {
  try {
    const res = await fetch("/trending?n=10");
    const data = await res.json();
    const list = data.trending || [];
    trendingEl.innerHTML = list.length
      ? list.map((t, i) =>
          `<div class="trend">
             <span class="l"><span class="rk">${i + 1}</span><span class="t">${escapeHtml(t.query)}</span></span>
             <span class="s">${t.score}</span>
           </div>`).join("")
      : '<div class="trend"><span class="l"><span class="t">No activity yet — submit some searches.</span></span></div>';
  } catch (e) {
    trendingEl.innerHTML = `<div class="trend"><span class="l"><span class="t">trending unavailable</span></span></div>`;
  }
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

document.addEventListener("click", (e) => { if (!dd.contains(e.target) && e.target !== qEl) hideDropdown(); });
loadTrending();
setInterval(loadTrending, 5000); // periodic refresh
