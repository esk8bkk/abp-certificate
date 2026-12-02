// Welcome screen: shows a live "boarded" count when the backend is set. Public count only.
import { POLL_MS } from "./config.js";
import { backendUrl, call } from "./luckydraw.js";
import { prizeCopy, resolveHats } from "./hats.js";

const prizeCount = document.getElementById("prize-count");
if (prizeCount) prizeCount.textContent = prizeCopy(resolveHats());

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
