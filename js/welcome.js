// Welcome screen: shows a live "boarded" count when the backend is set. Public count only.
import { POLL_MS } from "./config.js";
import { backendUrl, call } from "./luckydraw.js";
import { resolveMode } from "./prizes.js";

const mode = resolveMode();
document.body.classList.remove("mode-pens", "mode-caps3", "mode-caps1");
document.body.classList.add(`mode-${mode}`);

const pens = document.getElementById("prize-pens");
const caps = document.getElementById("prize-caps");
const prizeCount = document.getElementById("prize-count");
if (mode === "pens") {
  if (pens) pens.hidden = false;
  if (caps) caps.hidden = true;
} else {
  if (pens) pens.hidden = true;
  if (caps) caps.hidden = false;
  if (prizeCount) {
    prizeCount.textContent = mode === "caps1"
      ? "ลุ้นรับหมวก YOU ARE GOOD 1 ใบ"
      : "ลุ้นรับหมวก YOU ARE GOOD 3 ใบ";
  }
}

const live = document.getElementById("live");

async function tick() {
  try {
    const data = await call("status", {}, 6000);
    live.textContent = `ขึ้นเครื่องแล้ว ${data.count} คน · ${data.count} boarded`;
    live.hidden = false;
  } catch {
    live.hidden = true;
  }
}

if (backendUrl()) {
  tick();
  setInterval(tick, Math.max(POLL_MS, 5000));
}
