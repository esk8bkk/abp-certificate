// Instructor draw: the server picks the winner (no repeats); the page spins and lands on it.
import { call, requirePin } from "./luckydraw.js";
import {
  ASSIGN_KEY,
  CAP_ART,
  PEN_ART,
  modeMeta,
  readViewRound,
  resolveMode,
  saveMode,
  saveViewRound,
} from "./prizes.js";

const PEN_COUNT = 5;
const slot = document.getElementById("slot");
const seatEl = document.getElementById("seat");
const spinBtn = document.getElementById("spin");
const poolEl = document.getElementById("pool");
const roundEl = document.getElementById("round");
const offlineEl = document.getElementById("offline");
const winnersEl = document.getElementById("winners");
const tpl = document.getElementById("win-tpl");
const hatsTitle = document.getElementById("hats-title");
const modeBadge = document.getElementById("mode-badge");
const pageSub = document.getElementById("page-sub");
const stageLabel = document.getElementById("stage-label");
const settingsEl = document.getElementById("settings");
const gearBtn = document.getElementById("gear");
const toCapBtn = document.getElementById("to-cap");
const toPenBtn = document.getElementById("to-pen");
const penSummary = document.getElementById("pen-summary");
const penChips = document.getElementById("pen-chips");

let pin = "";
let data = { seats: [], draws: [], round: "" };
let spinning = false;
let mode = resolveMode();
let viewRound = readViewRound();
const cards = [];

const wins = () => data.draws.filter((d) => d.result === "win").map((d) => d.seat);
const drawnAll = () => new Set(data.draws.map((d) => d.seat));
const pool = () => data.seats.map((s) => s.seat).filter((s) => !drawnAll().has(s));
const orgOf = (seat) => (data.seats.find((s) => s.seat === seat) || {}).org || "";

function readAssignAll() {
  try { return JSON.parse(localStorage.getItem(ASSIGN_KEY) || "{}"); } catch { return {}; }
}
function writeAssignAll(all) {
  try { localStorage.setItem(ASSIGN_KEY, JSON.stringify(all)); } catch { /* ignore */ }
}

// Remember which win is a pen vs a cap, so an absent pen cannot pull the cap into the pen list.
function syncAssign() {
  const all = readAssignAll();
  const rnd = data.round || "";
  const map = { ...(all[rnd] || {}) };
  const winSet = new Set(wins());
  let changed = false;
  for (const seat of Object.keys(map)) {
    if (!winSet.has(seat)) {
      delete map[seat];
      changed = true;
    }
  }
  const unassigned = wins().filter((seat) => !map[seat]);
  if (unassigned.length === 1) {
    const seat = unassigned[0];
    const pens = Object.values(map).filter((v) => v === "pen").length;
    const caps = Object.values(map).filter((v) => v === "cap").length;
    if (viewRound === "cap" && caps < 1) map[seat] = "cap";
    else if (pens < PEN_COUNT) map[seat] = "pen";
    else map[seat] = "cap";
    changed = true;
  } else if (unassigned.length > 1) {
    let pens = Object.values(map).filter((v) => v === "pen").length;
    for (const seat of unassigned) {
      if (pens < PEN_COUNT) {
        map[seat] = "pen";
        pens += 1;
      } else {
        map[seat] = "cap";
      }
    }
    changed = true;
  }
  if (changed && rnd) {
    all[rnd] = map;
    writeAssignAll(all);
  }
  return map;
}

const penWinners = () => {
  if (mode !== "pens") return [];
  const map = syncAssign();
  return wins().filter((seat) => map[seat] === "pen");
};
const capWinners = () => {
  if (mode !== "pens") return [];
  const map = syncAssign();
  return wins().filter((seat) => map[seat] === "cap");
};
const visibleWinners = () => {
  if (mode !== "pens") return wins();
  return viewRound === "cap" ? capWinners() : penWinners();
};
const roundComplete = () => {
  if (mode !== "pens") return wins().length >= modeMeta(mode).prizes;
  return viewRound === "cap" ? capWinners().length >= 1 : penWinners().length >= PEN_COUNT;
};

