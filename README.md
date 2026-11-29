# กรอบรูป NOW I KNOW ABP · THAI Flight Training

Static site for the university cabin-safety class. Students open it from a QR code, drop their photo into a boarding-pass frame, and save a "NOW I KNOW ABP" picture (Able-Bodied Passenger / ผู้โดยสารอาสา). It is a class activity, not a qualification. The photo and name never leave the phone. An optional lucky draw (3 YOU ARE GOOD caps) uses the seat number on the pass as the ticket.

GitHub Pages: branch `main`, folder `/` (repository root). No build step. [`.nojekyll`](.nojekyll) is included so Pages serves the font files and the deck as-is.

Live path: `https://esk8bkk.github.io/abp-certificate/`

## Pages

| Path | What it is |
|---|---|
| `/` | Frame maker. Three frames, pan/zoom, download PNG. |
| `/deck/` | Instructor slide deck, published unchanged. |
| `/qr/abp-certificate-qr.png` | QR for the maker (error correction H). |
| `/qr/deck-qr.png` | QR for the deck. |
| `/specs.json` | Photo window and text fields, in pixels. |
| `/welcome.html` | Projector welcome screen (16:9): Welcome on board, QR to the maker, cap prize. |
| `/counter.html` | Instructor screen: live passengers-boarded count and seat map. Instructor code required. |
| `/draw.html` | Instructor screen: draws 3 winning seats, no repeats. Instructor code required. |
| `/js/config.js` | `BACKEND_URL` of the lucky-draw web app. Empty = no lucky draw, local seats only. |

## Frames

Personal portrait (1080×1350), personal story (1080×1920), and group landscape (1920×1080). Overlays in `assets/frames/` already contain the labels, logo, stamp, and decorative barcode. The page draws only the photo and the field values, in the order in `specs.json`.

Values use self-hosted [Sarabun](https://fonts.google.com/specimen/Sarabun) (weights 500–800, OFL). Drawing waits for `document.fonts.ready`.

Personal fields are name, date, organization (`หน่วยงาน`, default TFT if left blank), seat, and gate (default A1). When the lucky-draw backend is set, the seat comes from the backend: unique within the class round (row 1–60 + letter A–K, skipping I), locked in the form, and kept if the same phone reopens the page in that round. If the backend is not set or does not answer within 5 s, the page picks a local random seat as before and the pass maker works normally (that seat is not in the draw). The seat stays the same while the student edits or downloads in that session. The group frame has organization, date, and class year, and has no seat.

## Privacy

The photo and name are never uploaded. Export is a PNG built in the browser. No analytics and no cookies.

With the lucky draw on, the page sends one request to the Google Apps Script web app in `js/config.js` to get a seat, and sends the organization field if the student fills it in. The sheet stores only the round id, seat, time, and organization (optional). The phone keeps its round and seat in `localStorage` so a reload gets the same seat. With `BACKEND_URL` empty the page makes no third-party requests.

## Lucky draw

- Backend: a Google Sheet with an Apps Script web app (`doGet`/`doPost`, JSON, text/plain POST so there is no CORS preflight). The script assigns seats under `LockService`, so seats never repeat within a round. Each class is a round; **Start new round** on the counter screen resets the count.
- Instructor screens ask for an instructor code that the script checks. This is light protection to keep students off those screens, not real security.
- Local test: `python3 tools/mock_backend.py 18791 --pin 4321`, then open pages with `?backend=http://127.0.0.1:18791/exec` (only local addresses are accepted), or run `node tests/luckydraw.mjs <artifact-dir>`.

On iPhone Safari the download attribute is unreliable. The page opens the image in a save sheet and, when the browser allows it, the system share sheet (`navigator.share` with a PNG file) so the photo can be saved to Photos. Android Chrome uses the normal download.

## Instructor deck

`deck/index.html` is the instructor deck. It links to YouTube and loads Sarabun from Google Fonts; the frame page does not.
