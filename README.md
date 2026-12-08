# Retail POS

**Simple Offline POS for Small Businesses** — a Windows desktop point-of-sale for kiryana stores, dhabas, biryani and burger points, fast food, cafés, bakeries and small restaurants in Pakistan.
It runs **100% offline** on the shop's computer. A separate **Super Admin web panel** (Firebase) is used by the vendor to manage clients and generate license keys.

```
Retail-pos/                  ← POS software (Windows, offline). Run npm commands here.
├── electron/                main process: database, services, printing, license
├── src/                     React UI
├── shared/  assets/  build/  scripts/  tests/
├── package.json
├── superadmin/              ← Super Admin web panel (Firebase). Its own npm commands.
└── docs/                    setup guides
```


## What's new in v1.10.23

- **Window now always opens full-screen-size:** the window's minimum size is limited to the real usable screen area, and the maximize is repeated once the window is shown. (A 1366×768 laptop at 125–150 % Windows scaling has less room than the old fixed 1100×680 minimum, so Windows refused to maximize.) If it is ever small, double-click the title bar or press **Win + ↑**.

## What's new in v1.10.22

- **Logo size, bigger or smaller:** Receipt tab — *Logo size (% width)* now has quick **Small / Medium / Large / Full** buttons next to the number; Tokens tab — new **Token logo size** slider (10–100 %) when *Show logo* is on.

## What's new in v1.10.21

- **Security hardening:** the USB printer name that is passed to PowerShell now keeps only plain letters, digits and `. _ - ( )`; developer tools (Ctrl+Shift+F12) work only in development builds; Super Admin panel dependencies updated (react-router, websocket-driver, re2js).

## What's new in v1.10.20

- **Left and right gap, separately or equal** (Settings → Printers → Thermal → Advanced): *Left gap (mm)* and *Right gap (mm)* move the print away from either edge in 0.5 mm steps; tick **Equal on both sides** (or press *Make equal*) to use one value for both. 0 = as v1.8.1. Use *Margin test* to check.
- **Manual cut position** (replaces the old "compatibility cut"): when a printer pushes too much blank paper out below the print, tick it and set **Feed before cut (mm)** — lower it until the cut sits just below the last line (too low cuts the text). The measured job adds only your bottom margin (about 3 mm) below the text and about 2 mm above it; any larger blank is the printer's own head-to-cutter distance.

## What's new in v1.10.19

- **More receipt fonts and a Text weight option** (Settings → Receipt): Arial, Tahoma, Verdana, Segoe UI, Calibri, Trebuchet, Consolas, Courier New, Condensed, Serif; and *Text weight* Normal / Darker / Bold / Extra bold for clearer thermal print. For the sharpest result also set Settings → Printers → *Print quality* to High.

## What's new in v1.10.18

- **Two separate modules:** **Tokens** (sidebar) is now only the token ledger for token items (roti, naan… chosen items / categories): tokens issued, quantity per item, duplicate prints. **KOT** (new sidebar item) is the kitchen board that used to be called Tokens — orders as *Preparing → Ready → Collected*, with kitchen-ticket reprint. Settings tab renamed *Tokens & KOT*.

## What's new in v1.10.17

