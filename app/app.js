// Lipi Studio front end. Plain ES module, no build step.
import { LANGS, TYPES, TONES, PLANS, cleanBrief, briefProblems, buildDraftRequest, buildLocaliseRequest, buildBackRequest } from "./lib/prompts.js";
import { SAMPLE_BRIEF, SAMPLE_PACK } from "./lib/sample-pack.js";
import { rows, toMarkdown, toCSV, toJSON } from "./lib/export.js";

{
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const langLabel = (id) => LANGS.find((l) => l.id === id)?.label ?? id;
const PREVIEW_MODEL = "claude-opus-5-6";
const STORE = "lipi-studio-v1";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

let live = false; // true when the local server has Claude credentials
let state = {
  brief: { ...SAMPLE_BRIEF },
  step: "brief",
  pack: null, // a generated pack; null means the sample pack
  packId: null,
  ran: false,
  reviews: {},
  lang: "all",
  onlyCheck: false,
  fmt: "md",
  includeAll: false,
};

function save() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch {}
}

// ---------- the pack on screen ----------
function samplePackFor(b) {
  const langs = SAMPLE_PACK.languages.filter((l) => b.languages.includes(l));
  const items = SAMPLE_PACK.items.filter((it) => b.types.includes(it.kind));
  return { ...SAMPLE_PACK, languages: langs, items };
}
const currentPack = () => state.pack || samplePackFor(cleanBrief(state.brief));
const key = (id, lang) => `${id}:${lang}`;
const rev = (id, lang) => state.reviews[key(id, lang)] || { status: "draft" };

function isSampleBrief(b) {
  const strip = ({ languages, types, ...rest }) => JSON.stringify(rest);
  return strip(b) === strip(cleanBrief(SAMPLE_BRIEF));
}

// ---------- hero ----------
const HERO = {
  te: { text: "ఈ సంక్రాంతికి అమ్మమ్మ చేతి రుచిని కానుకగా ఇవ్వండి.", back: "This Sankranti, give Grandma's home-cooked taste (literally 'the taste of Grandma's hand') as a gift.", note: "Telugu uses its own idiom for home cooking instead of a word-for-word copy." },
  hi: { text: "इस संक्रांति, तोहफ़े में दीजिए नानी के हाथों जैसा स्वाद।", back: "This Sankranti, give as a gift a taste like Grandma's (nani's) hands.", note: "Hindi says नानी for grandmother, the word a Hindi reader would use." },
  ta: { text: "இந்த பொங்கலுக்கு, பாட்டி கை மணத்தைப் பரிசாகக் கொடுங்கள்.", back: "This Pongal, give Grandma's home-cooking aroma (literally 'the fragrance of Grandma's hand') as a gift.", note: "Tamil says Pongal, the name Tamil speakers use for the same festival." },
};
let heroTimer = null;
function showHero(l) {
  const t = $("#heroText");
  $$(".linecard [data-l]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.l === l)));
  const swap = () => {
    t.lang = l; t.textContent = HERO[l].text;
    $("#heroBack").textContent = HERO[l].back;
    $("#heroNote").textContent = HERO[l].note;
    t.classList.remove("fade");
  };
  if (reduced) return swap();
  t.classList.add("fade");
  setTimeout(swap, 250);
}
$(".linecard .pills").addEventListener("click", (e) => {
  const b = e.target.closest("[data-l]");
  if (!b) return;
  clearInterval(heroTimer);
  showHero(b.dataset.l);
});
if (!reduced) {
  const order = ["te", "hi", "ta"];
  let i = 0;
  heroTimer = setInterval(() => { i = (i + 1) % 3; showHero(order[i]); }, 4500);
}

// ---------- brief form ----------
const FIELDS = { business: "f-business", city: "f-city", sells: "f-sells", audience: "f-audience", campaign: "f-campaign", facts: "f-facts", tone: "f-tone", keep_english: "f-keep", avoid: "f-avoid", source: "f-source" };

$("#f-tone").innerHTML = TONES.map((t) => `<option value="${t.id}">${esc(t.label)}</option>`).join("");
$("#f-langs").innerHTML = LANGS.map((l) => `<label><input type="checkbox" id="lang-${l.id}" value="${l.id}"> ${esc(l.label)} <span lang="${l.id}">${esc(l.script)}</span></label>`).join("");
$("#f-types").innerHTML = TYPES.map((t) => `<label><input type="checkbox" id="type-${t.id}" value="${t.id}"> ${esc(t.label)} <small>${t.count}</small></label>`).join("");

function fillForm(b) {
  for (const [k, id] of Object.entries(FIELDS)) $("#" + id).value = b[k] ?? "";
  LANGS.forEach((l) => ($("#lang-" + l.id).checked = (b.languages || []).includes(l.id)));
  TYPES.forEach((t) => ($("#type-" + t.id).checked = (b.types || []).includes(t.id)));
}
function readForm() {
  const b = {};
  for (const [k, id] of Object.entries(FIELDS)) b[k] = $("#" + id).value;
  b.languages = LANGS.filter((l) => $("#lang-" + l.id).checked).map((l) => l.id);
  b.types = TYPES.filter((t) => $("#type-" + t.id).checked).map((t) => t.id);
  return b;
}
$("#brief").addEventListener("input", () => { state.brief = readForm(); save(); });
$("#brief").addEventListener("change", () => { state.brief = readForm(); save(); });
$("#loadSample").addEventListener("click", () => { state.brief = { ...SAMPLE_BRIEF }; fillForm(state.brief); $("#briefErrors").textContent = ""; save(); });
$("#clearBrief").addEventListener("click", () => { state.brief = { languages: ["te", "hi", "ta"], types: TYPES.map((t) => t.id), tone: "warm" }; fillForm(state.brief); save(); $("#f-business").focus(); });
$("#brief").addEventListener("submit", (e) => {
  e.preventDefault();
  const b = cleanBrief(readForm());
  const problems = briefProblems(b);
  $("#briefErrors").textContent = problems.join(" ");
  if (problems.length) return;
  generate(b);
});

// ---------- steps ----------
function setStep(step) {
  state.step = step;
  $$(".stepper [data-step]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.step === step)));
  $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== step));
  if (step === "generate" && !state.ran) renderGenerateIdle();
  if (step === "review") renderReview();
  if (step === "export") renderExport();
  save();
}
$(".stepper").addEventListener("click", (e) => {
  const b = e.target.closest("[data-step]");
  if (b) setStep(b.dataset.step);
});
document.addEventListener("click", (e) => {
  const g = e.target.closest("[data-go]");
  if (g) { setStep(g.dataset.go); $("#studio").scrollIntoView({ block: "start" }); }
});

