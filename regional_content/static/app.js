"use strict";

const state = { project: null, lang: null, filter: "all", focus: 0, editing: null, commenting: null };
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const fmtTime = (iso) => String(iso || "").replace("T", " ").replace(/:\d\dZ$/, " UTC");

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 2600);
}

// Where the API lives. Empty: the same server that serves this page. See static/config.js.
const API_BASE = String((window.LIPI_CONFIG && window.LIPI_CONFIG.apiBase) || "").trim().replace(/\/+$/, "");

// A random id for this browser, so a shared public server keeps each browser's projects apart. Not an account.
function workspaceId() {
  let id = localStorage.getItem("lipi-workspace");
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(id || "")) {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("lipi-workspace", id);
  }
  return id;
}

/* ---------- your Claude API key (bring your own key) ----------
   Kept in this browser only: sessionStorage by default, localStorage when "Remember on this device" is ticked.
   It is sent only with AI requests (Generate with Claude), in the X-Anthropic-Key header. Never logged, never
   put in a URL, never shown again after saving. */
const KEY_NAME = "lipi-claude-key";
const claudeKey = {
  get() { return sessionStorage.getItem(KEY_NAME) || localStorage.getItem(KEY_NAME) || ""; },
  remembered() { return Boolean(localStorage.getItem(KEY_NAME)); },
  save(value, remember) {
    this.forget();
    (remember ? localStorage : sessionStorage).setItem(KEY_NAME, value);
  },
  forget() { sessionStorage.removeItem(KEY_NAME); localStorage.removeItem(KEY_NAME); },
};
let serverKey = false; // the server's owner opted in to a server-wide key (USE_SERVER_KEY=1)

function canUseClaude() { return Boolean(claudeKey.get()) || serverKey; }

function renderKeyState() {
  const has = Boolean(claudeKey.get());
  const mode = has ? "key" : (serverKey ? "server" : "template");
  const pill = { key: "Using your key", server: "Using the server's key", template: "Template mode" }[mode];
  $("#key-btn").dataset.mode = mode;
  $("#key-pill-text").textContent = pill;
  const status = $("#key-status");
  status.dataset.mode = mode;
  status.textContent = has
    ? `Using your key, saved ${claudeKey.remembered() ? "on this device" : "for this tab only"}.`
    : (serverKey ? "No key saved. This server uses its own key for Claude." : "Template mode: no key saved.");
  $("#key-remove").hidden = !has;
  const line = $("#mode-line");
  const wantsClaude = $("#provider").value === "anthropic";
  line.dataset.mode = canUseClaude() ? "key" : "template";
  $("#mode-text").textContent = canUseClaude()
    ? (wantsClaude ? `${pill}: Claude writes the drafts. Usage is billed to ${has ? "your" : "the server's"} Anthropic account.`
      : `${pill}. Choose Claude above for AI-written drafts.`)
    : "Template mode: add your Claude key for AI-written results.";
  $("#mode-key-btn").textContent = has ? "Change your key" : "Add your Claude key";
  $("#mode-key-btn").hidden = serverKey && !has;
}

let keyOpener = null;
function openKeyDialog(ev) {
  keyOpener = ev && ev.currentTarget ? ev.currentTarget : document.activeElement;
  const dlg = $("#key-dialog");
  $("#api-key").value = ""; // never prefilled
  $("#api-key").removeAttribute("aria-invalid");
  $("#api-key-error").hidden = true;
  $("#api-key-remember").checked = claudeKey.remembered();
  renderKeyState();
  dlg.returnValue = "";
  dlg.showModal();
  $("#api-key").focus();
}

function keyError(msg) {
  const e = $("#api-key-error");
  e.textContent = msg;
  e.hidden = false;
  $("#api-key").setAttribute("aria-invalid", "true");
  $("#api-key").focus();
}

