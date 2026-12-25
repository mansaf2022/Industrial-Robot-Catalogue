// The questionnaire: steps, questions and which industries or tasks make a question matter most.
// Rules live in engine.js. A question id is also its key in the page address, so keep ids stable.
// `matters` maps an industry or task id to the note shown when that industry or task was picked.

export const INDUSTRIES = [
  ["automotive", "Automotive"], ["electronics", "Electronics"], ["food", "Food and beverage"], ["pharma", "Pharma and medical"],
  ["metal", "Metal and machining"], ["plastics", "Plastics"], ["logistics", "Logistics and warehousing"], ["other", "Another industry"],
].map(([id, label]) => ({ id, label }));

/** types: mechanical types normally used for the task. General engineering practice, so it only affects order and cautions. */
export const TASKS = [
  { id: "assembly", label: "Assembly", types: ["scara", "articulated"] },
  { id: "pick-place", label: "Pick and place", types: ["scara", "delta", "articulated"] },
  { id: "packing", label: "Packing", types: ["delta", "scara", "articulated"] },
  { id: "palletising", label: "Palletising", types: ["palletiser", "articulated"] },
  { id: "machine-tending", label: "Machine tending", types: ["articulated"] },
  { id: "material-handling", label: "Moving parts between stations", types: ["articulated", "palletiser"] },
  { id: "arc-welding", label: "Arc welding", types: ["articulated"] },
  { id: "spot-welding", label: "Spot welding", types: ["articulated"] },
  { id: "painting", label: "Painting", types: ["articulated"] },
  { id: "dispensing", label: "Gluing or dispensing", types: ["scara", "articulated"] },
  { id: "finishing", label: "Grinding or finishing", types: ["articulated"] },
  { id: "machining", label: "Milling, drilling or cutting", types: ["articulated"] },
  { id: "inspection", label: "Inspection", types: ["articulated", "scara"] },
  { id: "other", label: "Another task", types: [] },
];

const opts = (pairs) => pairs.map(([id, label, hint]) => ({ id, label, hint }));