// ---------- server calls (only when a server with Claude is behind the page) ----------
let accessCode = "";
try { accessCode = sessionStorage.getItem("lipi-code") || ""; } catch {}
async function callApi(url, { method = "GET", body } = {}) {
  const headers = { "content-type": "application/json" };
  const code = $("#f-code").value.trim() || accessCode;
  if (code) headers.authorization = `Bearer ${code}`;
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `The server answered ${res.status}.`);
  if (code && code !== accessCode) { accessCode = code; try { sessionStorage.setItem("lipi-code", code); } catch {} }
  return data;
}
let saveTimer = null;
function syncReviews() {
  if (!live || !state.packId) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => callApi("api/reviews", { method: "PUT", body: { packId: state.packId, reviews: state.reviews } })
    .then(() => toastReview(""), (e) => toastReview(`Your review wasn't saved: ${e.message}`)), 800);
}
function toastReview(msg) { const t = $("#reviewSave"); if (t) t.textContent = msg; }

// ---------- generate ----------
function stageList(b) {
  return [
    { id: "draft", text: b.source ? "Tidy your English content and write the rest" : "Write the English drafts" },
    ...b.languages.flatMap((l) => [
      { id: "loc-" + l, text: `Write the ${langLabel(l)} version` },
      { id: "back-" + l, text: `Read the ${langLabel(l)} back into English` },
    ]),
  ];
}
function drawStages(list, cls = {}) {
  $("#stages").innerHTML = list.map((s) => `<li class="${cls[s.id] || ""}">${esc(s.text)}</li>`).join("");
}
function renderGenerateIdle() {
  drawStages(stageList(cleanBrief(state.brief)));
  $("#genResult").innerHTML = `<p class="note">Fill in the brief and press Generate drafts.</p>`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));

