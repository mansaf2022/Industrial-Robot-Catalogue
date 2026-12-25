// App shell: loads the generated data and routes between four views (all state is in the URL hash):
//   #/select/2?ind=food&part=4…                                              questionnaire step (start page)
//   #/select/result?…                                                        shortlist with reasons
//   #/finder?cat=cobot&b=fanuc,epson&q=crx&pay=10&reach=1300&s=payload.desc   browse and filter
//   #/robot/<id>                                                             one robot
//   #/compare?ids=a,b                                                        side by side
import { CATEGORIES, esc, inCategory } from "./util.js";
import { initTheme } from "./ui/theme.js";
import { renderFilters, applyFilters, emptyFilters, activeCount } from "./ui/filters.js";
import { renderTable, sortRows, COLSETS } from "./ui/table.js";
import { renderRobot } from "./ui/detail.js";
import { renderSelect, savedAnswers } from "./ui/select.js";
import { getPinned, togglePin, replacePinned, clearPinned, syncPins, renderTray, renderCompare, MAX } from "./ui/compare.js";

const $ = (s) => document.querySelector(s);
const state = { cat: "all", sort: null, f: emptyFilters(), open: new Set() };
let links = [], outside = []; // ways to control a robot from outside, and those controllers
let robots = [], brands = [], brandMap = new Map(), botMap = new Map();
let lastList = "#/finder";
let currentView = "select";
const brandOf = (c) => brandMap.get(c.brand) || { name: c.brand, colour_hex: "#888888" };
const SITE = "Industrial Robot Catalogue";

initTheme($("#theme"));
// Before the data arrives, keep the hero only where showSelect will show it, so the page doesn't jump.
$("#hero").hidden = !/^(#\/?(select(\/1)?)?)?$/.test(location.hash) || Object.keys(savedAnswers()).length > 0;
main().catch((err) => {
  console.error(err);
  showView("finder");
  $("#status").innerHTML = location.protocol === "file:"
    ? `This page needs a local web server. In the project folder run <code>python -m http.server 8765 --directory public</code> and open <code>http://localhost:8765</code>.`
    : `Could not load the robot data (${esc(err.message)}).`;
  $("#status").classList.add("error");
});

async function main() {
  const get = (p) => fetch(p, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.json(); });
  const [bots, brs, meta, settings, lks, outs] = await Promise.all(["robots", "brands", "meta", "settings", "control-links", "outside-controllers"].map((n) => get(`data/${n}.json`)));
  feedbackForm = settings.site?.feedback_form || "";
  robots = bots; brands = brs; links = lks; outside = outs;
  brandMap = new Map(brs.map((b) => [b.id, b]));
  botMap = new Map(bots.map((c) => [c.id, c]));
  $("#updated").textContent = new Date(meta.built).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  $("#total").textContent = `${meta.count.toLocaleString("en")} robots · ${meta.brands} brands`;
  // Drop pinned ids that no longer exist in the data.
  replacePinned(getPinned().filter((id) => botMap.has(id)));
  document.addEventListener("click", onGlobalClick);
  addEventListener("compare-change", () => {
    syncPins();
    if (currentView === "compare") showCompare(new URLSearchParams());
    else drawTray();
  });
  addEventListener("storage", (e) => { if (e.key === "robot-compare") dispatchEvent(new CustomEvent("compare-change")); });
  addEventListener("beforeprint", beforePrint);
  addEventListener("afterprint", afterPrint);
  $("#filters-toggle").addEventListener("click", () => toggleDrawer());
  $("#filters-close").addEventListener("click", () => toggleDrawer(false));
  $("#scrim").addEventListener("click", () => toggleDrawer(false));
  $("#hero-start").addEventListener("click", () => {
    $("#view-select").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    $("#select-title").focus({ preventScroll: true });
  });
  addEventListener("keydown", (e) => { if (e.key === "Escape") toggleDrawer(false); });
  addEventListener("hashchange", route);
  route();
}

// ---------- router ----------
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const parts = path.split("/").filter(Boolean);
  return { view: parts[0] || "select", arg: parts[1] ? decodeURIComponent(parts[1]) : null, params: new URLSearchParams(query) };
}
function route() {
  const { view, arg, params } = parseHash();
  toggleDrawer(false);
  if (view === "compare") showCompare(params, true);
  else if (view === "robot" && botMap.has(arg)) showRobot(botMap.get(arg));
  else if (view === "select") showSelect(arg, params);
  else { if (view === "robot") history.replaceState(null, "", "#/finder"); showFinder(params); }
  drawTray();
  syncPins();
}
function showView(name) {
  currentView = name;
  $("#hero").hidden = true; // showSelect brings it back on the plain start page
  for (const v of ["select", "finder", "robot", "compare"]) $(`#view-${v}`).hidden = v !== name;
  document.querySelectorAll(".nav a").forEach((a) => a.setAttribute("aria-current", a.dataset.view === name ? "page" : "false"));
}
const drawTray = () => renderTray($("#tray"), { botMap, brandOf, hidden: currentView === "compare" });