- **No hidden extra paper:** the bottom margin you set is now really kept, and *Extra feed* defaults to **0** (the old default 3 mm is reset once; a value you chose yourself stays). Blank paper below the text = your bottom margin + Extra feed, nothing else. (The blank paper before the first line of the *next* slip is the printer's own head-to-cutter gap — it exists on every cutter printer and cannot be removed by software.)
- **Same start on every printer:** before each print the printer is told *left margin 0* and *print width = the picture* (ESC/POS `GS L` / `GS W`), so a printer with an offset left over from its own settings starts at the true left edge. Switch off under Advanced if a printer ever misbehaves.

## What's new in v1.10.16

- **Compact mode is a little tighter** (about 30 % less paper on every design, text still clear). The default print layout stays the v1.8.1 one (full printable width, equal side margins, original quality).
- **Printer fitting is now under "Advanced"** (Settings → Printers → Thermal): Side balance, Print area, Print width and Fit to printer are tucked away — the default already suits standard printers; open it only if a particular printer cuts the edges.

## What's new in v1.10.15

- **Token ledger** (Tokens → *Ledger*): every token printed for a token item (roti, naan… — chosen items or whole categories) is recorded with its **token number, quantity, amount and how many times it was printed**. The page shows tokens issued, total quantity, quantity per item and **duplicate prints** (a reprint is marked *DUPLICATE* on the slip and in red in the ledger).
- **Print Token on the POS:** with *Settings → Tokens → Token items → When a token item is tapped = Add to cart* (default), token items go into the cart like any item and a **Print Token** button appears above Pay. It prints the token for the token items and records it; pressing it again for the same quantities asks before printing a DUPLICATE; adding more quantity prints a token for the extra only. *Instant sale* keeps the old quantity-pad flow (also recorded in the ledger).
- **KOT vs token:** the kitchen slip says *KITCHEN ORDER* (KOT) and is separate from tokens (Auto KOT / manual KOT as in v1.10.14).

## What's new in v1.10.14

- **Back to the proven v1.8.1 print layout** (the one that printed well on every printer): full printable width (72 mm on 80 mm paper, 48 mm on 58 mm), 1× rendering, equal left/right margins, and the original *Compact* mode. Saved layouts from v1.10.x (Print area, Print width, Side balance, Fit to printer, High quality) are reset once to this default; the options are still there if a particular printer needs them.
- **Auto KOT** (Settings → Tokens): switch on and every new order (dine-in, takeaway, delivery) prints its kitchen ticket as soon as it is created. A running order that is only edited is not re-sent, and paying it does not print a second KOT.
- **Manual KOT**: with Auto KOT off, *Hold / Running* has a **KOT** button at the top — it lists every running / held order and prints its kitchen ticket (one, or *Print all*).

## What's new in v1.10.13

- **Fit to printer** (Settings → Printers → Thermal): *1. Print ruler* prints a numbered ruler (one box per 4 mm) across the full width. Enter the first number you can read fully at the **left** edge and the last at the **right** edge, press *Apply*, *Save*. DT Retail POS then centres the receipt inside what *your* printer really shows, so left and right margins are equal on any printer (Bixolon, Xprinter, Rongta, Epson, 58 mm minis…). *Reset* returns to automatic.
- **Print area now always works** (Standard / Narrow / Full), also when a fixed *Print width (dots)* is chosen — previously a fixed width ignored it.
- **Compact mode** now saves about **30 %** paper (was 36–48 %), keeping text more readable.

## What's new in v1.10.12

- **Standard print area** (Settings → Printers → Thermal → *Print area*): out of the box the receipt is now laid out **2 mm narrower on each side** (68 mm on 80 mm paper, 44 mm on 58 mm paper) and centred, so printers that clip the last dots at the edge no longer cut the right side. *Narrow* = 4 mm each side, *Full* = edge to edge (old behaviour). An explicit *Print width (dots)* still overrides it exactly. Side balance works as before.

## What's new in v1.10.11

- **Margins are back to the proven behaviour** (equal left / right margin, *Side balance*, *Print width*). The separate left / right margins and *Align margins* from v1.10.9–v1.10.10 are removed — they did not fix the right edge being cut off on a real printer.
- **Compact mode** keeps the improvement: on every design it saves **33–48 %** of the receipt length (smaller type, tight spacing, small logo). The *Compact* design is unchanged.
- If the **right side of the bill is cut off** on a printer: Settings → Printers → *Print width (dots)* — try 512, then 448 / 384; then use *Side balance* (◄ ►) with the *Margin test* page to centre it.

## What's new in v1.10.8

- **Print on whatever is available:** if the chosen printer is missing, switched off or fails, the print goes to another printer Windows has — a thermal-looking one first (fast ESC/POS), otherwise the Windows default / any real printer through the normal driver (raw ESC/POS would be garbage on an office printer). Switch off in Settings → Printers ("Print on another printer if the chosen one is not available").

## What's new in v1.10.7

- **First print after start-up** (USB / driver printers): the first receipt no longer waits for Windows to list *every* installed printer (slow right after boot with many network / virtual printers). A printer chosen by name is used directly; the printer path (list, print helper, render worker) now starts as soon as the app is ready. Each raw print is logged with its timing (Settings → General → Open logs).

## What's new in v1.10.6

- **Fix: garbage text before / inside slips** ("Max NVLogo num is 4 … NVLogo PIC", seen on a real MediaLink PT-210). Fast fixed-speed sending overran the printer on dense areas (logos, pictures): lost bytes were read as printer commands. Bluetooth jobs are now paced by **what is being printed** — light text rows go quickly, dense rows wait for the print head — with a safety factor per level (Fast 0.8, **Auto 1.2**, Medium 1.6, Safe 4).

## What's new in v1.10.5

- **Faster printing:** long blank gaps in a receipt are sent as a quick paper feed instead of rows of empty data (about a third less data on typical bills), and *Auto* sending speed for Bluetooth is now the fast level (Safe / Medium stay in Settings → Printers if a printer needs it).
- **Print quality** (Settings → Printers → Thermal): *High* (default) draws the receipt at 2× resolution and averages it down for smoother, truer text; *Standard* is the old 1× mode. The head is 203 dpi, so the gain is modest — it mainly helps thin strokes and Urdu.

## What's new in v1.10.4

- **Bluetooth pairing steadier** (real MediaLink PT-210): Windows' occasional "no Bluetooth radio" answer is retried and never blocks the search; pairing tries the PINs and the printing service in **one** run (several retries) instead of restarting for each PIN.
- **Faster printing**: *Auto* now sends Bluetooth data at about 25 KB/s (was ~5 KB/s, which made the printer stop and start — "tick-tick"). New **Bluetooth / COM sending speed** list right in Settings → Printers: Auto, Safe, Medium, **Fast**.
- **Add a printer** window sits at the top and is shorter, so it fits small laptop screens.

## What's new in v1.10.3

- **Bluetooth printing made robust** (found on a real MediaLink PT-210: connected and verified, but a print job hung and every later print said *"already printing"*):
  - Bluetooth jobs are sent *slowly and steadily* by default (**Sending speed: Auto**) so small printers' buffers do not overflow.
  - A stalled job now stops by itself and says exactly where: *could not connect* / *stopped after N of M bytes* — and it is **not retried three times** any more, so the queue never stays blocked for minutes.
  - New **Text test** button (Settings → Printers and Add a printer): a few plain lines, no picture — the quickest way to see whether the printer takes data. The log (Settings → General → Open logs) records connect time, bytes sent and the stage reached.

## What's new in v1.10.2

- **Fix:** scanning a barcode (or pressing Enter on a search with one result) added open-rate, token and sized items silently at their default price — it now opens the same pad / picker as a tap.
- **Fix:** merging dine-in bills now adds up the persons for *Per head* (and the merged-away bills carry no charges).
- Token items: open-rate, weighed and sized items are excluded on the server too (same rule as the screen).
- More tests: table operations with per head, token item rules, scanner path.

## What's new in v1.10.1

- **Fix:** printing on a paired Bluetooth / COM printer failed with *"UNKNOWN"* (seen on a real MediaLink PT-210). The COM port is now opened through Windows' SerialPort, jobs on one port run one at a time (Test print and Verify no longer collide), and errors say what to do.

## What's new in v1.10.0

- **Add a printer, inside the software** (Settings → Printers → *Add a printer*): **Bluetooth** search + pairing (PIN 0000 / 1234 tried automatically) for 58 mm mini printers (MediaLink, SpeedX, Xprinter…), the **COM port** they create (prints straight to it — **no driver**), and **USB without a driver** (installs Windows' built-in generic driver). COM / Bluetooth printers appear in the receipt and kitchen printer lists. → [docs/PRINTER_SETUP.md](docs/PRINTER_SETUP.md)
- **Inventory: Retail or Restaurant** — chosen once, then **locked** (only a factory reset opens it). Restaurant: you add **raw items** (ghee, gosht, daal, chicken); menu dishes carry no stock and use the raw items through **recipe management**; every sale deducts them. Retail works as before. Inventory can still be switched on / off.
- **Delivery rider is compulsory** (optional setting) — pick from the list or **type the name by hand**.
- **Open rate ("khula sauda")**: items like daal / sabzi — tap the item and type the amount (Rs 200); the bill shows *Daal Sabzi … Rs 200*. Any bill line's rate can be edited (lowering a fixed price needs discount permission). New units: portion, bowl, roti, naan.
- **Token items** (roti / naan): choose items or whole categories and the order types (e.g. Takeaway). Tapping one asks the quantity, then prints **one priced token** — no receipt, no KOT. With tokens switched off, a **KOT** prints instead.
- **Dine-in per head + service charge**: persons × rate ("Per head"), and a manual **Service charge** in % or Rs, both set up in Settings → Sales & Tax and added by hand on the bill.
- **Help guide** (Settings → Support): searchable, **English / اردو (Nastaliq)**, with icons, "where to find it" and step-by-step topics + FAQ.
- Database migrations v6 (open rate) and v7 (per head / service charge).

## What's new in v1.9.0

- **Forgot password?** The POS is offline, so the provider resets it: Super Admin → Devices / Licenses → key button → new password. The POS applies it automatically (or via *Forgot password or PIN? → Check for new password* on the login screen). Only a PBKDF2 hash travels, the old password stops working. → [docs/SUPER_ADMIN_SETUP.md](docs/SUPER_ADMIN_SETUP.md)
- **Restaurants' sales in the Super Admin:** today's and this month's total sale per restaurant (totals only, never single orders) on the Dashboard, Licenses, Clients, Devices and the map. Updated shortly after every sale.
- **Map pins show the restaurant's logo, name and today's sales.**
- **Re-deploy the Firestore rules** after updating: `cd superadmin && npx firebase-tools deploy`.

## What's new in v1.8.0

- **Menu variants** (Small / Medium / Large with their own prices, chosen on tap), **recipe management** (ingredient stock is deducted, cost comes from the recipe) and **weighed items** (kg) with a right-side number pad — by weight or by amount.
- **POS categories:** one line with a **“⋯ +n”** button that lists every category that does not fit (no more sideways scrolling), or switch to a **vertical category list on the left** (button next to *Open Item* or *Settings → General*).
- **Backup as Excel or JSON:** *Settings → Backup & Restore → Export / import all data* writes every table (menu with pictures, sales, customers, users, settings) to a `.xlsx` (one sheet per table) or `.json` file and imports it back (replaces all data after a safety backup; nothing changes if the file is bad).
- **Device location fix:** heartbeat falls back on older server rules, sends the location as soon as it is known, shows *why* exact location is missing and has a **Send my location now** button (*Settings → License*). Deploy the rules again: `cd superadmin && npx firebase-tools deploy`.

## What's new in v1.1.0

- **Printing rebuilt** — direct *Thermal (ESC/POS)* printing: **no blank paper at the top**, exact length, precise cut and near-instant start. The Windows-driver method stays available. → [docs/PRINTER_SETUP.md](docs/PRINTER_SETUP.md)
- **11 receipt designs** (added Boxed Grid, Bold Restaurant, Tax Invoice + QR, Luxury, Ticket), **5 token designs**, **kitchen slips (KOT)**, optional **QR code**, **amount in words**.
- **80 mm / 58 mm reports** — every report prints compactly on thermal paper or saves as **PNG**; new **Day Summary (Z Report)**.
- **Hold / Running** module in the sidebar (hold, running dine-in tables, retrieve, KOT, print bill, cancel).
- **7 themes** — *Royal Purple* (Digital Target, default), *Crimson Red & White*, *Black & Gold*, Emerald, Sunset, Ocean, Night — plus a promo **banner**, **splash screen**, animated login, floor-plan **tables**, animated order-success screen.
- **Device licensing** — one license = N computers; register once, then it is saved; **block / suspend / remove devices live** from the Super Admin panel; server-enforced limit. → [docs/LICENSING.md](docs/LICENSING.md)
- **Super Admin panel redesign** — dashboard with charts, Devices page, device limit per license.
- **Developed by Digital Target** branding and version number everywhere (login, sidebar, splash, About, receipts, reports).

## Quick commands (Windows CMD)

**POS software** (in the main folder):
```cmd
cd C:\Retail-pos
npm install
npm run build
npm run dist
```
→ Installer: `release\RetailPOS-Setup-1.0.0.exe`

**Super Admin panel**:
```cmd
cd C:\Retail-pos\superadmin
npm install
npm run build
npx firebase-tools login
npx firebase-tools deploy
```
→ Panel: https://retail-pos-db7c6.web.app

---

## 1. Features

### POS desktop app (offline)
| Module | What it does |
|---|---|
| **Login** | Quick 4-digit PIN tiles or username/password. Every sale records the cashier, date and time. |
| **Dashboard** | Today's sales, orders, profit (when cost prices exist), cash / card / bank, credit due, dine-in / takeaway / delivery split, pending orders, tables occupied, low stock, recent transactions, top items, 7-day and hourly charts. |
| **POS / New Sale** | Category tabs, product cards with images, search and barcode scanning (USB scanners work as keyboards), a cart with qty stepper, item discount and notes, bill discount (Rs. or %), open (custom) items, tax, delivery charges, round-off, hold/resume orders, fast payment (Cash / Card / Bank / Other, quick cash buttons, change / due), credit sales, and auto print. |
| **Sale types** | **Dine-In** (table, running bill, print bill, settle), **Takeaway** (optional customer, token), **Delivery** (name, mobile, address, delivery charges). |
| **Tables** | Available / Occupied / Reserved board. Click a free table to start an order, or an occupied table to open its bill. Add, rename or delete tables, or add many at once. |
| **Orders** | Search by order #, customer, mobile, token or table, and filter by date, status, type or payment. Order details, reprint, token print or generate, receive due payment, cancel (pending), refund (completed; stock is returned), open in POS. |
| **Tokens** | Automatic numbers (001, 002, …) with daily reset or continuous numbering. Combined, per-item or no token. Kitchen board: Preparing → Ready → Collected. 58/80 mm token print. |
| **Products** | Name (Urdu supported), SKU, barcode, category, sale / cost price, per-unit discount, unit, opening stock, low stock alert, image (auto-resized), active / inactive. |
| **Categories** | Colour, icon, sort order, show/hide on POS. |
| **Customers** | Name, mobile, address, notes, purchase history, total spent, outstanding due. Created automatically from delivery and credit sales. |
| **Inventory** (optional) | On/off switch. Stock in (with weighted average cost), stock out, count adjustment, full history, stock value, low / out of stock. Sales reduce stock; refunds return it. |
| **Reports** | Sales (daily / weekly / monthly / custom), Orders, Dine-In, Takeaway, Delivery, Product Sales, Category Sales, Payments, Credit / Due, Discounts, Profit, Cashier, Inventory, Stock Movements. Print, **PDF**, **CSV**, **Excel (.xlsx)**. |
| **Users** | Admin, Manager, Cashier, Kitchen and Delivery roles with per-user permission checkboxes. Cashiers cannot open Settings, Users or Reports unless granted. |
| **Receipt printing** | 6 real templates (Classic, Modern, Minimal, Restaurant, Retail Invoice, Compact), 58 mm and 80 mm, logo (size and alignment), margins, fonts, footer, show/hide fields, compact mode, copies, live preview identical to the print, test print, and embedded Urdu font. |
| **Printers** | Any Windows printer (USB, Bluetooth, network) for receipts and a separate token/kitchen printer. Direct thermal ESC/POS printing (no blank paper, exact cut) or Windows driver mode; silent printing; clear error when printing fails. |
| **Backup & Restore** | Backup now, backup to USB / folder, automatic daily backup (keeps the last N), restore with a safety copy, last-backup indicator. **Export / import all data as Excel (.xlsx) or JSON** (every table incl. pictures and sales). |
| **Data safety** | SQLite WAL + `synchronous=FULL`, every sale in one transaction, integrity check at start-up, crash handlers, friendly error messages (technical details only in logs). |
| **Bulk menu & deals** | Import the whole menu from Excel/CSV (template included, categories created automatically), attach pictures in bulk by file name (`Zinger Burger.jpg` → Zinger Burger), and create deals/combos whose component stock is deducted automatically. |
| **License** | A license key is required from the first launch (no trial by default). The public key is downloaded automatically from your Super Admin, nothing to paste. The computer registers once (online) and is remembered; the Super Admin can block / suspend / remove devices live and set the device limit. Renewals and revocations are picked up automatically when online. |

### Super Admin panel (web, Firebase)
- Sign-in with email/password or Google. Head admin: **digitaltarget.digital@gmail.com** (verified email required).
- Clients: business, owner, phone/WhatsApp, email, city, address, type, notes, status.
- License generation: plan (Trial / Monthly / Quarterly / Half-yearly / Yearly / Lifetime / Custom), expiry, max users, **max devices**, online device registration or Computer-ID lock, price, paid, notes, **WhatsApp-ready message**.
- **Devices**: live list of every registered computer (online dot, last seen, Windows/POS version) with Block / Unblock / Suspend / Activate / Remove.
- Renew / extend, transfer to a new PC, suspend, revoke, reactivate, delete.
- Dashboard: clients, active / expiring / expired / revoked licenses, revenue (month and all-time), unpaid.
- Extra admins (managed by the head admin), and an activity log of every change.
- Signing-key management with a public key for the POS, a private-key backup/import, and a self-test.
- Firestore security rules included (tested with the Firebase emulator).

---

## 2. Default login (POS)

| Username | Password | PIN |
|---|---|---|
| `admin` | `admin123` | `1234` |

A red banner reminds the admin to change the default password (**Users → Edit**).
**Settings → General → Load demo data** adds a sample restaurant (Burgers, Biryani, BBQ, Karahi, Fast Food and Drinks, with 20 products including an Urdu name), 8 tables, 3 customers and a cashier (`cashier` / `cashier123`, PIN `1111`).

---

## 3. Running and building the POS (desktop)

Requirements: **Node.js 22+** (Windows 10/11 for building the installer).

```bash
npm install
npm run dev          # development: Vite + Electron with hot reload
npm test             # 31 service tests (sales, tables, tokens, inventory, reports, backup/restore, permissions, templates…)
npm start            # build the UI and run the production app
```

### Windows installer
```bash
npm run dist         # → release/RetailPOS-Setup-1.0.0.exe   (NSIS installer)
npm run dist:portable  # → release/RetailPOS-Portable-1.0.0.exe (no install needed)
```
- Build on Windows, **or** use GitHub → Actions → **Build Windows installer** → *Run workflow* (or push a tag like `v1.0.0`) and download the `RetailPOS-Windows` artifact.
- The app has **no native modules** (it uses the SQLite built into Electron/Node, `node:sqlite`), so builds are simple and reliable.
- The installer lets the user choose the install folder, creates desktop and Start-menu shortcuts, and **keeps business data on uninstall**.

Data location on the shop PC: `%APPDATA%\Retail POS\` (`data\retailpos.db`, `backups\`, `logs\`, `license.json`).

> **Before giving the installer to customers:** open the Super Admin panel once as the head admin (it publishes the public key) and deploy the latest `firestore.rules`. Installed builds then download the key on their first launch and ask for a license. See [docs/LICENSING.md](docs/LICENSING.md).

---

## 4. Super Admin panel

Full step-by-step guide: **[docs/SUPER_ADMIN_SETUP.md](docs/SUPER_ADMIN_SETUP.md)**. In short:

```bash
cd superadmin
npm install
npm run dev                      # http://localhost:5174
npm test                         # license signing ⇄ POS verification tests
npx firebase-tools login
npx firebase-tools deploy        # deploys hosting + Firestore rules to retail-pos-db7c6
```
Then in Firebase Console: enable **Authentication → Email/Password and Google**, create the user **digitaltarget.digital@gmail.com**, sign in, verify the email, and go to **Settings → Create signing key**.

---

## 5. Licensing flow

1. The customer installs DT Retail POS. On the first launch (internet once) it sets up licensing and asks for a license key.
2. In the Super Admin panel: **Clients → add client → Generate license** (online device registration, max devices 1), **Copy WhatsApp message** and send it.
3. The customer pastes the key in Retail POS → **Activate** (internet needed **once**). The computer is registered and remembered — it never asks again and works fully **offline**.
4. You control the device live from **Devices** (block / suspend / remove) and the limit per license. Renewals and revocations reach the POS automatically whenever it is online.

Details and security notes: [docs/LICENSING.md](docs/LICENSING.md).

---

## 6. Keyboard shortcuts (POS)

| Key | Action | Key | Action |
|---|---|---|---|
| **F2** | Search / scan barcode | **F8** | Hold / save order |
| **F3** | New order | **F9** / Ctrl+Enter | Payment |
| **F4** | Customer | **F10** | Save & print bill (dine-in) |
| **F6** | Bill discount | **Enter** (payment) | Complete sale |
| **F7** | Held orders | **Del / + / − / ↑ ↓** | Remove / change qty / select cart item |

Barcode scanners: scan into the search box and the product is added on **Enter** (matches barcode or SKU).

---

## 7. Architecture

```
Retail-pos/
├── electron/                 Main process (Node) — all business logic, no UI
│   ├── main.js               window, single-instance lock, image protocol, background jobs
│   ├── preload.js            exposes one safe `pos.invoke(method, args)` bridge
│   ├── ipc/router.js         route table: method → service, permission & license checks, friendly errors
│   ├── db/                   database.js (WAL, transactions, migrations), schema.js, seed.js
│   ├── services/             auth, users, settings, categories, products, customers, tables,
│   │                         orders, tokens, counters, inventory, reports, dashboard, backup
│   ├── printing/             receipt data + 6 templates, token, reports (HTML/PDF/CSV/XLSX), printer
│   ├── license/              offline license verification, machine id, config (public key)
│   └── core/                 context, errors, permissions, logger, utils
├── shared/                   calc.mjs (order totals) + format.mjs — used by UI *and* main process
├── src/                      React UI (pages, components, contexts, design system CSS)
└── tests/                    node:test service tests
```
The UI never touches the database. It calls named methods, and the main process validates the session, permissions and license on every call. This keeps a later move to a web/cloud version (a REST API over the same services, cloud sync or multi-branch) straightforward, without rebuilding the app.

---

## 8. Documentation
- [docs/DT_RETAIL_POS_USER_GUIDE.md](docs/DT_RETAIL_POS_USER_GUIDE.md): **User Guide** (Roman Urdu) — install, activation, setup, billing, tables, inventory, reports, backup, troubleshooting, Super Admin appendix
- [docs/DT_RETAIL_POS_SYSTEM_DETAILS.md](docs/DT_RETAIL_POS_SYSTEM_DETAILS.md): **System Details** (Roman Urdu) — modules, billing formula, printing, licensing, security, architecture, testing, version history
- [docs/SUPER_ADMIN_SETUP.md](docs/SUPER_ADMIN_SETUP.md): Firebase setup, deployment and admin accounts
- [docs/LICENSING.md](docs/LICENSING.md): key format, signing key, renewals, security
- [docs/PRINTER_SETUP.md](docs/PRINTER_SETUP.md): USB and Bluetooth thermal printers, 58/80 mm, auto-cut, Urdu
- [docs/DATABASE.md](docs/DATABASE.md): tables, columns, backup format

## 9. Known limitations
- **Live control needs internet.** Block / suspend / revoke reach a POS only when it goes online (it checks every 5 minutes). A permanently offline POS keeps working until the license expires.
- **Revocation needs internet.** A revoked or suspended license stops a POS only after that POS connects once. A permanently offline POS keeps working until its license expiry date. Keep plans time-limited (e.g. yearly) for this reason.
- **Real-printer testing:** thermal printing was verified up to the ESC/POS bytes (decoded back to images in tests) but could not be run on a physical printer in the build environment — please run **Settings → Printers → Test receipt** once on the shop's printer and adjust *Extra feed* / *Cut* if needed.
- **Bluetooth printers** must be paired and installed as a Windows printer. The app does not include its own Bluetooth stack.
- The NSIS **installer must be built on Windows** (or with the included GitHub Actions workflow). On Linux/macOS you can build the portable EXE and ZIP.
- Cloud sync, multi-branch, web ordering and a mobile app are **not** included. The architecture is ready for them.

---

### Urdu quick guide (Roman Urdu)
1. Install karein → **admin / admin123** (PIN 1234) se login karein → Users mein password change karein.
2. **Settings → Business**: dukaan ka naam (Urdu bhi chalega), address, phone, logo upload karein.
3. **Settings → Receipt**: 58mm ya 80mm, design (6 templates) select karein → *Save & test print*.
4. **Settings → Printers**: receipt printer aur token printer select karein.
5. **Categories** aur **Products** banayein (ya *Settings → General → Load demo data*).
6. **POS** par product click karein → **F9** → amount likhein → **Enter** → receipt/token print.
7. Rozana **Backup** USB par zaroor rakhein (*Settings → Backup & Restore*).