function setArt(node, kind) {
  const art = kind === "pen" ? PEN_ART : CAP_ART;
  const webp = node.querySelector(".prize-webp");
  const img = node.querySelector(".prize-img");
  if (webp) webp.srcset = art.webp;
  if (img) {
    img.src = art.png;
    img.alt = art.alt;
    img.className = `prize-img ${kind === "pen" ? "pens" : "cap"}`;
  }
  node.classList.toggle("art-pen", kind === "pen");
  node.classList.toggle("art-cap", kind !== "pen");
}

function cardLabel(i) {
  if (mode === "pens" && viewRound === "pen") return `ปากกา exclusive · รางวัลที่ ${i + 1}/${PEN_COUNT}`;
  if (mode === "pens" && viewRound === "cap") return "หมวก YOU ARE GOOD";
  if (mode === "caps1") return "ผู้โชคดี · Winner";
  return `ใบที่ ${i + 1} · Cap ${i + 1}`;
}

function cardCount() {
  if (mode === "pens") return viewRound === "cap" ? 1 : PEN_COUNT;
  return modeMeta(mode).prizes;
}

function buildCards() {
  winnersEl.querySelectorAll(".win").forEach((node) => node.remove());
  cards.length = 0;
  const kind = mode === "pens" && viewRound === "pen" ? "pen" : "cap";
  for (let i = 0; i < cardCount(); i += 1) {
    const node = tpl.content.firstElementChild.cloneNode(true);
    setArt(node, kind);
    node.querySelector(".no").textContent = cardLabel(i);
    node.querySelector(".absent").addEventListener("click", () => markAbsent(i));
    winnersEl.appendChild(node);
    cards.push(node);
  }
}

function applyMode(next, { persist = false, keepRound = false } = {}) {
  if (!modeMeta(next) || (spinning && next !== mode)) return;
  mode = next;
  const meta = modeMeta(mode);
  if (mode !== "pens") {
    viewRound = "pen";
  } else if (penWinners().length < PEN_COUNT) {
    viewRound = "pen";
  } else if (!keepRound) {
    viewRound = (readViewRound() === "cap" || capWinners().length) ? "cap" : "pen";
  } else if (viewRound !== "cap") {
    viewRound = "pen";
  }
  document.body.classList.remove("mode-pens", "mode-caps3", "mode-caps1", "round-pen", "round-cap", "hats-1", "hats-3");
  document.body.classList.add(`mode-${mode}`);
  if (mode === "pens") document.body.classList.add(viewRound === "cap" ? "round-cap" : "round-pen");
  if (mode === "caps1") document.body.classList.add("hats-1");
  if (mode === "caps3") document.body.classList.add("hats-3");
  winnersEl.classList.toggle("hats-1", mode === "caps1" || (mode === "pens" && viewRound === "cap"));
  winnersEl.classList.toggle("hats-3", mode === "caps3");
  modeBadge.textContent = meta.badge;
  pageSub.textContent = meta.subtitle;
  document.querySelectorAll(".hat-opt").forEach((btn) => {
    const on = btn.dataset.mode === mode;
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.classList.toggle("on", on);
  });
  if (persist) saveMode(mode);
  saveViewRound(mode === "pens" ? viewRound : "pen");
  buildCards();
  if (!spinning) render();
}

function setViewRound(next) {
  if (mode !== "pens" || spinning) return;
  if (next === "cap" && penWinners().length < PEN_COUNT) return;
  viewRound = next === "cap" ? "cap" : "pen";
  saveViewRound(viewRound);
  applyMode(mode, { keepRound: true });
}

function openSettings() {
  settingsEl.hidden = false;
  gearBtn.setAttribute("aria-expanded", "true");
}