// ---------- compare ----------
function showCompare(params, fromRoute = false) {
  showView("compare");
  document.title = `Compare robots · ${SITE}`;
  // A shared link (#/compare?ids=a,b) replaces the tray with those robots.
  const ids = (params.get("ids") || "").split(",").map(decodeURIComponent).filter((id) => botMap.has(id)).slice(0, MAX);
  if (fromRoute && ids.length && ids.join() !== getPinned().join()) { replacePinned(ids); return; } // compare-change re-renders
  const pinned = getPinned();
  setHash(pinned.length ? `#/compare?ids=${pinned.map(encodeURIComponent).join(",")}` : "#/compare");
  renderCompare($("#view-compare"), {
    bots: pinned.map((id) => botMap.get(id)).filter(Boolean), brandOf,
    onRemove: (id) => togglePin(id),
  });
  drawTray();
}

function onGlobalClick(e) {
  const pin = e.target.closest("[data-pin]");
  if (pin) {
    e.preventDefault();
    if (!togglePin(pin.dataset.pin)) toast(`Compare holds up to ${MAX} robots. Remove one first.`);
    return;
  }
  const unpin = e.target.closest("[data-unpin]");
  if (unpin) { togglePin(unpin.dataset.unpin); return; }
  if (e.target.closest("[data-clear-compare]")) { clearPinned(); return; }
  const disabled = e.target.closest('a[aria-disabled="true"]');
  if (disabled) { e.preventDefault(); toast("Pin at least 2 robots to compare."); }
}
let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3500);
}

// ---------- print ----------
let openedForPrint = [];
function beforePrint() {
  $("#print-meta").textContent = `Printed ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · ${location.href}`;
  openedForPrint = [...document.querySelectorAll("details:not([open])")];
  openedForPrint.forEach((d) => (d.open = true));
}
function afterPrint() { openedForPrint.forEach((d) => (d.open = false)); openedForPrint = []; }
const setHash = (h) => { if (location.hash !== h) history.replaceState(null, "", h); };

// ---------- questionnaire ----------
let feedbackForm = "";
let selectShown = null; // the step on screen, to move focus only when it changes
function showSelect(step, params) {
  const now = step === "result" ? "result" : step || "1";
  showView("select");
  document.title = `${now === "result" ? "Your robot shortlist" : "Find a robot for your job"} · ${SITE}`;
  renderSelect($("#view-select"), { step: now, params, robots, brandOf, setHash, feedbackForm, onCompare: (ids) => { replacePinned(ids); location.hash = `#/compare?ids=${ids.map(encodeURIComponent).join(",")}`; } });
  // The hero is for the plain start page. With answers given, the page opens straight on the questions.
  $("#hero").hidden = location.hash !== "#/select/1";
  if (now === "result") lastList = location.hash;
  const strip = $("#view-select .steps"), current = strip.querySelector("[aria-current]"); // on a phone the steps scroll sideways
  strip.scrollLeft = current.getBoundingClientRect().left - strip.getBoundingClientRect().left - 12;
  if (selectShown && selectShown !== now) { $("#select-title").focus({ preventScroll: true }); scrollTo(0, 0); }
  selectShown = now;
}

// ---------- robot page ----------
function showRobot(bot) {
  showView("robot");
  const b = brandOf(bot);
  document.title = `${b.name} ${bot.model} · ${SITE}`;
  renderRobot($("#view-robot"), { bot, brand: b, backHref: lastList, links, outside });
  scrollTo(0, 0);
}

// ---------- finder ----------
function showFinder(params) {
  showView("finder");
  document.title = `${SITE} – compare robot arms, cobots, SCARA and delta robots`;
  const cat = params.get("cat");
  state.cat = CATEGORIES.some((c) => c.id === cat) ? cat : "all";
  state.f = emptyFilters();
  state.f.q = params.get("q") || "";
  (params.get("b") || "").split(",").filter((id) => brandMap.has(id)).forEach((id) => state.f.brands.add(id));
  for (const k of ["pay", "reach"]) { const v = Number(params.get(k)); if (v > 0) state.f[k] = v; }
  const [key, dir] = (params.get("s") || "").split(".");
  state.sort = key ? { key, dir: dir === "desc" ? "desc" : "asc" } : null;
  renderTabs();
  renderAll(true);
}
function writeFinderHash() {
  const p = new URLSearchParams();
  if (state.cat !== "all") p.set("cat", state.cat);
  if (state.f.brands.size) p.set("b", [...state.f.brands].join(","));
  if (state.f.q) p.set("q", state.f.q);
  for (const k of ["pay", "reach"]) if (state.f[k] != null) p.set(k, state.f[k]);
  if (state.sort) p.set("s", `${state.sort.key}.${state.sort.dir}`);
  setHash(p.toString() ? `#/finder?${p}` : "#/finder");
  lastList = location.hash;
}

