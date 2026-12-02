// Prize modes for the start-of-class lucky draw.
// Default: 5 exclusive pens, then 1 YOU ARE GOOD cap.
// Legacy cap-only modes stay available via ⚙ and ?mode= / ?hats=.
export const MODE_KEY = "abp-ld-mode";
export const HATS_KEY = "abp-ld-hats";
export const VIEW_KEY = "abp-ld-view-round";
export const ASSIGN_KEY = "abp-ld-prize-assign";
export const DEFAULT_MODE = "pens";

export function parseMode(value) {
  if (value == null || value === "") return null;
  const v = String(value).trim().toLowerCase();
  if (["pens", "pen", "default", "pens-cap", "penscap"].includes(v)) return "pens";
  if (["caps3", "caps", "hats3", "hat3", "3caps"].includes(v)) return "caps3";
  if (["caps1", "hats1", "hat1", "cap1"].includes(v)) return "caps1";
  return null;
}

export function modeFromUrl(search = location.search) {
  const q = new URLSearchParams(search);
  const fromMode = parseMode(q.get("mode"));
  if (fromMode) return fromMode;
  const hats = q.get("hats");
  if (hats === "1") return "caps1";
  if (hats === "3") return "caps3";
  return null;
}

export function modeFromStore() {
  try {
    const stored = parseMode(localStorage.getItem(MODE_KEY));
    if (stored) return stored;
    const hats = localStorage.getItem(HATS_KEY);
    if (hats === "1") return "caps1";
    if (hats === "3") return "caps3";
  } catch {
    /* ignore */
  }
  return null;
}

export function resolveMode() {
  return modeFromUrl() ?? modeFromStore() ?? DEFAULT_MODE;
}

export function saveMode(mode) {
  const m = parseMode(mode);
  if (!m) return;
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    /* ignore quota / private mode */
  }
}

export function modeMeta(mode) {
  if (mode === "caps1") {
    return {
      id: "caps1",
      kind: "caps",
      prizes: 1,
      badge: "โหมด หมวก 1 ใบ",
      title: "ผู้โชคดี 1 ท่าน · 1 winner",
      subtitle: "จับรางวัลหมวก YOU ARE GOOD",
    };
  }
  if (mode === "caps3") {
    return {
      id: "caps3",
      kind: "caps",
      prizes: 3,
      badge: "โหมด หมวก 3 ใบ",
      title: "ผู้โชคดี 3 ท่าน · 3 winners",
      subtitle: "จับรางวัลหมวก YOU ARE GOOD",
    };
  }
  return {
    id: "pens",
    kind: "pens",
    prizes: 6,
    penCount: 5,
    capCount: 1,
    badge: "โหมด ปากกา 5 + หมวก 1",
    title: "ปากกา exclusive และหมวก YOU ARE GOOD",
    subtitle: "จับรางวัลปากกา exclusive และหมวก YOU ARE GOOD",
  };
}

export function readViewRound() {
  try {
    const v = sessionStorage.getItem(VIEW_KEY);
    return v === "cap" ? "cap" : "pen";
  } catch {
    return "pen";
  }
}

export function saveViewRound(round) {
  try {
    sessionStorage.setItem(VIEW_KEY, round === "cap" ? "cap" : "pen");
  } catch {
    /* ignore */
  }
}

export const PEN_ART = {
  webp: "assets/luckydraw/pens.webp",
  png: "assets/luckydraw/pens.png",
  alt: "ปากกา exclusive THAI FLIGHT TRAINING",
};
export const CAP_ART = {
  webp: "assets/luckydraw/cap.webp",
  png: "assets/luckydraw/cap.png",
  alt: "หมวก YOU ARE GOOD",
};