$("#key-form").addEventListener("submit", (ev) => {
  if (ev.submitter && ev.submitter.value === "cancel") return;
  ev.preventDefault();
  const value = $("#api-key").value.trim();
  const saved = claudeKey.get();
  if (!value && saved) { // only "Remember on this device" changed
    claudeKey.save(saved, $("#api-key-remember").checked);
    renderKeyState();
    $("#key-dialog").close("save");
    toast($("#api-key-remember").checked ? "Your key is remembered on this device." : "Your key is kept for this tab only.");
    return;
  }
  if (!value) { keyError("Paste your API key. It starts with sk-ant-."); return; }
  if (/\s/.test(value) || value.length < 8) { keyError("That does not look like an API key. Copy it again from platform.claude.com/settings/keys."); return; }
  claudeKey.save(value, $("#api-key-remember").checked);
  $("#api-key").value = "";
  $("#provider").value = "anthropic";
  renderKeyState();
  $("#key-dialog").close("save");
  toast(value.startsWith("sk-ant-") ? "Key saved. Claude will write your next draft."
    : "Key saved. It does not start with sk-ant-, so check it if Claude refuses it.");
});
$("#api-key").addEventListener("input", () => {
  if (!$("#api-key-error").hidden) { $("#api-key-error").hidden = true; $("#api-key").removeAttribute("aria-invalid"); }
});
$("#key-remove").addEventListener("click", () => {
  claudeKey.forget();
  if (!serverKey) $("#provider").value = "demo";
  renderKeyState();
  $("#key-dialog").close("remove");
  toast("Key removed from this browser. You are in template mode.");
});
$("#key-dialog").addEventListener("close", () => { keyOpener?.focus?.(); keyOpener = null; });

/* ---------- API ---------- */

async function api(path, opts = {}) {
  const res = await fetch(API_BASE + path, { ...opts,
    headers: { "Content-Type": "application/json", "X-Lipi-Workspace": workspaceId(), ...(opts.headers || {}) } });
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : null;
  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
  return data;
}

function reviewer() {
  const name = $("#reviewer").value.trim();
  if (!name) {
    $("#reviewer").focus();
    toast("Enter your name in 'Reviewing as' first. It goes into the review log.");
    return null;
  }
  localStorage.setItem("rc-reviewer", name);
  return name;
}

/* ---------- projects ---------- */

async function loadProjects(selectId) {
  const items = await api("/api/projects");
  const picker = $("#project-picker");
  picker.innerHTML = items.length
    ? items.map((p) => `<option value="${esc(p.id)}">${esc(p.title)} (${p.progress.percent}% decided)</option>`).join("")
    : `<option value="">No projects yet</option>`;
  const id = selectId || localStorage.getItem("rc-project") || (items[0] && items[0].id);
  if (id && items.some((p) => p.id === id)) {
    picker.value = id;
    await openProject(id);
  } else {
    showBrief();
  }
}

async function openProject(id) {
  state.project = await api(`/api/projects/${id}`);
  localStorage.setItem("rc-project", id);
  const langs = state.project.brief.languages;
  if (!langs.includes(state.lang)) state.lang = langs[0];
  state.focus = 0;
  $("#brief-panel").hidden = true;
  $("#intro").hidden = true;
  $("#review").hidden = false;
  $("#project-title").textContent =
    `${state.project.title}: ${formatLabel(state.project.brief.format)}, drafted by the ${state.project.provider} provider`;
  render();
}

// focus: true when the person asked for the brief (New brief), so the page moves to it.
async function showBrief(focus) {
  $("#brief-panel").hidden = false;
  $("#review").hidden = !state.project;
  $("#intro").hidden = Boolean(state.project);
  $("#cancel-brief-btn").hidden = !state.project;
  setStep("brief");
  if (!$("#brief-json").value.trim()) {
    const sample = await api("/api/sample-brief");
    $("#brief-json").value = JSON.stringify(sample, null, 2);
  }
  syncFromJson();
  if (focus === true) {
    $("#brief-panel").scrollIntoView({ block: "start" });
    $("#brief-h").focus({ preventScroll: true });
  }
}