async function generate(b) {
  state.ran = true;
  setStep("generate");
  const list = stageList(b);
  const cls = {};
  $("#genResult").innerHTML = "";

  if (live) {
    const mark = (id, c) => { cls[id] = c; drawStages(list, cls); };
    try {
      mark("draft", "run");
      const d = await callApi("api/draft", { method: "POST", body: { brief: b } });
      mark("draft", "done");
      await Promise.all(b.languages.map(async (lang) => {
        mark("loc-" + lang, "run");
        await callApi("api/localise", { method: "POST", body: { packId: d.packId, lang } });
        mark("loc-" + lang, "done"); mark("back-" + lang, "run");
        await callApi("api/back", { method: "POST", body: { packId: d.packId, lang } });
        mark("back-" + lang, "done");
      }));
      const got = await callApi(`api/pack?id=${encodeURIComponent(d.packId)}`);
      state.pack = got.pack;
      state.packId = d.packId;
      state.reviews = got.reviews || {};
      setStep("review");
    } catch (err) {
      for (const k of Object.keys(cls)) if (cls[k] === "run") cls[k] = "";
      drawStages(list, cls);
      $("#genResult").innerHTML = `<p class="errors">${esc(err.message)}</p><div class="actions"><button class="btn ghost" type="button" data-go="brief">Back to the brief</button></div>`;
    }
    return;
  }

  if (isSampleBrief(b)) {
    for (const s of list) {
      cls[s.id] = "run"; drawStages(list, cls);
      await sleep(380);
      cls[s.id] = "done"; drawStages(list, cls);
    }
    state.pack = null;
    $("#genResult").innerHTML = `<p class="note">Demo mode: this is the hand-written sample pack, filtered to the languages and content you picked.</p>`;
    await sleep(500);
    setStep("review");
    return;
  }

  // Demo mode with the visitor's own brief: show exactly what would be sent.
  list.forEach((s) => (cls[s.id] = "skip"));
  drawStages(list, cls);
  const placeholder = TYPES.filter((t) => b.types.includes(t.id)).map((t) => ({ id: `${t.id}-1`, kind: t.id, source_en: "(English draft from the first step)" }));
  const reqs = [
    { title: "Step 1: English drafts", body: buildDraftRequest(b, PREVIEW_MODEL) },
    ...b.languages.flatMap((l) => [
      { title: `${langLabel(l)}: write`, body: buildLocaliseRequest(b, l, placeholder, PREVIEW_MODEL) },
      { title: `${langLabel(l)}: read back`, body: buildBackRequest(l, [{ id: placeholder[0]?.id, text: `(${langLabel(l)} text from the step above)` }], PREVIEW_MODEL) },
    ]),
  ];
  $("#genResult").innerHTML = `
    <p><b>Live writing needs a Claude API key on the server.</b> This demo writes only the sample pack. Here is each request your brief would send, so you can check it.</p>
    <div class="reqs">${reqs.map((r) => `<details><summary>${esc(r.title)}</summary><pre>${esc(JSON.stringify(r.body, null, 2))}</pre></details>`).join("")}</div>
    <div class="actions"><button class="btn solid" type="button" id="useSample">Review the sample pack instead</button> <button class="btn ghost" type="button" data-go="brief">Back to the brief</button></div>`;
  $("#useSample").addEventListener("click", () => {
    state.brief = { ...SAMPLE_BRIEF, languages: b.languages, types: b.types };
    fillForm(state.brief);
    state.pack = null;
    state.packId = null;
    setStep("review");
  });
}

// ---------- review ----------
function renderLangFilter(pack) {
  const opts = [{ id: "all", label: "All" }, ...pack.languages.map((l) => ({ id: l, label: langLabel(l) }))];
  if (!opts.some((o) => o.id === state.lang)) state.lang = "all";
  $("#langFilter").innerHTML = opts.map((o) => `<button role="tab" data-l="${o.id}" aria-selected="${o.id === state.lang}">${esc(o.label)}</button>`).join("");
}
$("#langFilter").addEventListener("click", (e) => {
  const b = e.target.closest("[data-l]");
  if (b) { state.lang = b.dataset.l; renderReview(); save(); }
});
$("#onlyCheck").addEventListener("change", (e) => { state.onlyCheck = e.target.checked; renderReview(); save(); });

let editing = null; // key being edited

