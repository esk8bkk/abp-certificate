// Instructor draw: the server picks the winner (no repeats); the page spins and lands on it.
import { call, requirePin } from "./luckydraw.js";
import { resolveHats, saveHats } from "./hats.js";

const slot = document.getElementById("slot");
const seatEl = document.getElementById("seat");
const spinBtn = document.getElementById("spin");
const poolEl = document.getElementById("pool");
const roundEl = document.getElementById("round");
const offlineEl = document.getElementById("offline");
const winnersEl = document.getElementById("winners");
const tpl = document.getElementById("win-tpl");
const hatsTitle = document.getElementById("hats-title");
const hatModeEl = document.getElementById("hat-mode");
const settingsEl = document.getElementById("settings");
const gearBtn = document.getElementById("gear");

let pin = "";
let data = { seats: [], draws: [], round: "" };
let spinning = false;
let prizes = resolveHats();
const cards = [];

function cardLabel(i) {
  return prizes === 1 ? "ผู้โชคดี · Winner" : `ใบที่ ${i + 1} · Cap ${i + 1}`;
}

function buildCards() {
  winnersEl.querySelectorAll(".win").forEach((node) => node.remove());
  cards.length = 0;
  for (let i = 0; i < prizes; i += 1) {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.querySelector(".no").textContent = cardLabel(i);
    node.querySelector(".absent").addEventListener("click", () => markAbsent(i));
    winnersEl.appendChild(node);
    cards.push(node);
  }
}

function applyHats(n, { persist = false } = {}) {
  if (n !== 1 && n !== 3) return;
  if (spinning && n !== prizes) return;
  prizes = n;
  document.body.classList.toggle("hats-1", n === 1);
  document.body.classList.toggle("hats-3", n === 3);
  winnersEl.classList.toggle("hats-1", n === 1);
  winnersEl.classList.toggle("hats-3", n === 3);
  hatsTitle.textContent = n === 1 ? "ผู้โชคดี 1 ท่าน · 1 winner" : "ผู้โชคดี 3 ท่าน · 3 winners";
  hatModeEl.textContent = n === 1 ? "โหมด 1 หมวก" : "โหมด 3 หมวก";
  document.querySelectorAll(".hat-opt").forEach((btn) => {
    const on = Number(btn.dataset.hats) === n;
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.classList.toggle("on", on);
  });
  if (persist) saveHats(n);
  buildCards();
  if (!spinning) render();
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
  btn.addEventListener("click", () => {
    applyHats(Number(btn.dataset.hats), { persist: true });
  });
});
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

const winners = () => data.draws.filter((d) => d.result === "win").map((d) => d.seat);
const drawnAll = () => new Set(data.draws.map((d) => d.seat));
const pool = () => data.seats.map((s) => s.seat).filter((s) => !drawnAll().has(s));
const orgOf = (seat) => (data.seats.find((s) => s.seat === seat) || {}).org || "";

function render(justSeat) {
  roundEl.textContent = `รอบ ${data.round}`;
  poolEl.textContent = String(pool().length);
  const w = winners();
  cards.forEach((card, i) => {
    const seat = w[i];
    card.classList.toggle("filled", Boolean(seat));
    card.classList.toggle("just", Boolean(seat) && seat === justSeat);
    card.querySelector(".seat-no").textContent = seat || "– –";
    card.querySelector(".org").textContent = seat ? orgOf(seat) : "";
    card.dataset.seat = seat || "";
  });
  spinBtn.disabled = spinning || w.length >= prizes || pool().length === 0;
  spinBtn.textContent = w.length >= prizes
    ? (prizes === 1 ? "ครบ 1 ใบแล้ว · Cap drawn" : "ครบ 3 ใบแล้ว · All caps drawn")
    : "สุ่มผู้โชคดี · Draw";
  window.__ld = { round: data.round, winners: w, pool: pool(), issued: data.seats.map((s) => s.seat), spinning, hats: prizes };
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
  if (!candidates.length || winners().length >= prizes) return;
  spinning = true;
  render();
  slot.classList.remove("landed");
  slot.classList.add("spinning");
  const started = performance.now();
  let result = null;
  let failed = null;
  const request = call("draw", { pin }).then((r) => { result = r; }, (e) => { failed = e; });
  // fast phase: at least 2.4 s, until the server answers
  let i = 0;
  while (performance.now() - started < 2400 || (!result && !failed)) {
    seatEl.textContent = candidates[Math.floor(Math.random() * candidates.length)];
    i += 1;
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
  // slow down and land on the server's pick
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
  if (!confirm(`ที่นั่ง ${seat} ไม่อยู่ในห้อง สุ่มใบที่ ${i + 1} ใหม่?`)) return;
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

applyHats(prizes);

requirePin((p) => {
  pin = p;
  load();
  (async function loop() {
    await sleep(5000);
    if (!spinning) await load();
    loop();
  })();
});