async function generate() {
  const errBox = $("#brief-error");
  errBox.hidden = true;
  let brief;
  try { brief = JSON.parse($("#brief-json").value); } catch (e) {
    $("#code-box").open = true;
    errBox.textContent = `The brief code has a mistake, so it cannot be read: ${e.message}. Fix it under "Edit the brief as code".`;
    errBox.hidden = false;
    return;
  }
  const missing = missingFields(brief);
  if (missing.length) {
    errBox.textContent = `Fill in ${missing.map((m) => m.label).join(", ")} before you generate the draft.`;
    errBox.hidden = false;
    $(`#${missing[0].id}`).focus();
    return;
  }
  const btn = $("#generate-btn");
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  btn.textContent = "Generating draft…";
  setStep("draft");
  const provider = $("#provider").value;
  if (provider === "anthropic" && !canUseClaude()) {
    setStep("brief");
    errBox.textContent = "Add your Claude API key to generate with Claude, or choose the template phrase bank.";
    errBox.hidden = false;
    resetGenerate();
    openKeyDialog();
    return;
  }
  // The key goes only with this AI request, in a header, never in the URL or the body.
  const key = provider === "anthropic" ? claudeKey.get() : "";
  try {
    const project = await api("/api/projects", { method: "POST",
      headers: key ? { "X-Anthropic-Key": key } : {},
      body: JSON.stringify({ brief, provider }) });
    await loadProjects(project.id);
    toast(`Draft generated: ${project.lines.length} lines to review.`);
    $("#review").scrollIntoView({ block: "start" });
  } catch (e) {
    errBox.textContent = e.message;
    errBox.hidden = false;
    setStep("brief");
  } finally {
    resetGenerate();
  }
}

function resetGenerate() {
  const btn = $("#generate-btn");
  btn.disabled = false;
  btn.removeAttribute("aria-busy");
  btn.textContent = "Generate draft";
}

/* ---------- brief form (two-way with the JSON code) ---------- */

const FORMAT_LABELS = {
  social_post: "Social post", ad_copy: "Ad copy", product_description: "Product description",
  whatsapp_message: "WhatsApp message", short_article: "Short article",
};
const meta = {
  formats: Object.keys(FORMAT_LABELS),
  limits: { social_post: 280, ad_copy: 125, product_description: 400, whatsapp_message: 160, short_article: 600 },
};
const LANG_ORDER = ["te", "hi", "ta"];
const LANG_INFO = { te: ["తెలుగు", "Telugu"], hi: ["हिन्दी", "Hindi"], ta: ["தமிழ்", "Tamil"] };
let lastGoodBrief = {};

function formatLabel(fmt) { return FORMAT_LABELS[fmt] || String(fmt || "").replace(/_/g, " "); }
const splitList = (v) => v.split(",").map((x) => x.trim()).filter(Boolean);

function fillFormats() {
  $("#f-format").innerHTML = meta.formats.map((f) =>
    `<option value="${esc(f)}">${esc(formatLabel(f))}${meta.limits[f] ? ` (up to ${meta.limits[f]} characters a line)` : ""}</option>`).join("");
}

function missingFields(b) {
  const need = [["topic", "f-topic", "Topic"], ["audience", "f-audience", "Who it is for"],
    ["tone", "f-tone", "Tone"], ["format", "f-format", "Format"]];
  const out = need.filter(([k]) => !String(b[k] || "").trim()).map(([, id, label]) => ({ id, label }));
  const facts = Array.isArray(b.key_facts) ? b.key_facts.filter((f) => String(f).trim()) : [];
  if (!facts.length) out.push({ id: "f-facts", label: "at least one key fact" });
  return out;
}

function briefToForm(b) {
  for (const el of document.querySelectorAll("#brief-form [data-key]")) {
    const k = el.dataset.key;
    if (k === "key_facts") el.value = (b.key_facts || []).join("\n");
    else if (k === "banned_words") el.value = (b.banned_words || []).join(", ");
    else if (k === "keep") el.value = (b.glossary || []).filter((g) => (g.mode || "keep") === "keep").map((g) => g.term).join(", ");
    else if (k === "format") {
      if (b.format && !meta.formats.includes(b.format)) {
        meta.formats.push(b.format);
        fillFormats();
      }
      el.value = b.format || "";
    } else el.value = b[k] ?? "";
  }
  const langs = Array.isArray(b.languages) && b.languages.length ? b.languages : LANG_ORDER;
  document.querySelectorAll("[data-lang-pick]").forEach((c) => { c.checked = langs.includes(c.value); });
  const fixed = (b.glossary || []).filter((g) => g.mode === "fixed");
  $("#fixed-terms").innerHTML = fixed.length
    ? `Fixed translations, set under "Edit the brief as code": ${fixed.map((g) => `<b>${esc(g.term)}</b> becomes ${
      Object.entries(g.translations || {}).map(([l, t]) => `<span lang="${esc(l)}">${esc(t)}</span>`).join(", ")}`).join("; ")}.`
    : "";
}

