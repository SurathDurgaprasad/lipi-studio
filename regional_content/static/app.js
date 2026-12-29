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

// Hosted mode (LIPI_HOSTED=1 on the server): each client signs in with an access code.
// The code is kept for this browser tab only. Locally there is no sign-in and no code is sent.
const CODE_KEY = "lipi-access-code";
function authHeaders() {
  const code = sessionStorage.getItem(CODE_KEY);
  return code ? { Authorization: `Bearer ${code}` } : {};
}

async function api(path, opts = {}, retried = false) {
  const res = await fetch(path, { ...opts, headers: { "Content-Type": "application/json", ...authHeaders(), ...(opts.headers || {}) } });
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : null;
  if (res.status === 401 && !retried) {
    const code = window.prompt(`${(data && data.error) || "Enter your access code."} (It looks like LIPI-XXXX-XXXX.)`);
    if (code && code.trim()) {
      sessionStorage.setItem(CODE_KEY, code.trim());
      return api(path, opts, true);
    }
  }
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
  $("#review").hidden = false;
  $("#project-title").textContent =
    `${state.project.title}: ${state.project.brief.format.replace(/_/g, " ")}, drafted by the ${state.project.provider} provider`;
  render();
}

async function showBrief() {
  $("#brief-panel").hidden = false;
  $("#review").hidden = !state.project;
  if (!$("#brief-json").value.trim()) {
    const sample = await api("/api/sample-brief");
    $("#brief-json").value = JSON.stringify(sample, null, 2);
  }
  $("#brief-json").focus();
}

async function generate() {
  const errBox = $("#brief-error");
  errBox.hidden = true;
  let brief;
  try { brief = JSON.parse($("#brief-json").value); } catch (e) {
    errBox.textContent = `The brief is not valid JSON: ${e.message}`;
    errBox.hidden = false;
    return;
  }
  $("#generate-btn").disabled = true;
  try {
    const project = await api("/api/projects", { method: "POST",
      body: JSON.stringify({ brief, provider: $("#provider").value }) });
    await loadProjects(project.id);
    toast(`Draft generated: ${project.lines.length} lines to review.`);
  } catch (e) {
    errBox.textContent = e.message;
    errBox.hidden = false;
  } finally {
    $("#generate-btn").disabled = false;
  }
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
    const meta = p.languages[code];
    const pr = p.progress_by_language[code];
    return `<button type="button" role="tab" data-lang="${code}" aria-selected="${code === state.lang}"
      data-testid="tab-${code}"><span class="native" lang="${code}">${esc(meta.native)}</span>${esc(meta.name)}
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
  return `<p class="target" lang="${line.language}">${esc(line.target)}</p>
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
  const res = await fetch(`/api/projects/${state.project.id}/export?format=${fmt}${partial}`, { headers: authHeaders() });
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
$("#new-brief-btn").addEventListener("click", showBrief);
$("#cancel-brief-btn").addEventListener("click", () => { $("#brief-panel").hidden = true; if (state.project) $("#review").hidden = false; });
$("#generate-btn").addEventListener("click", generate);
$("#reviewer").value = localStorage.getItem("rc-reviewer") || "";

loadProjects().catch((e) => toast(e.message));
