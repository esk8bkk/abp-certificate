// Instructor counter: live passenger count + seat map. Polls the backend.
import { POLL_MS } from "./config.js";
import { call, requirePin, ROWS, SEAT_LETTERS, seatSortKey } from "./luckydraw.js";

const countEl = document.getElementById("count");
const latestEl = document.getElementById("latest");
const mapEl = document.getElementById("seatmap");
const roundEl = document.getElementById("round");
const offlineEl = document.getElementById("offline");
const confirmEl = document.getElementById("confirm");

const seatEls = new Map();
let known = new Set();
let round = "";
let pin = "";
let first = true;

// Grid rows: header, A B C, aisle, D E F G, aisle, H J K
const LAYOUT = ["#", "A", "B", "C", "-", "D", "E", "F", "G", "-", "H", "J", "K"];

function buildMap() {
  mapEl.innerHTML = "";
  LAYOUT.forEach((key, r) => {
    for (let c = 0; c <= ROWS; c += 1) {
      const cell = document.createElement("div");
      cell.style.gridRow = String(r + 1);
      cell.style.gridColumn = String(c + 1);
      if (key === "#") {
        if (c > 0 && (c === 1 || c % 5 === 0)) { cell.className = "rowno"; cell.textContent = String(c); }
      } else if (key === "-") {
        continue;
      } else if (c === 0) {
        cell.className = "letter";
        cell.textContent = key;
      } else {
        cell.className = "seat";
        cell.dataset.seat = `${c}${key}`;
        seatEls.set(`${c}${key}`, cell);
      }
      mapEl.appendChild(cell);
    }
  });
}

function bump() {
  countEl.classList.remove("bump");
  void countEl.offsetWidth;
  countEl.classList.add("bump");
  setTimeout(() => countEl.classList.remove("bump"), 260);
}

function render(data) {
  if (data.round !== round) {
    round = data.round;
    known = new Set();
    for (const el of seatEls.values()) el.className = "seat";
    latestEl.innerHTML = "";
    first = true;
  }
  roundEl.textContent = `รอบ ${round}`;
  const seats = data.seats || [];
  const fresh = seats.filter((s) => !known.has(s.seat));
  const won = new Set((data.draws || []).filter((d) => d.result === "win").map((d) => d.seat));
  for (const s of seats) {
    const el = seatEls.get(s.seat);
    if (!el) continue;
    el.classList.add("taken");
    el.classList.toggle("won", won.has(s.seat));
  }
  fresh.forEach((s, i) => {
    known.add(s.seat);
    const el = seatEls.get(s.seat);
    if (!el || first) return;
    setTimeout(() => {
      el.classList.add("fresh");
      const tip = document.createElement("span");
      tip.className = "seat-tip";
      tip.textContent = s.seat;
      el.appendChild(tip);
      setTimeout(() => { el.classList.remove("fresh"); tip.remove(); }, 2600);
    }, Math.min(i, 12) * 140);
  });
  if (String(seats.length) !== countEl.textContent) {
    countEl.textContent = String(seats.length);
    if (!first) bump();
  }
  // latest 12, newest first
  const latest = seats.slice(-12).reverse();
  const freshSet = new Set(fresh.map((s) => s.seat));
  latestEl.innerHTML = "";
  for (const s of latest) {
    const chip = document.createElement("span");
    chip.className = `chip${freshSet.has(s.seat) && !first ? " new" : ""}`;
    chip.textContent = s.seat;
    latestEl.appendChild(chip);
  }
  first = false;
  window.__ld = { count: seats.length, round, seats: seats.map((s) => s.seat).sort((a, b) => seatSortKey(a) - seatSortKey(b)) };
}

async function poll() {
  try {
    const data = await call("seats", { pin });
    offlineEl.hidden = true;
    render(data);
  } catch (error) {
    if (error.code === "pin") location.reload();
    offlineEl.hidden = false;
  }
}

document.getElementById("reset").addEventListener("click", () => confirmEl.showModal());
document.getElementById("confirm-no").addEventListener("click", () => confirmEl.close());
document.getElementById("confirm-yes").addEventListener("click", async () => {
  confirmEl.close();
  try {
    await call("reset", { pin });
    await poll();
  } catch {
    offlineEl.hidden = false;
  }
});

buildMap();
requirePin((p) => {
  pin = p;
  (async function loop() {
    await poll();
    setTimeout(loop, POLL_MS);
  })();
});