function formToBrief() {
  const b = { ...lastGoodBrief };
  for (const el of document.querySelectorAll("#brief-form [data-key]")) {
    const k = el.dataset.key;
    if (k === "key_facts") b.key_facts = el.value.split("\n").map((x) => x.trim()).filter(Boolean);
    else if (k === "banned_words") b.banned_words = splitList(el.value);
    else if (k === "keep") {
      const old = (lastGoodBrief.glossary || []);
      const keep = splitList(el.value).map((term) => old.find((g) => g.term === term && (g.mode || "keep") === "keep") || { term, mode: "keep" });
      b.glossary = [...keep, ...old.filter((g) => g.mode === "fixed")];
    } else b[k] = el.value.trim();
  }
  b.languages = [...document.querySelectorAll("[data-lang-pick]:checked")].map((c) => c.value);
  return b;
}

function syncFromJson() {
  const err = $("#json-error");
  try {
    const b = JSON.parse($("#brief-json").value || "{}");
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error("the brief must be one { } object");
    lastGoodBrief = b;
    err.hidden = true;
    briefToForm(b);
    renderSummary(b);
  } catch (e) {
    err.textContent = `This code cannot be read yet (${e.message}). The form keeps your last readable brief.`;
    err.hidden = false;
  }
}

function syncFromForm() {
  const b = formToBrief();
  lastGoodBrief = b;
  $("#brief-json").value = JSON.stringify(b, null, 2);
  $("#json-error").hidden = true;
  renderSummary(b);
}

function renderSummary(b) {
  const langs = Array.isArray(b.languages) && b.languages.length ? b.languages.filter((l) => LANG_INFO[l]) : LANG_ORDER;
  const facts = Array.isArray(b.key_facts) ? b.key_facts.filter((f) => String(f).trim()).length : 0;
  const perLang = (String(b.product || "").trim() ? 1 : 0) + facts + (String(b.cta || "").trim() ? 1 : 0);
  $("#sum-lines").textContent = perLang * langs.length;
  $("#sum-lines-text").textContent = `lines to review: ${perLang} in each of ${langs.length} language${langs.length === 1 ? "" : "s"}`;
  const picked = Array.isArray(b.languages) && b.languages.length;
  $("#sum-langs").innerHTML = langs.map((l) =>
    `<span data-l="${l}"><span class="serif" lang="${l}">${esc(LANG_INFO[l][0])}</span> ${esc(LANG_INFO[l][1])}</span>`).join("")
    + (picked ? "" : `<p class="hint">No language ticked, so all three are drafted.</p>`);
  const limit = meta.limits[b.format];
  const items = [
    "An English reading (back-translation) beside every line",
    "Checks on every line: script, numbers and prices, brand terms, banned words",
  ];
  if (limit) items.push(`Up to ${limit} characters a line for a ${formatLabel(b.format).toLowerCase()}`);
  const banned = Array.isArray(b.banned_words) ? b.banned_words.length : 0;
  if (banned) items.push(`${banned} word${banned === 1 ? "" : "s"} you never want used, flagged if they appear`);
  $("#sum-list").innerHTML = items.map((t) => `<li>${esc(t)}</li>`).join("");
}

/* ---------- hero sample (demo phrase bank output for the sample brief) ---------- */

const HERO = {
  fact: {
    en: "Made with whole millets and no added sugar.",
    why: "The Hindi reading says \u201ccoarse grains\u201d for millets. The back-translation is where a reviewer spots a word choice to check.",
    out: {
      te: ["పూర్తి చిరుధాన్యాలతో, అదనపు చక్కెర లేకుండా తయారు చేయబడింది.", "Made with whole millets, without added sugar."],
      hi: ["साबुत मोटे अनाज से बना, बिना अतिरिक्त चीनी के।", "Made from whole coarse grains, without extra sugar."],
      ta: ["முழு சிறுதானியங்களால், கூடுதல் சர்க்கரை இல்லாமல் தயாரிக்கப்பட்டது.", "Made with whole millets, without added sugar."],
    },
  },
  price: {
    en: "Now just ₹249 for a 500 gram pack.",
    why: "Numbers and prices are checked: ₹249 and 500 must appear exactly as in the English, in the same digits.",
    out: {
      te: ["ఇప్పుడు 500 గ్రాముల ప్యాక్ కేవలం ₹249 మాత్రమే.", "Now a 500 gram pack is only ₹249."],
      hi: ["अब 500 ग्राम का पैक सिर्फ़ ₹249 में।", "Now a 500 gram pack for just ₹249."],
      ta: ["இப்போது 500 கிராம் பேக் வெறும் ₹249 மட்டுமே.", "Now a 500 gram pack is just ₹249."],
    },
  },
  cta: {
    en: "Order today!",
    why: "Every line is checked against the format's length limit, 160 characters for a WhatsApp message.",
    out: {
      te: ["ఈరోజే ఆర్డర్ చేయండి!", "Order today itself!"],
      hi: ["आज ही ऑर्डर करें!", "Order today itself!"],
      ta: ["இன்றே ஆர்டர் செய்யுங்கள்!", "Order today itself!"],
    },
  },
};