function closeSettings() {
  settingsEl.hidden = true;
  gearBtn.setAttribute("aria-expanded", "false");
}

gearBtn.addEventListener("click", () => {
  if (settingsEl.hidden) openSettings();
  else closeSettings();
});
document.getElementById("settings-close").addEventListener("click", closeSettings);
document.querySelectorAll(".hat-opt").forEach((btn) => {
  btn.addEventListener("click", () => applyMode(btn.dataset.mode, { persist: true }));
});
toCapBtn.addEventListener("click", () => setViewRound("cap"));
toPenBtn.addEventListener("click", () => setViewRound("pen"));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !settingsEl.hidden) {
    e.preventDefault();
    closeSettings();
  }
});
document.addEventListener("pointerdown", (e) => {
  if (settingsEl.hidden) return;
  if (settingsEl.contains(e.target) || gearBtn.contains(e.target)) return;
  closeSettings();
});

function renderPenSummary() {
  const pens = penWinners();
  const show = mode === "pens" && viewRound === "cap";
  penSummary.hidden = !show;
  if (!show) return;
  penChips.replaceChildren();
  pens.forEach((seat) => {
    const chip = document.createElement("span");
    chip.className = "pen-chip";
    chip.textContent = seat;
    penChips.appendChild(chip);
  });
}

function render(justSeat) {
  if (mode === "pens" && viewRound === "cap" && penWinners().length < PEN_COUNT) {
    viewRound = "pen";
    saveViewRound("pen");
    applyMode(mode, { keepRound: true });
    return;
  }
  const meta = modeMeta(mode);
  roundEl.textContent = `รอบ ${data.round}`;
  poolEl.textContent = String(pool().length);
  const shown = visibleWinners();
  cards.forEach((card, i) => {
    const seat = shown[i];
    card.classList.toggle("filled", Boolean(seat));
    card.classList.toggle("just", Boolean(seat) && seat === justSeat);
    card.querySelector(".seat-no").textContent = seat || "– –";
    card.querySelector(".org").textContent = seat ? orgOf(seat) : "";
    card.dataset.seat = seat || "";
  });

  if (mode === "pens") {
    stageLabel.hidden = false;
    if (viewRound === "pen") {
      stageLabel.textContent = `รอบที่ 1 จาก 2 · ปากกา exclusive  (${penWinners().length}/${PEN_COUNT})`;
      hatsTitle.textContent = "ปากกา exclusive · 5 รางวัล";
    } else {
      stageLabel.textContent = "รอบที่ 2 จาก 2 · หมวก YOU ARE GOOD";
      hatsTitle.textContent = "ผู้โชคดีหมวก · 1 winner";
    }
    const pensDone = penWinners().length >= PEN_COUNT;
    toCapBtn.hidden = viewRound !== "pen";
    toCapBtn.disabled = !pensDone;
    toPenBtn.hidden = viewRound !== "cap";
  } else {
    stageLabel.hidden = true;
    hatsTitle.textContent = meta.title;
    toCapBtn.hidden = true;
    toPenBtn.hidden = true;
  }
  renderPenSummary();

  const done = roundComplete();
  spinBtn.disabled = spinning || done || pool().length === 0;
  if (mode === "pens" && viewRound === "pen") {
    spinBtn.textContent = done ? "ครบ 5 ปากกาแล้ว · Pens drawn" : "สุ่มผู้โชคดี · Draw";
  } else if (mode === "pens" && viewRound === "cap") {
    spinBtn.textContent = done ? "ครบรางวัลแล้ว · All prizes drawn" : "สุ่มผู้โชคดีหมวก · Draw cap";
  } else if (mode === "caps1") {
    spinBtn.textContent = done ? "ครบ 1 ใบแล้ว · Cap drawn" : "สุ่มผู้โชคดี · Draw";
  } else {
    spinBtn.textContent = done ? "ครบ 3 ใบแล้ว · All caps drawn" : "สุ่มผู้โชคดี · Draw";
  }

  window.__ld = {
    round: data.round,
    mode,
    viewRound: mode === "pens" ? viewRound : null,
    winners: wins(),
    penWinners: penWinners(),
    capWinners: capWinners(),
    pool: pool(),
    issued: data.seats.map((s) => s.seat),
    spinning,
    hats: mode === "caps1" ? 1 : mode === "caps3" ? 3 : null,
  };
}