function rowHTML(it, lang) {
  const o = it.out[lang];
  const r = rev(it.id, lang);
  const k = key(it.id, lang);
  const text = r.text ?? o.text;
  const edited = r.text != null && r.text !== o.text;
  const statusText = { draft: "Draft", approved: "Approved", flagged: "Sent for native review" }[r.status];
  const notes = [
    ...(o.confidence === "check" ? [`<li><span class="chk">Check</span> ${esc(o.notes[0] || "A native speaker should confirm this line.")}</li>`] : []),
    ...o.notes.slice(o.confidence === "check" ? 1 : 0).map((n) => `<li>${esc(n)}</li>`),
    ...(edited ? [`<li>You edited this line. The English reading is of the first draft${live ? "; it is read again when the pack is regenerated" : ""}.</li>`] : []),
  ].join("");
  const body = editing === k
    ? `<textarea lang="${lang}" rows="${Math.min(12, text.split("\n").length + 3)}" id="edit-${esc(k)}" aria-label="Edit ${esc(langLabel(lang))} text">${esc(text)}</textarea>
       <div class="foot"><button class="btn solid small" data-act="save" data-k="${esc(k)}">Save edit</button><button class="btn ghost small" data-act="cancel" data-k="${esc(k)}">Cancel</button></div>`
    : `<div class="foot">
         <span class="status" data-s="${r.status}">${statusText}${edited ? ", edited" : ""}</span>
         <button class="btn ${r.status === "approved" ? "ghost" : "solid"} small" data-act="approve" data-k="${esc(k)}">${r.status === "approved" ? "Undo approval" : "Approve"}</button>
         <button class="btn ghost small" data-act="edit" data-k="${esc(k)}">Edit</button>
         <button class="btn ghost small" data-act="flag" data-k="${esc(k)}">${r.status === "flagged" ? "Clear review flag" : "Send for native review"}</button>
         ${edited ? `<button class="btn ghost small" data-act="reset" data-k="${esc(k)}">Restore draft</button>` : ""}
       </div>`;
  return `<div class="row" data-s="${r.status}">
      <div class="who">${esc(langLabel(lang))}<small>${o.confidence === "check" ? '<span class="chk">Check</span>' : "Needs a read"}</small></div>
      ${editing === k ? "" : `<div class="text" lang="${lang}">${esc(text)}</div><div class="backtext"><b>Reads as:</b> ${esc(o.back_en)}</div>`}
      ${notes ? `<ul class="notes">${notes}</ul>` : ""}
      ${body}
    </div>`;
}

function renderReview() {
  const pack = currentPack();
  renderLangFilter(pack);
  $("#onlyCheck").checked = state.onlyCheck;
  $("#packNotes").innerHTML = pack.pack_notes.filter((n) => !LANGS.filter((x) => !pack.languages.includes(x.id)).some((x) => n.includes(x.label))).map((n) => `<li>${esc(n)}</li>`).join("");
  const langs = state.lang === "all" ? pack.languages : [state.lang];
  const html = pack.items.map((it) => {
    const rowsHtml = langs.filter((l) => it.out[l] && (!state.onlyCheck || it.out[l].confidence === "check" || rev(it.id, l).status === "flagged")).map((l) => rowHTML(it, l)).join("");
    if (!rowsHtml) return "";
    return `<article class="item"><span class="kind">${esc(TYPES.find((t) => t.id === it.kind)?.label ?? it.kind)}</span><h3>${esc(it.title)}</h3><p class="source"><span class="tag">English</span>${esc(it.source_en)}</p>${rowsHtml}</article>`;
  }).join("");
  $("#items").innerHTML = html || `<p class="empty">Nothing to show with these filters.</p>`;
  const all = rows(pack, state.reviews, { includeAll: true });
  const ok = all.filter((r) => r.status === "approved").length;
  const fl = all.filter((r) => r.status === "flagged").length;
  $("#tally").textContent = `${ok} of ${all.length} approved${fl ? `, ${fl} sent for native review` : ""}`;
  $("#meterBar").style.width = all.length ? `${(100 * ok) / all.length}%` : "0";
  if (editing) $("#edit-" + CSS.escape(editing))?.focus();
}

$("#items").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const k = b.dataset.k;
  const r = { ...(state.reviews[k] || { status: "draft" }) };
  switch (b.dataset.act) {
    case "approve": r.status = r.status === "approved" ? "draft" : "approved"; break;
    case "flag": r.status = r.status === "flagged" ? "draft" : "flagged"; break;
    case "edit": editing = k; renderReview(); return;
    case "cancel": editing = null; renderReview(); return;
    case "save": {
      const v = $("#edit-" + CSS.escape(k)).value.trim();
      if (v) r.text = v;
      if (r.status === "approved") r.status = "draft"; // an edited line needs approving again
      editing = null;
      break;
    }
    case "reset": delete r.text; r.status = "draft"; break;
  }
  state.reviews[k] = r;
  save();
  syncReviews();
  renderReview();
  $(`[data-k="${CSS.escape(k)}"][data-act="${b.dataset.act === "save" ? "approve" : b.dataset.act}"]`)?.focus();
});