function showHero(id, swap) {
  const h = HERO[id];
  document.querySelectorAll("[data-hero]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.hero === id)));
  $("#hero-en").textContent = h.en;
  $("#hero-why").textContent = h.why;
  const outs = $("#hero-outs");
  outs.innerHTML = LANG_ORDER.map((l) => `<div class="out" data-l="${l}">
      <p class="sname"><span class="serif" lang="${l}">${esc(LANG_INFO[l][0])}</span><span class="en">${esc(LANG_INFO[l][1])}</span></p>
      <p class="line serif" lang="${l}">${esc(h.out[l][0])}</p>
      <p class="reads"><b>Reads as:</b> ${esc(h.out[l][1])}</p>
    </div>`).join("");
  if (swap) { outs.classList.remove("swap"); void outs.offsetWidth; outs.classList.add("swap"); }
}

/* ---------- steps ---------- */

function setStep(name) {
  const order = ["brief", "draft", "review", "export"];
  const at = order.indexOf(name);
  document.querySelectorAll("#stepper li").forEach((li) => {
    const i = order.indexOf(li.dataset.step);
    li.classList.toggle("done", i < at);
    if (i === at) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
  });
}

/* ---------- rendering ---------- */

function langLines() {
  return state.project.lines.filter((l) => l.language === state.lang);
}

function visibleLines() {
  return langLines().filter((l) => {
    if (state.filter === "all") return true;
    if (state.filter === "issues") return l.checks.length > 0;
    return l.status === state.filter;
  });
}

function renderTabs() {
  const p = state.project;
  $("#lang-tabs").innerHTML = p.brief.languages.map((code) => {
    const info = p.languages[code];
    const pr = p.progress_by_language[code];
    return `<button type="button" role="tab" data-lang="${code}" data-l="${code}" aria-selected="${code === state.lang}"
      data-testid="tab-${code}"><span class="native serif" lang="${code}">${esc(info.native)}</span>${esc(info.name)}
      <span class="count">${pr.reviewed}/${pr.total}</span></button>`;
  }).join("");
}

function renderProgress() {
  const pr = state.project.progress;
  const gate = state.project.export_gate;
  const waiting = pr.edited ? `, ${pr.edited} edited and waiting for approval` : "";
  $("#progress-text").textContent =
    `${pr.reviewed} of ${pr.total} lines decided: ${pr.approved} approved, ${pr.rejected} rejected${waiting}.`;
  $("#progress-fill").style.width = `${pr.percent}%`;
  $("#progress-bar").setAttribute("aria-valuenow", pr.percent);
  $("#review").dataset.l = state.lang;
  if ($("#brief-panel").hidden) setStep(gate.unresolved === 0 && gate.approved > 0 ? "export" : "review");
  const opt = $(`#project-picker option[value="${state.project.id}"]`);
  if (opt) opt.textContent = `${state.project.title} (${pr.percent}% decided)`;
  $("#ribbon").innerHTML = langLines().map((l, i) =>
    `<button type="button" role="listitem" data-status="${l.status}" data-jump="${l.id}"
      class="${visibleLines()[state.focus]?.id === l.id ? "current" : ""}"
      title="Line ${l.index}: ${l.status}" aria-label="Line ${l.index}, ${l.status}"></button>`).join("");
  const st = $("#export-status");
  if (gate.unresolved === 0 && gate.approved > 0) {
    st.textContent = `Ready to export ${gate.approved} approved line(s).`;
    st.className = "export-status ready";
  } else if (gate.approved === 0) {
    st.textContent = "Nothing is approved yet. Approve lines to export them.";
    st.className = "export-status blocked";
  } else {
    st.textContent = `${gate.unresolved} line(s) still need a decision. Export is blocked until every line is approved or rejected, unless you choose a partial export.`;
    st.className = "export-status blocked";
  }
}

function checksHtml(line) {
  if (!line.checks.length) return `<ul class="checks"><li class="ok">All checks passed</li></ul>`;
  return `<ul class="checks" data-testid="checks-${line.id}">${line.checks.map((c) =>
    `<li class="sev-${c.severity}">${esc(c.message)}</li>`).join("")}</ul>`;
}

function actionsHtml(line) {
  const allowed = {
    pending: ["approve", "reject", "edit"], edited: ["approve", "reject", "edit", "reset"],
    approved: ["edit", "reject", "reset"], rejected: ["edit", "reset"],
  }[line.status];
  const label = { approve: "Approve", reject: "Reject", edit: "Edit", reset: "Back to pending" };
  const buttons = allowed.map((a) =>
    `<button type="button" class="${a}" data-action="${a}" data-line="${line.id}" data-testid="${a}-${line.id}">${label[a]}</button>`);
  buttons.push(`<button type="button" data-action="comment" data-line="${line.id}" data-testid="comment-${line.id}">Comment</button>`);
  let decided = "";
  if (line.status === "approved") decided = `<p class="decided">Approved by ${esc(line.approved_by)}, ${esc(fmtTime(line.approved_at))}</p>`;
  return `<div class="actions">${buttons.join("")}</div>${decided}`;
}

function targetCell(line) {
  const limit = state.project.length_limit;
  if (state.editing === line.id) {
    return `<div class="edit-box"><textarea data-edit="${line.id}" lang="${line.language}"
      aria-label="Edit translation for line ${line.index}" data-testid="edit-text-${line.id}">${esc(line.target)}</textarea>
      <label class="back-edit">English meaning of your edit (back-translation)
        <input type="text" data-back="${line.id}" value="${esc(line.back_translation_stale ? "" : line.back_translation)}"
          data-testid="edit-back-${line.id}"></label>
      <div class="row"><button type="button" class="primary" data-save="${line.id}" data-testid="save-${line.id}">Save edit</button>
      <button type="button" class="ghost" data-cancel="1">Cancel</button>
      <span class="charcount" data-count="${line.id}">${line.target.length}${limit ? ` / ${limit}` : ""} characters</span></div></div>`;
  }
  const badge = line.status === "approved" ? "" : `<span class="badge draft">Machine/draft translation, needs native review</span>`;
  const edited = line.edited && line.status !== "edited" ? `<span class="status edited">edited</span>` : "";
  return `<p class="target serif" lang="${line.language}">${esc(line.target)}</p>
    <div class="meta"><span class="status ${line.status}" data-testid="status-${line.id}">${line.status}</span>${edited}${badge}</div>
    ${checksHtml(line)}`;
}

function commentsHtml(line) {
  const list = line.comments.length
    ? `<ul class="comments">${line.comments.map((c) => `<li>${esc(c.by)}: ${esc(c.text)}</li>`).join("")}</ul>` : "";
  const box = state.commenting === line.id
    ? `<div class="comment-box"><input type="text" data-comment-input="${line.id}" placeholder="Comment, then press Enter"
        aria-label="Comment on line ${line.index}" data-testid="comment-text-${line.id}"></div>` : "";
  return list + box;
}

function renderLines() {
  const rows = visibleLines();
  if (state.focus >= rows.length) state.focus = Math.max(0, rows.length - 1);
  $("#empty-filter").hidden = rows.length > 0;
  $("#lines-body").innerHTML = rows.map((l, i) => `
    <tr data-id="${l.id}" data-status="${l.status}" data-testid="line-${l.id}" class="${i === state.focus ? "focused" : ""}">
      <td class="num">${l.index}</td>
      <td class="source">${esc(l.source)}</td>
      <td>${targetCell(l)}</td>
      <td class="back">${esc(l.back_translation)}${l.back_translation_stale
        ? `<p class="stale">This describes the machine draft, not the edit. Add the English meaning of your edit.</p>` : ""}</td>
      <td>${actionsHtml(l)}${commentsHtml(l)}</td>
    </tr>`).join("");
  const editor = document.querySelector("[data-edit]");
  if (editor) { editor.focus(); editor.setSelectionRange(editor.value.length, editor.value.length); }
  const cbox = document.querySelector("[data-comment-input]");
  if (cbox) cbox.focus();
}

function render() {
  renderTabs();
  renderLines();
  renderProgress();
  document.querySelectorAll("[data-filter]").forEach((b) =>
    b.classList.toggle("active", b.dataset.filter === state.filter));
}

/* ---------- actions ---------- */

function mergeResult(res) {
  const p = state.project;
  const i = p.lines.findIndex((l) => l.id === res.line.id);
  p.lines[i] = res.line;
  if (res.progress) {
    p.progress = res.progress;
    p.export_gate = res.export_gate;
    p.progress_by_language = res.progress_by_language;
  }
}

async function act(lineId, action, extra = {}) {
  const who = reviewer();
  if (!who) return;
  try {
    const res = await api(`/api/projects/${state.project.id}/lines/${lineId}/action`,
      { method: "POST", body: JSON.stringify({ action, reviewer: who, ...extra }) });
    mergeResult(res);
    state.editing = null;
    render();
  } catch (e) { toast(e.message); }
}

function saveEdit(lineId) {
  const text = document.querySelector(`[data-edit="${lineId}"]`).value;
  const back = document.querySelector(`[data-back="${lineId}"]`)?.value.trim() || "";
  const line = state.project.lines.find((l) => l.id === lineId);
  // Only send a back-translation when the reviewer changed it, so a stale one is still flagged.
  const extra = back && back !== line.back_translation ? { back_translation: back } : {};
  act(lineId, "edit", { text, ...extra });
}

async function comment(lineId, text) {
  const who = reviewer();
  if (!who || !text.trim()) return;
  try {
    mergeResult(await api(`/api/projects/${state.project.id}/lines/${lineId}/comment`,
      { method: "POST", body: JSON.stringify({ text, reviewer: who }) }));
    state.commenting = null;
    render();
    toast("Comment added.");
  } catch (e) { toast(e.message); }
}

async function doExport(fmt) {
  const errBox = $("#export-error");
  errBox.hidden = true;
  const partial = $("#allow-partial").checked ? "&allow_partial=1" : "";
  const res = await fetch(`${API_BASE}/api/projects/${state.project.id}/export?format=${fmt}${partial}`,
    { headers: { "X-Lipi-Workspace": workspaceId() } });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    errBox.textContent = data.error || `Export failed (${res.status}).`;
    errBox.hidden = false;
    return;
  }
  const blob = await res.blob();
  const name = (res.headers.get("content-disposition") || "").match(/filename="?([^";]+)"?/)?.[1] || `export.${fmt}`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast(`Exported ${name}.`);
}

