// Shared client for the lucky-draw backend (Apps Script web app or tools/mock_backend.py).
import { BACKEND_URL } from "./config.js";

export const SEAT_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "J", "K"];
export const ROWS = 60;
export const SEAT_RE = /^([1-9]|[1-5][0-9]|60)[A-HJK]$/;

// ?backend=... overrides config.js (handy for local tests).
export function backendUrl() {
  const override = new URLSearchParams(location.search).get("backend");
  // Tests can force a local-only pass with ?backend=off (no third-party request).
  if (override === "off" || override === "0") return "";
  // Only local addresses, so a shared link can't point students at another server.
  if (override && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(override)) return override;
  return BACKEND_URL || "";
}

function withTimeout(ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
}

// POST as text/plain so the browser sends a "simple" request (no CORS preflight),
// which is what Apps Script web apps accept.
export async function call(action, payload = {}, timeoutMs = 8000) {
  const url = backendUrl();
  if (!url) throw new Error("no-backend");
  const t = withTimeout(timeoutMs);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, ...payload }),
      redirect: "follow",
      signal: t.signal,
      credentials: "omit",
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`http ${response.status}`);
    const data = await response.json();
    if (!data || data.ok !== true) {
      const error = new Error((data && data.error) || "backend");
      error.code = data && data.error;
      throw error;
    }
    return data;
  } finally {
    t.done();
  }
}

export function seatSortKey(seat) {
  const m = /^(\d+)([A-K])$/.exec(seat || "");
  if (!m) return 9999;
  return Number(m[1]) * 20 + SEAT_LETTERS.indexOf(m[2]);
}

// ---- instructor PIN (light protection only: hides the screens from students) ----
const PIN_KEY = "abp-ld-pin";

export function savedPin() {
  try { return sessionStorage.getItem(PIN_KEY) || ""; } catch { return ""; }
}

export function forgetPin() {
  try { sessionStorage.removeItem(PIN_KEY); } catch { /* ignore */ }
}

export function requirePin(onReady) {
  const gate = document.getElementById("pin-gate");
  const form = document.getElementById("pin-form");
  const input = document.getElementById("pin-input");
  const msg = document.getElementById("pin-msg");
  async function tryPin(pin, silent) {
    try {
      const data = await call("auth", { pin });
      try { sessionStorage.setItem(PIN_KEY, pin); } catch { /* ignore */ }
      gate.hidden = true;
      onReady(pin, data);
      return true;
    } catch (error) {
      if (!silent) {
        msg.textContent = error.code === "pin"
          ? "รหัสไม่ถูกต้อง · Wrong code"
          : error.message === "no-backend"
            ? "ยังไม่ได้ใส่ BACKEND_URL ใน js/config.js"
            : "ติดต่อระบบไม่ได้ ลองอีกครั้ง · Backend unreachable";
      }
      return false;
    }
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    msg.textContent = "กำลังตรวจรหัส…";
    await tryPin(input.value.trim(), false);
  });
  const pin = savedPin();
  gate.hidden = false;
  if (pin) {
    tryPin(pin, true).then((ok) => { if (!ok) { forgetPin(); input.focus(); } });
  } else {
    input.focus();
  }
}