function renderTabs() {
  const tabs = $("#tabs");
  tabs.innerHTML = CATEGORIES.map((c) => {
    const n = c.id === "all" ? robots.length : robots.filter((x) => inCategory(x, c.id)).length;
    const on = c.id === state.cat;
    return `<button type="button" role="tab" id="tab-${c.id}" aria-selected="${on}" aria-controls="results" tabindex="${on ? 0 : -1}" data-cat="${c.id}"${n ? "" : " disabled"}>${c.label} <span class="count">${n.toLocaleString("en")}</span></button>`;
  }).join("");
  const btns = [...tabs.querySelectorAll("button")];
  btns.forEach((b) => b.addEventListener("click", () => selectCat(b.dataset.cat)));
  tabs.onkeydown = (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const enabled = btns.filter((b) => !b.disabled);
    let i = enabled.indexOf(document.activeElement);
    i = e.key === "Home" ? 0 : e.key === "End" ? enabled.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + enabled.length) % enabled.length;
    e.preventDefault();
    selectCat(enabled[i].dataset.cat);
    $(`#tab-${enabled[i].dataset.cat}`).focus();
  };
}
function selectCat(cat) {
  if (cat === state.cat) return;
  state.cat = cat;
  const { q, brands: bs, pay, reach } = state.f; // keep these; ranges and checkboxes are per category
  state.f = { ...emptyFilters(), q, brands: bs, pay, reach };
  if (state.sort && !COLSETS[cat].includes(state.sort.key)) state.sort = null;
  renderTabs();
  renderAll(true);
}

function renderAll(withSidebar) {
  const inCat = robots.filter((c) => inCategory(c, state.cat));
  if (withSidebar) renderFilters($("#filters-body"), { bots: inCat, cat: state.cat, f: state.f, brands, onChange: (full) => renderAll(full) });
  const rows = sortRows(applyFilters(inCat, state.f, state.cat, brandOf), state.sort, state.cat, brandOf);
  renderResults(rows, inCat.length);
  syncPins($("#results-table"));
  writeFinderHash();
}

function renderResults(rows, ofN) {
  const focusedId = document.activeElement?.closest?.("tr.row")?.dataset.id;
  const n = activeCount(state.f);
  $("#filters-toggle").textContent = n ? `Filters (${n})` : "Filters";
  $("#status").classList.remove("error");
  $("#status").textContent = rows.length === ofN ? `${rows.length.toLocaleString("en")} robot${rows.length === 1 ? "" : "s"}` : `${rows.length.toLocaleString("en")} of ${ofN.toLocaleString("en")} robots match`;
  $("#empty").hidden = rows.length > 0;
  $("#results-table").hidden = rows.length === 0;
  renderTable($("#results-table"), {
    rows, cat: state.cat, sort: state.sort, brandOf, open: state.open,
    onSort: (key) => {
      state.sort = state.sort?.key === key ? (state.sort.dir === "asc" ? { key, dir: "desc" } : null) : { key, dir: "asc" };
      renderAll(false);
      $(`#results-table th button[data-sort="${key}"]`)?.focus();
    },
    onToggle: (id) => {
      state.open.has(id) ? state.open.delete(id) : state.open.add(id);
      renderAll(false);
      const tr = document.querySelector(`#results-table tr.row[data-id="${CSS.escape(id)}"]`);
      tr?.focus({ preventScroll: true });
      // Bring the opened details into view: on the last row they open below the table's scroll area.
      const detailRow = state.open.has(id) ? tr?.nextElementSibling : null;
      const target = detailRow?.classList.contains("detail-row") ? detailRow : tr;
      if (!target) return;
      target.scrollIntoView({ block: "nearest" }); // scrolls the table box (and the page if needed)
      // The page doesn't know about the fixed compare tray, so make sure the target ends above it.
      const trayH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tray-h")) || 0;
      const over = target.getBoundingClientRect().bottom - (innerHeight - trayH) + 8;
      if (over > 0) scrollBy({ top: over, behavior: "smooth" });
    },
  });
  if (focusedId && !document.activeElement?.closest?.("#results-table")) {
    document.querySelector(`#results-table tr.row[data-id="${CSS.escape(focusedId)}"]`)?.focus();
  }
}

function toggleDrawer(force) {
  const open = force ?? !document.body.classList.contains("drawer-open");
  document.body.classList.toggle("drawer-open", open);
  $("#filters-toggle").setAttribute("aria-expanded", open);
  if (open) $("#filters-body input, #filters-body button")?.focus();
}