/* ---------- events ---------- */

document.addEventListener("click", (ev) => {
  const t = ev.target.closest("button");
  if (!t) return;
  if (t.dataset.lang) { state.lang = t.dataset.lang; state.focus = 0; state.editing = null; render(); }
  else if (t.dataset.filter) { state.filter = t.dataset.filter; state.focus = 0; render(); }
  else if (t.dataset.jump) {
    state.filter = "all";
    state.focus = langLines().findIndex((l) => l.id === t.dataset.jump);
    render();
    document.querySelector(`tr[data-id="${t.dataset.jump}"]`)?.scrollIntoView({ block: "center" });
  }
  else if (t.dataset.action === "edit") { state.editing = t.dataset.line; state.commenting = null; renderLines(); }
  else if (t.dataset.action === "comment") { state.commenting = t.dataset.line; state.editing = null; renderLines(); }
  else if (t.dataset.action) act(t.dataset.line, t.dataset.action);
  else if (t.dataset.save) saveEdit(t.dataset.save);
  else if (t.dataset.cancel) { state.editing = null; renderLines(); }
  else if (t.dataset.export) doExport(t.dataset.export);
});

document.addEventListener("input", (ev) => {
  const id = ev.target.dataset.edit;
  if (!id) return;
  const limit = state.project.length_limit;
  const n = ev.target.value.length;
  const el = document.querySelector(`[data-count="${id}"]`);
  el.textContent = `${n}${limit ? ` / ${limit}` : ""} characters`;
  el.classList.toggle("over", Boolean(limit && n > limit));
});

