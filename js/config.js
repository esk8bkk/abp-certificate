// Lucky-draw backend (Google Apps Script web app).
// Paste the Web app URL that ends in /exec between the quotes.
// Leave it empty and the boarding pass still works, with a local random seat
// and no lucky draw entry.
export const BACKEND_URL = "https://script.google.com/macros/s/AKfycbyooTPlLrlGb5sW-xaZLym4DyuufjItrk_ZiaJBnmIuXgf6UHNyJVL5TpZ-IyJCPBAA/exec";

// How long the pass page waits for a seat before using a local seat (ms).
export const CLAIM_TIMEOUT_MS = 5000;

// How often the instructor screens refresh (ms).
export const POLL_MS = 3000;
