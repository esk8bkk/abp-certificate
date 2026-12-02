// Headless test of the lucky-draw add-on against tools/mock_backend.py.
// Usage: node tests/luckydraw.mjs <artifact-dir>
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire("/tmp/abp-test/package.json");
const puppeteer = require("puppeteer-core");

const out = path.resolve(process.argv[2] || "/tmp/ld-artifacts");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = 18766;
const API = 18791;
const PIN = "4321";
const base = `http://127.0.0.1:${SITE}`;
const backend = `http://127.0.0.1:${API}/exec`;
const q = `backend=${encodeURIComponent(backend)}`;
const SEAT_RE = /^([1-9]|[1-5][0-9]|60)[A-HJK]$/;
const results = [];

function ok(name, cond, detail = "") {
  results.push({ name, pass: Boolean(cond), detail });
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? " · " + detail : ""}`);
  if (!cond) process.exitCode = 1;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitHttp(url) {
  for (let i = 0; i < 60; i += 1) {
    try { if ((await fetch(url)).ok) return; } catch { /* retry */ }
    await sleep(100);
  }
  throw new Error(`no server at ${url}`);
}

function startMock() {
  return spawn("python3", [path.join(root, "tools/mock_backend.py"), String(API), "--pin", PIN, "--delay", "0.03"], { stdio: "ignore" });
}

const api = (action, extra = {}) => fetch(backend, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ action, ...extra }) }).then((r) => r.json());

async function openPass(browser, url, viewport = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport(viewport);
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => window.__abpTest, { timeout: 20000 });
  return { ctx, page };
}

async function enterPin(page) {
  await page.waitForSelector("#pin-input", { visible: true });
  await page.type("#pin-input", PIN);
  await page.click("#pin-form button");
  await page.waitForFunction(() => document.getElementById("pin-gate").hidden);
}

async function main() {
  await mkdir(out, { recursive: true });
  const site = spawn("python3", ["-m", "http.server", String(SITE), "--bind", "127.0.0.1"], { cwd: root, stdio: "ignore" });
  let mock = startMock();
  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", protocolTimeout: 60000, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    await waitHttp(`${base}/`);
    await waitHttp(`${backend}?action=status`);

    // --- welcome ---
    const w = await browser.newPage();
    await w.setViewport({ width: 1920, height: 1080 });
    await w.goto(`${base}/welcome.html?${q}`, { waitUntil: "networkidle0" });
    await w.waitForFunction(() => !document.getElementById("live").hidden);
    await w.screenshot({ path: path.join(out, "welcome-1920x1080.png") });
    ok("welcome renders + live count", true, await w.$eval("#live", (e) => e.textContent));

    // --- counter opened before students arrive ---
    const counter = await browser.newPage();
    await counter.setViewport({ width: 1920, height: 1080 });
    await counter.goto(`${base}/counter.html?${q}`, { waitUntil: "load" });
    // wrong PIN first
    await counter.waitForSelector("#pin-input", { visible: true });
    await counter.type("#pin-input", "9999");
    await counter.click("#pin-form button");
    await counter.waitForFunction(() => /ไม่ถูกต้อง/.test(document.getElementById("pin-msg").textContent));
    ok("wrong PIN rejected", true);
    await counter.$eval("#pin-input", (e) => { e.value = ""; });
    await enterPin(counter);
    await counter.waitForFunction(() => window.__ld && window.__ld.count === 0);
    ok("counter starts at 0", true);

    // --- 20 students concurrently, each in its own browser profile ---
    const students = await Promise.all(Array.from({ length: 20 }, () => openPass(browser, `${base}/?test=1&${q}`)));
    const draws = await Promise.all(students.map(({ page }) => page.evaluate(() => window.__abpTest.draw())));
    const seats = draws.map((d) => d.seat);
    ok("20 students all got a backend seat", draws.every((d) => d.mode === "backend" && SEAT_RE.test(d.seat)), seats.join(" "));
    ok("20 seats unique", new Set(seats).size === 20);
    const shown = await Promise.all(students.map(({ page }) => page.evaluate(() => window.__abpTest.displayValues().seat)));
    ok("pass shows the server seat", shown.every((s, i) => s === seats[i]));
    const ro = await students[0].page.$eval("#field-seat", (e) => e.readOnly);
    ok("seat field locked when from backend", ro);

    // org update + reload keeps seat
    const s0 = students[0].page;
    await s0.bringToFront();
    await s0.screenshot({ path: path.join(out, "phone-pass-top.png") });
    await s0.type("#field-org", "มหาวิทยาลัยทดสอบ");
    await s0.$eval("#field-org", (e) => e.dispatchEvent(new Event("change", { bubbles: true })));
    await sleep(400);
    await s0.screenshot({ path: path.join(out, "phone-pass-org-field.png") });
    await s0.reload({ waitUntil: "load" });
    await s0.waitForFunction(() => window.__abpTest);
    const again = await s0.evaluate(() => window.__abpTest.draw().seat);
    ok("reload on same phone keeps seat", again === seats[0], `${seats[0]} -> ${again}`);

    const dump = await (await fetch(`http://127.0.0.1:${API}/__dump`)).json();
    const keys = new Set(dump.seats.flatMap((r) => Object.keys(r)));
    const allowed = new Set(["org", "round", "seat", "ts", "clientId"]);
    ok("backend stores only round/seat/ts/org/clientId", [...keys].every((k) => allowed.has(k)) && keys.has("seat") && keys.has("round"), [...keys].join(","));
    ok("org saved for student 0", dump.seats.find((r) => r.seat === seats[0])?.org === "มหาวิทยาลัยทดสอบ");
    ok("backend has exactly 20 rows", dump.seats.length === 20);

    await counter.waitForFunction(() => window.__ld && window.__ld.count === 20, { timeout: 10000 });
    const tiles = await counter.$$eval(".seat.taken", (els) => els.map((e) => e.dataset.seat));
    ok("counter shows 20", true, `${tiles.length} seats lit`);
    ok("seat map matches issued seats", tiles.length === 20 && tiles.every((t) => seats.includes(t)));

    // one more student arrives while counter is open -> pop animation screenshot
    const late = await openPass(browser, `${base}/?test=1&${q}`);
    const lateSeat = await late.page.evaluate(() => window.__abpTest.draw().seat);
    await counter.waitForFunction(() => window.__ld.count === 21, { timeout: 10000 });
    await sleep(350);
    await counter.screenshot({ path: path.join(out, "counter-1920x1080.png") });
    ok("late student pops onto counter", true, lateSeat);
    seats.push(lateSeat);

    // --- draw ---
    const d = await browser.newPage();
    await d.bringToFront();
    await d.setViewport({ width: 1920, height: 1080 });
    await d.goto(`${base}/draw.html?${q}&mode=caps3`, { waitUntil: "load" });
    await enterPin(d);
    await d.waitForFunction(() => window.__ld && window.__ld.issued.length === 21);
    await d.click("#spin");
    await sleep(900);
    await d.screenshot({ path: path.join(out, "draw-mid-spin.png") });
    ok("mid-spin", await d.evaluate(() => window.__ld.spinning || document.getElementById("slot").classList.contains("spinning")));
    await d.waitForFunction(() => window.__ld.winners.length === 1 && !window.__ld.spinning, { timeout: 20000 });
    for (let k = 2; k <= 3; k += 1) {
      await d.click("#spin");
      await d.waitForFunction((n) => window.__ld.winners.length === n && !window.__ld.spinning, { timeout: 20000 }, k);
    }
    await sleep(700);
    const st = await d.evaluate(() => window.__ld);
    ok("3 winners, distinct", st.winners.length === 3 && new Set(st.winners).size === 3, st.winners.join(" "));
    ok("winners are issued seats", st.winners.every((s) => seats.includes(s)));
    ok("draw button disabled after 3", await d.$eval("#spin", (b) => b.disabled));
    await sleep(1500);
    await d.screenshot({ path: path.join(out, "draw-winners.png") });
    // absent -> redraw
    d.once("dialog", (dlg) => dlg.accept());
    const absentSeat = st.winners[1];
    await d.click(".win:nth-of-type(2) .absent");
    await d.waitForFunction(() => window.__ld.winners.length === 2);
    await d.click("#spin");
    await d.waitForFunction(() => window.__ld.winners.length === 3 && !window.__ld.spinning, { timeout: 20000 });
    const st2 = await d.evaluate(() => window.__ld);
    ok("absent winner replaced, no repeats", !st2.winners.includes(absentSeat) && new Set(st2.winners).size === 3, st2.winners.join(" "));
    const serverDraws = (await api("seats", { pin: PIN })).draws;
    ok("server draws never repeat", new Set(serverDraws.map((x) => x.seat)).size === serverDraws.length, `${serverDraws.length} draws`);

    // --- reset ---
    await Promise.all(students.map(({ ctx }) => ctx.close()));
    await counter.bringToFront();
    await counter.click("#reset");
    await counter.click("#confirm-yes");
    await counter.waitForFunction(() => window.__ld.count === 0, { timeout: 10000 });
    ok("reset -> counter 0, new round", (await counter.evaluate(() => window.__ld.round)) !== st.round);
    const fresh = await openPass(browser, `${base}/?test=1&${q}`);
    const fr = await fresh.page.evaluate(() => window.__abpTest.draw());
    ok("new round accepts new seats", fr.mode === "backend" && fr.round !== st.round);
    await counter.waitForFunction(() => window.__ld.count === 1, { timeout: 10000 });
    await d.bringToFront();
    await d.reload({ waitUntil: "load" });
    await d.waitForFunction(() => window.__ld && window.__ld.round !== undefined && window.__ld.issued.length === 1);
    ok("draw page sees fresh round (0 winners)", (await d.evaluate(() => window.__ld.winners.length)) === 0);

    // --- backend down ---
    mock.kill("SIGKILL");
    await sleep(300);
    const down = await openPass(browser, `${base}/?test=1&${q}`);
    const dd = await down.page.evaluate(() => ({ draw: window.__abpTest.draw(), seat: window.__abpTest.displayValues().seat, msg: document.getElementById("draw-status").textContent }));
    ok("backend down -> local seat, page works", dd.draw.mode === "local" && SEAT_RE.test(dd.seat), `${dd.seat} · ${dd.msg}`);
    const input = await down.page.$("#photo");
    await input.uploadFile(path.join(root, "tests/fixtures/sample-photo.png"));
    await down.page.waitForFunction(() => !document.getElementById("zoom-row").hidden);
    await down.page.type("#field-name", "ทดสอบ ออฟไลน์");
    const png = await down.page.evaluate(() => window.__abpTest.exportPNG().length);
    ok("backend down -> export still works", png > 10000, `${png} chars`);
    await down.page.evaluate(() => window.scrollTo(0, 0));
    await down.page.screenshot({ path: path.join(out, "phone-pass-backend-down.png") });

    // slow backend within the 20s claim window: must still receive the server seat
    mock = spawn("python3", [path.join(root, "tools/mock_backend.py"), String(API), "--pin", PIN, "--delay", "8"], { stdio: "ignore" });
    await sleep(600);
    const t0 = Date.now();
    const slow = await openPass(browser, `${base}/?test=1&${q}`);
    const sd = await slow.page.evaluate(() => window.__abpTest.draw());
    ok("slow backend within 20s gets the server seat", sd.mode === "backend" && SEAT_RE.test(sd.seat), `${Date.now() - t0} ms · ${sd.seat}`);

    // first attempt shorter than the server delay: do not invent a lookalike ticket;
    // with clientId, a retry (or a later open) must recover the seat the server already wrote
    mock.kill("SIGKILL");
    await sleep(300);
    mock = spawn("python3", [path.join(root, "tools/mock_backend.py"), String(API), "--pin", PIN, "--delay", "6"], { stdio: "ignore" });
    await sleep(600);
    const timed = await openPass(browser, `${base}/?test=1&${q}&claimTimeout=2500`);
    const recovered = await timed.page.evaluate(() => ({ draw: window.__abpTest.draw(), seat: window.__abpTest.displayValues().seat }));
    const dumpLate = await (await fetch(`http://127.0.0.1:${API}/__dump`)).json();
    const serverSeats = dumpLate.seats.map((r) => r.seat);
    ok("timeout retry / clientId recovers the written seat, no lookalike", recovered.draw.mode === "backend" && serverSeats.includes(recovered.seat) && serverSeats.length === 1, `${recovered.seat} vs server ${serverSeats.join(",")}`);

    // no backend configured -> no request at all
    const none = await openPass(browser, `${base}/?test=1&backend=off`);
    ok("no BACKEND_URL -> local mode, no status line", (await none.page.evaluate(() => window.__abpTest.draw().mode)) === "local" && await none.page.$eval("#draw-status", (e) => e.hidden));
  } finally {
    await browser.close();
    site.kill();
    mock.kill();
  }
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
}

main().catch((e) => { console.error(e); process.exit(1); });
