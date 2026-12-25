// Which outside controllers and PLCs can work with a robot (data/control-links.csv).
// Used by the robot page, scripts/pages.mjs and scripts/validate.mjs.
import { esc } from "../util.js";

const NETWORKS = {
  profinet: "PROFINET", "ethernet-ip": "EtherNet/IP", ethercat: "EtherCAT", "modbus-tcp": "Modbus TCP",
  "cc-link": "CC-Link", "cc-link-ie": "CC-Link IE", devicenet: "DeviceNet", profibus: "PROFIBUS",
};
export const networkNames = (ids) => (ids || []).map((id) => NETWORKS[id] ?? id).join(", ");

export const ROUTES = {
  drives: { title: "An outside controller drives the arm", text: "The outside controller plans the moves." },
  commands: { title: "A PLC commands the robot", text: "The PLC sends the moves, and the robot maker's controller carries them out. You still need that controller." },
  "built-in": { title: "A PLC inside the robot controller", text: "The PLC program runs in the robot maker's own controller." },
};

/** "in", "ask" (the source doesn't say which robots), "excluded" (the maker rules this family out) or null (the link says nothing about this robot). */
export function linkScope(link, robot) {
  if (link.brand !== robot.brand) return null;
  if (link.robots_not_stated) return "ask";
  if (link.controllers && !link.controllers.some((n) => robot.controller?.includes(n))) return null;
  if (link.families && !link.families.includes(robot.family)) return null;
  if (link.robots && !link.robots.includes(robot.id)) return null;
  return link.excluded_families?.includes(robot.family) ? "excluded" : "in";
}

const host = (url) => new URL(url).hostname.replace(/^www\./, "");
const source = (url) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(host(url))}</a>`;
export const verifyTag = (r) => (r.verify ? ' <span class="verify" title="The sources leave something open. See the note.">verify</span>' : "");
export const sources = (r) => `Source: ${[r.source_url, ...(r.more_sources || [])].map(source).join(", ")} · checked ${esc(r.checked)}`;

/** "Siemens SIMATIC …", but not "CODESYS CODESYS …". */
export const outsideName = (o) => (o.name.startsWith(o.maker) ? o.name : `${o.maker} ${o.name}`);

/** The facts of one link. `controllers` is what to show as the robot controller. */
export function linkFacts(link, outside, controllers) {
  const theirs = (link.outside_controllers || []).map((id) => outside.find((o) => o.id === id));
  return [
    theirs.length && ["Works with", [...new Set(theirs.map((o) => o.maker))].join(", ")],
    !theirs.length && link.route !== "built-in" && ["Works with", "A PLC on this network. The source names no maker."],
    theirs.length && ["Examples listed here", theirs.map(outsideName).join("; ")],
    link.networks && ["Network", networkNames(link.networks)],
    ["Maker's controller", link.maker_controller_stays ? `Still needed${controllers?.length ? `: ${controllers.join(", ")}` : ""}` : "Not needed"],
    link.requirements && ["Also needed", link.requirements],
    link.notes && ["Note", link.notes],
  ].filter(Boolean);
}
const kv = (rows) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;

/** The "Other ways to control it" card. `up` is the path to the site root, `h` the heading tag. */
export function controlCard(robot, links, outside, { up = "", h = "h3" } = {}) {
  const inScope = links.filter((l) => linkScope(l, robot) === "in");
  const out = links.filter((l) => linkScope(l, robot) === "excluded");
  const groups = Object.keys(ROUTES).map((route) => {
    const mine = inScope.filter((l) => l.route === route);
    return mine.length ? `<div class="ctl-group"><h4>${esc(ROUTES[route].title)}</h4><p class="muted small">${esc(ROUTES[route].text)}</p>
      ${mine.map((l) => `<div class="ctl-link"><strong>${esc(l.method)}</strong>${verifyTag(l)}
        ${kv(linkFacts(l, outside, l.controllers?.filter((n) => robot.controller?.includes(n)) ?? robot.controller))}
        <p class="note">${sources(l)}</p></div>`).join("")}</div>` : "";
  }).join("");
  const ask = links.filter((l) => linkScope(l, robot) === "ask");
  const nets = robot.controller && robot.networks;
  return `<section class="card control-card"><${h} class="h3">Other controllers and PLCs</${h}>
    ${groups || `<p><strong>None recorded yet.</strong> That doesn't mean there is none. Ask the robot maker.</p>`}
    ${out.map((l) => `<p><strong>${esc(l.method)}:</strong> ${esc(l.excluded_note)} <span class="muted small">${sources(l)}</span></p>`).join("")}
    ${ask.map((l) => `<div class="ctl-link"><strong>Ask about: ${esc(l.method)}</strong>${verifyTag(l)}
      <p class="small">The source names the brand but not the robots, so this one may not be covered.</p>
      ${kv([["How", ROUTES[l.route].title], ...linkFacts(l, outside)])}
      <p class="note">${sources(l)}</p></div>`).join("")}
    ${nets ? `<p class="note">The robot's own controller offers ${esc(networkNames(nets))}, as standard or as an option. A PLC on the same network can normally start programs and exchange signals. That is not the same as the PLC controlling the moves.</p>` : ""}
    <p class="note">${groups ? "A link is recorded for a controller or a robot family. Confirm it for your exact robot and software version. " : ""}<a href="${up}controllers.html">All controllers and how to read this</a></p>
  </section>`;
}