// ---------- export ----------
const FORMATS = { md: toMarkdown, csv: toCSV, json: toJSON };
const EXT = { md: ["md", "text/markdown"], csv: ["csv", "text/csv"], json: ["json", "application/json"] };
function exportText() {
  return FORMATS[state.fmt](currentPack(), state.reviews, { includeAll: state.includeAll });
}
function renderExport() {
  $$("#fmtTabs [data-f]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.f === state.fmt)));
  $("#includeAll").checked = state.includeAll;
  const n = rows(currentPack(), state.reviews, { includeAll: state.includeAll }).length;
  $("#exportCount").textContent = state.includeAll
    ? `${n} lines, including drafts. Drafts are marked in the export.`
    : n ? `${n} approved lines.` : "No lines approved yet. Approve lines in Review, or tick the box to include drafts.";
  $("#exportOut").textContent = exportText();
}
$("#fmtTabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-f]");
  if (b) { state.fmt = b.dataset.f; renderExport(); save(); }
});
$("#includeAll").addEventListener("change", (e) => { state.includeAll = e.target.checked; renderExport(); save(); });
function toast(msg) { const t = $("#toast"); t.textContent = msg; setTimeout(() => (t.textContent = ""), 2500); }
$("#copyOut").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(exportText()); toast("Copied"); }
  catch {
    const sel = getSelection(); const range = document.createRange();
    range.selectNodeContents($("#exportOut")); sel.removeAllRanges(); sel.addRange(range);
    toast("Copy was blocked here. The text is selected: press Ctrl+C or ⌘C.");
  }
});
// Downloads are blocked inside the hosted demo frame, so offer them only when the page runs on its own.
let framed = true;
try { framed = window.self !== window.top; } catch {}
if (!framed) {
  $("#dlOut").hidden = false;
  $("#dlOut").addEventListener("click", () => {
    const [ext, type] = EXT[state.fmt];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([exportText()], { type }));
    a.download = `${currentPack().id}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
}

// ---------- pricing ----------
const inr = (n) => "₹" + n.toLocaleString("en-IN");
$("#plans").innerHTML = PLANS.map((p) => `
  <div class="plan${p.id === "studio" ? " pick" : ""}">
    ${p.id === "studio" ? '<span class="pickline">The plan this business is built around</span>' : ""}
    <h3>${esc(p.name)}</h3>
    <div class="price">${inr(p.price)} <small>a month</small></div>
    <ul>
      <li>${p.langs === 1 ? "1 language of Telugu, Hindi or Tamil" : "Telugu, Hindi and Tamil"}</li>
      <li>${p.packs} content packs a month</li>
      <li>Each pack: 2 social posts, a short blog, 3 product descriptions and 2 WhatsApp messages${p.langs === 1 ? "" : " in every language"}</li>
      ${p.brands ? `<li>Up to ${p.brands} client brands</li>` : ""}
      <li>English reading and review on every line</li>
    </ul>
  </div>`).join("");

// ---------- boot ----------
function start(data) {
  try {
    const saved = data && Object.keys(data).length ? data : JSON.parse(localStorage.getItem(STORE) || "null");
    if (saved && typeof saved === "object") state = { ...state, ...saved, reviews: saved.reviews || {} };
  } catch {}
  fillForm(state.brief);
  setStep(state.step === "generate" && !state.pack ? (state.ran ? "review" : "brief") : state.step);
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => state);
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});

// Is a server with Claude credentials behind this page? (Not in the hosted demo.)
(async () => {
  try {
    const ctl = new AbortController();
    setTimeout(() => ctl.abort(), 2500);
    const res = await fetch("api/health", { signal: ctl.signal });
    const h = await res.json();
    if (h.mode === "claude") {
      live = true;
      if (h.auth) { $("#codeRow").hidden = false; $("#f-code").value = accessCode; }
      $("#modeLine").textContent = `Live mode: drafts are written by ${h.model}. Every line still needs your review.`;
    }
  } catch {}
})();
}