async function load() {
  try {
    data = await call("seats", { pin });
    offlineEl.hidden = true;
  } catch (error) {
    if (error.code === "pin") location.reload();
    offlineEl.hidden = false;
  }
  if (!spinning) render();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function confetti() {
  const box = document.getElementById("confetti");
  const colors = ["#e0b84f", "#b72d7c", "#f7f3ee", "#ff7cc0", "#f6e2a6"];
  for (let i = 0; i < 90; i += 1) {
    const bit = document.createElement("i");
    bit.style.left = `${Math.random() * 100}%`;
    bit.style.background = colors[i % colors.length];
    bit.style.animationDuration = `${2.2 + Math.random() * 2}s`;
    bit.style.animationDelay = `${Math.random() * 0.6}s`;
    box.appendChild(bit);
    setTimeout(() => bit.remove(), 5200);
  }
}

async function spin() {
  if (spinning) return;
  const candidates = pool();
  if (!candidates.length || roundComplete()) return;
  spinning = true;
  render();
  slot.classList.remove("landed");
  slot.classList.add("spinning");
  const started = performance.now();
  let result = null;
  let failed = null;
  const request = call("draw", { pin }).then((r) => { result = r; }, (e) => { failed = e; });
  // fast phase: at least 2.4 s, until the server answers
  while (performance.now() - started < 2400 || (!result && !failed)) {
    seatEl.textContent = candidates[Math.floor(Math.random() * candidates.length)];
    await sleep(55);
    if (performance.now() - started > 15000) break;
  }
  await request;
  if (!result) {
    slot.classList.remove("spinning");
    seatEl.textContent = "– –";
    offlineEl.hidden = false;
    spinning = false;
    render();
    return;
  }
  slot.classList.remove("spinning");
  const delays = [90, 120, 160, 210, 270, 340, 430];
  for (const d of delays) {
    seatEl.textContent = candidates[Math.floor(Math.random() * candidates.length)];
    await sleep(d);
  }
  seatEl.textContent = result.seat;
  slot.classList.add("landed");
  confetti();
  spinning = false;
  await load();
  render(result.seat);
}

async function markAbsent(i) {
  const seat = cards[i].dataset.seat;
  if (!seat || spinning) return;
  const label = mode === "pens" && viewRound === "pen"
    ? `รางวัลที่ ${i + 1}`
    : mode === "pens"
      ? "รางวัลหมวก"
      : `ใบที่ ${i + 1}`;
  if (!confirm(`ที่นั่ง ${seat} ไม่อยู่ในห้อง สุ่ม${label}ใหม่?`)) return;
  try {
    await call("absent", { pin, seat });
  } catch {
    offlineEl.hidden = false;
  }
  await load();
}

spinBtn.addEventListener("click", spin);
document.addEventListener("keydown", (e) => {
  if ((e.code === "Space" || e.code === "Enter") && document.getElementById("pin-gate").hidden) {
    if (!settingsEl.hidden) return;
    if (e.target && (e.target.closest("button, input, a, .settings") || e.target.id === "gear")) return;
    e.preventDefault();
    if (!spinBtn.disabled) spin();
  }
});

applyMode(mode, { keepRound: true });

requirePin((p) => {
  pin = p;
  load();
  (async function loop() {
    await sleep(5000);
    if (!spinning) await load();
    loop();
  })();
});