document.addEventListener("keydown", (ev) => {
  if ($("#key-dialog")?.open) return;
  const inField = ["INPUT", "TEXTAREA", "SELECT"].includes(ev.target.tagName);
  if (ev.target.dataset.edit && ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
    ev.preventDefault();
    saveEdit(ev.target.dataset.edit);
    return;
  }
  if (ev.target.dataset.commentInput && ev.key === "Enter") {
    ev.preventDefault();
    comment(ev.target.dataset.commentInput, ev.target.value);
    return;
  }
  if (ev.key === "Escape" && (state.editing || state.commenting)) {
    state.editing = state.commenting = null;
    renderLines();
    return;
  }
  if (inField || ev.ctrlKey || ev.metaKey || ev.altKey || !state.project || $("#review").hidden) return;
  const rows = visibleLines();
  const line = rows[state.focus];
  const keys = {
    j: () => { state.focus = Math.min(rows.length - 1, state.focus + 1); },
    k: () => { state.focus = Math.max(0, state.focus - 1); },
    a: () => line && act(line.id, "approve"),
    r: () => line && act(line.id, "reject"),
    e: () => { if (line) state.editing = line.id; },
    c: () => { if (line) state.commenting = line.id; },
  };
  if (keys[ev.key]) {
    ev.preventDefault();
    const p = keys[ev.key]();
    if (!p) { renderLines(); renderProgress(); document.querySelector("tr.focused")?.scrollIntoView({ block: "nearest" }); }
  }
});