export const STEPS = [
  {
    id: "job", title: "The job", intro: "Start with what the robot has to do. Skip anything you don't know yet.",
    questions: [
      { id: "ind", type: "choice", label: "Which industry is it for?", options: INDUSTRIES, help: "This highlights the questions that usually decide it. It never removes a robot." },
      { id: "task", type: "choice", label: "What is the task?", options: TASKS },
      {
        id: "motion", type: "choice", label: "How does the tool have to move?", options: opts([
          ["straight", "Straight down only", "The part keeps its direction"],
          ["turn", "Straight down, and turns the part", "Needs 4 axes"],
          ["tilt", "Tilts or comes in at an angle", "Needs 5 or more axes"],
        ]),
      },
    ],
  },
  {
    id: "load", title: "The load", intro: "Everything that hangs on the robot counts, not only the part. If you don't know a weight, measure it.",
    questions: [
      { id: "part", type: "number", unit: "kg", label: "Heaviest part", help: "If it picks several at once, add them up." },
      { id: "grip", type: "number", unit: "kg", label: "Gripper or tool" },
      { id: "extra", type: "number", unit: "kg", label: "Cables, brackets, sensors" },
      { id: "margin", type: "number", unit: "%", label: "Spare capacity", zero: true, placeholder: "30", help: "30% is a rule of thumb, not a standard." },
      { id: "dist", type: "number", unit: "mm", label: "Flange to centre of the load", help: "Measured straight out from the robot's mounting face. A long tool can overload the wrist even when the weight is fine." },
      { id: "side", type: "number", unit: "mm", label: "Sideways offset of the load", zero: true, help: "How far the load sits off the centre line. Enter 0 if it is centred." },
    ],
  },
  {
    id: "place", title: "Reach and mounting", intro: "Measure from the centre of the robot's base to where the gripper bolts on, at the furthest position.",
    questions: [
      { id: "reach", type: "number", unit: "mm", label: "Furthest reach needed", help: "To the robot's flange, not to the part." },
      { id: "stroke", type: "number", unit: "mm", label: "Up and down travel needed", help: "Checked for SCARA robots only. For other types, check the maker's envelope drawing.",
        matters: { assembly: "SCARA robots suit this task, and their vertical travel is short.", "pick-place": "SCARA robots suit this task, and their vertical travel is short." } },
      { id: "mount", type: "choice", label: "How will it be mounted?", options: opts([["floor", "Floor or table"], ["wall", "Wall"], ["ceiling", "Ceiling"], ["angle", "At an angle"]]) },
    ],
  },
  {
    id: "speed", title: "Precision and speed", intro: "Ask for the precision the job needs, not the best available. Tighter numbers remove robots that would do.",
    questions: [
      { id: "rep", type: "number", unit: "± mm", label: "Repeatability needed", help: "How closely it must return to the same point. This is not absolute accuracy.",
        matters: { electronics: "Small parts and tight fits often make this the deciding number.", assembly: "Tight fits often make this the deciding number." } },
      { id: "ppm", type: "number", unit: "per min", label: "Parts per minute", help: "Makers test speed in different ways, so this only adds a flag. It never removes a robot.",
        matters: { packing: "Speed often decides this task. Plan a simulation early.", "pick-place": "Speed often decides this task. Plan a simulation early." } },
    ],
  },
  {
    id: "area", title: "Surroundings and people", intro: "Think about cleaning, coolant, dust and who works nearby.",
    questions: [
      { id: "people", type: "choice", label: "Will people share its space while it runs, without a fence?", options: opts([["yes", "Yes", "Shows cobots only"], ["no", "No, it will be guarded"]]),
        help: "A cobot is not automatically safe. The gripper, part and speed still need a risk assessment." },
      {
        id: "wet", type: "choice", label: "What will get on the robot?", options: opts([
          ["dry", "Nothing, dry and clean"], ["splash", "Dust or splashes", "IP54 or better"],
          ["jets", "Water or coolant jets", "IP55, IP65 or IP66"], ["washdown", "Hot high-pressure cleaning", "IP69K"],
        ]),
        matters: {
          food: "Ask how the line is cleaned, at what pressure and with which chemicals.", pharma: "Ask which cleaning chemicals are used.",
          metal: "Coolant and chips reach the wrist first.", finishing: "Grinding dust gets into joints and connectors.",
        },
      },
      { id: "clean", type: "choice", label: "Is it in a cleanroom?", options: opts([["none", "No"], ["3", "ISO class 3"], ["4", "ISO class 4"], ["5", "ISO class 5"], ["6", "ISO class 6"], ["7", "ISO class 7"], ["8", "ISO class 8"]]),
        matters: { electronics: "Common for semiconductor and display work.", pharma: "Common for sterile filling and handling." } },
      { id: "env", type: "multi", label: "Any special conditions?", options: opts([["food-grade", "Touches or passes over open food"], ["explosion-proof", "Explosive vapour or dust"], ["esd", "Static-sensitive parts"], ["foundry", "Foundry or forge"]]),
        matters: { food: "Open food normally needs a food-grade version.", painting: "Solvent paint normally needs an explosion-proof robot.", electronics: "Bare boards and chips are static-sensitive." } },
      { id: "tmin", type: "number", unit: "°C", label: "Coldest temperature", any: true, matters: { food: "Cold rooms can be below what a standard robot allows." } },
      { id: "tmax", type: "number", unit: "°C", label: "Hottest temperature", any: true },
    ],
  },
  {
    id: "control", title: "Controls and options", intro: "Match the robot to the machines and skills already on site.",
    questions: [
      { id: "net", type: "multi", label: "Which networks must it connect to?", options: opts([["profinet", "PROFINET"], ["ethernet-ip", "EtherNet/IP"], ["ethercat", "EtherCAT"], ["modbus-tcp", "Modbus TCP"], ["cc-link", "CC-Link"], ["cc-link-ie", "CC-Link IE"], ["devicenet", "DeviceNet"], ["profibus", "PROFIBUS"]]),
        help: "Pick what your PLC uses. It is often a paid option on the robot.", matters: { automotive: "Plants usually fix the network standard in advance." } },
      { id: "opt", type: "multi", label: "What else does the job need?", options: opts([["vision", "Vision"], ["force-sensing", "Force sensing"], ["conveyor-tracking", "Conveyor tracking"], ["extra-axes", "Extra axes, such as a rail or turntable"]]),
        matters: {
          packing: "Picking from a moving belt needs conveyor tracking, and often vision.", finishing: "Constant pressure on the surface needs force sensing.",
          "arc-welding": "A turntable or rail counts as extra axes.", logistics: "Mixed or loose items usually need vision.", inspection: "Camera inspection needs vision.",
        } },
      { id: "safe", type: "multi", label: "Which safety functions are needed?", options: opts([["safe-speed", "Safe speed limit"], ["safe-zone", "Safe zones"], ["safe-io", "Safe inputs and outputs"], ["safety-network", "Safety over the network"]]),
        help: "Your risk assessment decides this." },
    ],
  },
];

export const QUESTIONS = STEPS.flatMap((s) => s.questions);
const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
export const question = (id) => byId.get(id);
export const optionLabel = (qid, id) => byId.get(qid)?.options.find((o) => o.id === id)?.label ?? id;

/** Read one raw text value. Returns undefined when it is empty or not usable. */
export function parseAnswer(q, raw) {
  const s = String(raw ?? "").trim();
  if (!s) return undefined;
  if (q.type === "number") {
    const n = Number(s.replace(",", "."));
    if (!Number.isFinite(n) || (!q.any && (n < 0 || (n === 0 && !q.zero)))) return undefined;
    return n;
  }
  const valid = s.split(",").filter((v) => q.options.some((o) => o.id === v));
  return q.type === "multi" ? (valid.length ? [...new Set(valid)] : undefined) : valid[0];
}

export function readAnswers(params) {
  const a = {};
  for (const q of QUESTIONS) { const v = parseAnswer(q, params.get(q.id)); if (v !== undefined) a[q.id] = v; }
  return a;
}
export function writeAnswers(a) {
  const p = new URLSearchParams();
  for (const q of QUESTIONS) if (a[q.id] !== undefined) p.set(q.id, Array.isArray(a[q.id]) ? a[q.id].join(",") : a[q.id]);
  return p.toString();
}

/** Notes for a question that matters more in the chosen industry or task. */
export const mattersFor = (q, a) => [a.ind, a.task].filter((id) => id && q.matters?.[id]).map((id) => ({
  who: (INDUSTRIES.find((x) => x.id === id) ?? TASKS.find((x) => x.id === id)).label, text: q.matters[id],
}));

/** One line per answered question, for the summary. */
export function answerText(q, v) {
  if (q.type === "number") return q.unit === "± mm" ? `±${v} mm` : `${v} ${q.unit}`;
  return [].concat(v).map((id) => optionLabel(q.id, id)).join(", ");
}
