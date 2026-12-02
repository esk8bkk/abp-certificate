// Prize-hat count for the start-of-class YOU ARE GOOD draw.
// Default is 3. ?hats=1 or ?hats=3 overrides the value stored on this machine.
export const HATS_KEY = "abp-ld-hats";
export const DEFAULT_HATS = 3;

export function parseHats(value) {
  const n = Number(value);
  return n === 1 || n === 3 ? n : null;
}

export function hatsFromUrl(search = location.search) {
  return parseHats(new URLSearchParams(search).get("hats"));
}

export function hatsFromStore() {
  try {
    return parseHats(localStorage.getItem(HATS_KEY));
  } catch {
    return null;
  }
}

export function resolveHats() {
  return hatsFromUrl() ?? hatsFromStore() ?? DEFAULT_HATS;
}

export function saveHats(n) {
  if (parseHats(n) == null) return;
  try {
    localStorage.setItem(HATS_KEY, String(n));
  } catch {
    /* ignore quota / private mode */
  }
}

export function prizeCopy(n) {
  return n === 1
    ? "ลุ้นรับหมวก YOU ARE GOOD 1 ใบ"
    : "ลุ้นรับหมวก YOU ARE GOOD 3 ใบ";
}