$("#project-picker").addEventListener("change", (e) => e.target.value && openProject(e.target.value));
$("#new-brief-btn").addEventListener("click", () => showBrief(true).catch((e) => toast(e.message)));
$("#cancel-brief-btn").addEventListener("click", () => {
  $("#brief-panel").hidden = true;
  if (state.project) { $("#review").hidden = false; renderProgress(); }
});
function goToBrief(ev) {
  ev.preventDefault();
  if ($("#brief-panel").hidden) showBrief(true).catch((e) => toast(e.message));
  $("#brief-panel").scrollIntoView({ block: "start" });
  $("#f-product").focus({ preventScroll: true });
}
$("#hero-start").addEventListener("click", goToBrief);
$("#oss-start").addEventListener("click", goToBrief);
for (const id of ["#key-btn", "#mode-key-btn", "#oss-key-btn"]) $(id).addEventListener("click", openKeyDialog);
$("#provider").addEventListener("change", renderKeyState);
$("#copy-cmds").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($(".terminal code").textContent);
    toast("Commands copied.");
  } catch { toast("Copying is blocked here. Select the commands and copy them by hand."); }
});
document.querySelector(".pick-line").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-hero]");
  if (b) { $("#hero-outs").setAttribute("aria-live", "polite"); showHero(b.dataset.hero, true); }
});
$("#brief-form").addEventListener("input", syncFromForm);
$("#brief-form").addEventListener("change", syncFromForm);
$("#brief-form").addEventListener("submit", (ev) => ev.preventDefault());
$("#brief-json").addEventListener("input", syncFromJson);
$("#generate-btn").addEventListener("click", generate);
$("#reviewer").value = localStorage.getItem("rc-reviewer") || "";

fillFormats();
showHero("fact", false);
api("/api/meta").then((m) => {
  if (Array.isArray(m?.formats) && m.formats.length) {
    meta.formats = m.formats;
    meta.limits = { ...meta.limits, ...(m.format_limits || {}) };
    fillFormats();
    if (!$("#brief-panel").hidden) syncFromJson();
  }
}).catch(() => { /* keep the built-in format list */ });
if (claudeKey.get()) $("#provider").value = "anthropic";
renderKeyState();
api("/api/health").then((h) => {
  serverKey = Boolean(h && h.server_key);
  if (serverKey && !claudeKey.get()) $("#provider").value = "anthropic";
  renderKeyState();
  return true;
}, () => false).then((connected) => {
  if (connected) return loadProjects().catch((e) => toast(e.message));
  // No server answered: a static copy of the page (GitHub Pages) without apiBase, or the server is down.
  $("#no-server").hidden = false;
  $("#intro").hidden = false;
  $("#stepper").hidden = true;
  return null;
});
