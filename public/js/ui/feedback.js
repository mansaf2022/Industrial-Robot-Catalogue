// Feedback section under the shortlist. The site has no server, so nothing is sent from here: the visitor
// sees the whole message, copies it and sends it to whoever shared the site with them.
import { esc } from "../util.js";
import { writeAnswers } from "../select/questions.js";

const KEY = "robot-feedback";
const RIGHT = ["Yes", "Partly", "No", "Not sure"];
const FIELDS = [["job", "What were you choosing a robot for?"], ["right", "Did the shortlist look right?"], ["missing", "What was missing or wrong?"], ["name", "Your name"]];

const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
const save = (f) => { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch {} };
export const clearFeedback = () => { try { localStorage.removeItem(KEY); } catch {} };

/** The message to send. `include` adds the requirement and the first robots, so the result can be looked at again. */
export function feedbackText(f, { a, requirement, robots, total, include = true }) {
  const given = FIELDS.filter(([k]) => String(f[k] ?? "").trim());
  return [
    "Feedback on the robot questionnaire", ...given.flatMap(([k, label]) => ["", label, String(f[k]).trim()]),
    ...(include ? ["", "Requirement entered", ...requirement.map(([k, v]) => `- ${k.replace(/\?$/, "")}: ${v}`),
      "", `Shortlist: ${total} robots fit${robots.length ? `, first ${robots.length}:` : ""}`, ...robots.map((r) => `- ${r}`),
      "", `Answer code: ${writeAnswers(a)}`] : []),
  ].join("\n");
}

/** data: { a, requirement: [[label, value]], robots: [name], total } */
export function renderFeedback(root, data) {
  const f = load();
  root.innerHTML = `<h3>How did it do?</h3>
    <p class="muted">Your experience helps improve the questions and the order of the shortlist. Every answer is optional.</p>
    <form class="fb" novalidate>
      <div class="fb-fields">
        <div class="q"><label for="fb-job">What were you choosing a robot for?</label>
          <textarea id="fb-job" data-f="job" rows="2" maxlength="1000" placeholder="For example, loading a CNC lathe">${esc(f.job)}</textarea></div>
        <fieldset class="q"><legend>Did the shortlist look right?</legend>
          <div class="opts">${RIGHT.map((r) => `<label class="opt"><input type="radio" name="fb-right" data-f="right" value="${r}"${f.right === r ? " checked" : ""}><span>${r}</span></label>`).join("")}</div></fieldset>
        <div class="q"><label for="fb-missing">What was missing or wrong?</label>
          <textarea id="fb-missing" data-f="missing" rows="3" maxlength="2000" placeholder="A robot you expected, a question we should ask, something unclear">${esc(f.missing)}</textarea></div>
        <div class="q"><label for="fb-name">Your name (optional)</label>
          <input type="text" id="fb-name" data-f="name" maxlength="100" autocomplete="name" value="${esc(f.name)}"></div>
        <label class="check"><input type="checkbox" id="fb-include"${f.include === false ? "" : " checked"}> Include my requirement and the first robots</label>
      </div>
      <div class="fb-send"><label for="fb-text">Your message</label>
        <textarea id="fb-text" readonly rows="12"></textarea>
        <p class="q-help">Nothing is sent from this page. Copy the message and send it to the person who shared this site with you.</p>
        <div class="ask-nav"><button type="submit" class="btn primary">Copy feedback</button><span id="fb-status" role="status"></span></div></div>
    </form>`;
  const $ = (s) => root.querySelector(s);
  const update = () => { $("#fb-text").value = feedbackText(f, { ...data, include: f.include !== false }); $("#fb-status").textContent = ""; };
  update();
  root.querySelectorAll("[data-f]").forEach((el) => el.addEventListener("input", () => { f[el.dataset.f] = el.value; save(f); update(); }));
  $("#fb-include").addEventListener("change", (e) => { f.include = e.target.checked; save(f); update(); });
  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!["job", "right", "missing"].some((k) => String(f[k] ?? "").trim())) { $("#fb-status").textContent = "Answer at least one question first."; $("#fb-job").focus(); return; }
    try { await navigator.clipboard.writeText($("#fb-text").value); $("#fb-status").textContent = "Copied. Now paste it into an email or chat."; }
    catch { $("#fb-text").focus(); $("#fb-text").select(); $("#fb-status").textContent = "Couldn't copy. The message is selected, so copy it yourself."; }
  });
}
