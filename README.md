# FrameCalcPro

> **Fast, Accurate Framing Material Takeoffs & Cost Estimates**

FrameCalcPro turns a floor plan into a lumber order. Trace the walls on a plan or type them in, and it counts the studs, plates, headers, sills, blocking, sheathing and fasteners, prices them at your rates, works out which boards to buy and how to cut them, and draws the framing in 3D.

**Live:** https://ayushkumar1161.github.io/FrameCalcPro/

---

## Features

- **Plan Takeoff**: trace walls, doors and windows over your own PNG, JPG, WebP or PDF floor plan.
- **Material takeoff and cost**: every line editable, with custom lines, a waste allowance, and the assumptions behind each count listed next to it.
- **Cut List**: a shopping list, a cutting diagram per board and a cut ticket per wall.
- **3D framing**: the project's own walls, stud by stud. Select a piece to read its size and cut length.
- **Guided setup**: a five-step estimator for the first project, plus a quick calculator that needs no project.
- **Export**: PDF, CSV and print, and a JSON backup you can restore on another device.
- **Imperial or metric**, in the currency you choose.
- **Local first**: projects are saved in the browser and no account is needed. Sign-in and cloud storage through Supabase are optional, when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set (see `.env.example` and `supabase/schema.sql`).

---

## How the framing is counted

The estimate, the cut list and the 3D view share one set of rules (`src/services/openingFraming.ts`), so they cannot disagree about an opening.

- **Studs**: `ceil(length / spacing) + 1` per wall, two end studs per wall, corner studs by corner type, and two kings and two jacks per opening. Studs an opening replaces are not subtracted.
- **Cripples and sills**: counted above every header and below every window sill, where there is room for them. Several cripples are cut from one stud.
- **Headers**: two plies, each cut from a single board. The estimate picks the stock length that buys the least lumber, so a 16 ft opening is never priced from 8 ft boards.
- **Stud length**: bought by wall height. A 10 ft wall is priced with 10 ft studs, in proportion to the 8 ft price.
- **Not included**: header spacers, roof and floor framing, hold-downs, and anything structural.

---

## Landing page

The background is a live three.js scene: a procedural log cabin that builds itself as you scroll.

- A still of the first frame paints at once, and the scene fades in over it when it is ready.
- Textures, geometry and landscape are computed in a Web Worker and handed over without copying, so the page stays responsive while they are prepared.
- Frames are drawn only while something moves, and the resolution steps down if the graphics card cannot keep up.
- With reduced motion, or without WebGL, the page shows a still of the finished house.

---

## Cut List Optimizer

The takeoff reports totals ("163 studs, 420 LF of plate"). The **Cut List & Lumber Order** page turns those totals into an order a framer can act on: exactly which stock boards to buy, and how to cut each one so the least lumber is wasted.

**What it does**

- Derives every individual piece from the project (studs, kings, jacks, cripples, plates, doubled headers, sills, blocking) with its exact cut length, lumber size, role and wall. Stud count, plate footage and header footage are reconciled against the estimate and shown as a "matches estimate" indicator.
- Packs the pieces into the stock lengths your yard sells (8-16 ft, or 2.4-4.8 m for metric projects; toggle lengths and edit the price of each), allowing for saw kerf and an optional end trim per board.
- Shows a to-scale cutting diagram per board (identical layouts grouped as "x N"), a shopping list, and a cut ticket per wall. Exports to print, PDF and CSV.
- Compares the plan with what the estimate implies you would buy, and reports a lower bound so you can see how close to optimal the plan is.

**Algorithm** (`src/features/cutlist/lib/optimize.ts`, pure TypeScript, deterministic)

1. First-Fit-Decreasing and Best-Fit-Decreasing baselines, once per stock length, each followed by downsizing every board to the cheapest stock that still holds its cuts.
2. A pattern greedy: around the longest unplaced piece, a bounded subset-sum search finds the fill with the least waste (or cost) per unit bought, and the layout is reused while pieces remain.
3. For small instances (40 pieces or fewer per lumber size), a branch-and-bound over piece-to-board assignments. When it finishes inside its node budget, the plan is proven optimal for the chosen objective (least waste or lowest cost).
4. The best plan is kept, so the result is never worse than FFD. A lower bound on length and on cost is reported with every plan.

Lengths are handled as integers in 1/8128 in, a unit in which both 1/64 in and 1/320 mm are exact, so a plan can never over-fill a board through rounding.

**Assumptions and limits**

- It optimises lengths only. It does not account for lumber defects, crown, warp or grade, and it adds no waste allowance of its own: buy spare boards for culls.
- Framing assumptions follow the estimator: its stud, king, jack, cripple and sill counts, its 3 in rough-opening allowance and its doubled headers. Stud length is wall height minus 1.5 in per plate; window headers sit at the standard 83 in head height; LVL is assumed 11-7/8 in deep. The full list is on the page under "Assumptions and limits".
- Plates longer than the longest stock are split into spliceable segments of at least 4 ft; splice placement and code requirements are the framer's call.
- Large jobs are solved heuristically; "proven optimal" is only shown when it has been proven, otherwise the gap to the lower bound is shown.
- It is a purchasing and cutting aid, not a structural design.

---

## Plan Takeoff

Measure walls straight off a floor plan instead of typing every length. The page lives at `/projects/:id/plan-takeoff`.

1. **Load a plan** — drop or choose a PNG, JPG, WebP or PDF (multi-page PDFs get a page selector), or use the built-in sample plan. Files are opened in the browser and are never uploaded. PDF support (`pdfjs-dist`) is loaded on demand as a separate chunk.
2. **Set the scale** — pick the calibrate tool, click both ends of a dimension you know and type its real length (`24' 6"`, `24-6`, `24.5` feet, or metres in a metric project). For PDFs exported to scale you can pick a stated scale instead (1/8" = 1', 1/4" = 1', 1:50, 1:100). Nothing can be measured until a scale is set.
3. **Trace walls** — click corner to corner; each segment becomes a wall and shows its live length. Points snap to existing endpoints, to wall faces, and to horizontal / vertical / 45° (hold Shift to force it). Click the first corner again to close a loop; double-click or press Enter to finish a run, Esc to cancel. With the select tool, drag endpoints, rename walls, set heights, or press Delete.
4. **Place doors and windows** — click a wall to drop an opening, drag it along the wall, and set width, height and header size. Openings cannot run past the wall ends or overlap each other.
5. **Review and apply** — the side panel lists walls and openings, totals (wall length, counts, enclosed floor area) and a live material preview from the same framing calculator as the estimate. *Append* adds the traced walls to the project; *Replace* swaps out the existing walls after a confirmation that lists what is removed. Applying the same tracing again updates the walls it created rather than duplicating them.

Shortcuts: `V` select, `W` wall, `D` door, `N` window, `M` measuring tape, `C` calibrate, `Ctrl+Z` / `Ctrl+Shift+Z` undo and redo, mouse wheel or pinch to zoom, Space-drag / middle mouse / two fingers to pan.

The tracing (scale, walls, openings) is saved per project in `localStorage`, and the plan image in IndexedDB when it is under 12 MB; larger plans are remembered by name and you are asked to re-open the file after a refresh.

### Accuracy caveats

- **Every length depends on the scale calibration.** Calibrate on the longest dimension available and spot-check a few others with the measuring tape; a 1% calibration error is a 1% error on every wall.
- **The drawing must be to scale.** Sketches, "not to scale" drawings, perspective photos and plans stretched unevenly cannot be measured reliably. The stated-scale presets are only valid for PDFs exported to scale, not for scans or fit-to-page prints.
- **Scanned and photographed plans can be distorted** (skew, lens distortion, paper stretch), often differently in each direction. Check one horizontal and one vertical dimension.
- Images larger than 4096 px on the long side are downscaled before tracing, and PDFs are rasterised at up to 150 dpi within the same limit, which bounds how precisely a point can be clicked.
- Wall lengths are measured between the points you click (typically wall centrelines or faces) and rounded to the nearest 1/2 in (1 cm in metric). Wall thickness and corner overlaps are not deducted.
- Floor area is the area enclosed by closed loops of traced walls. Walls that merely cross without sharing an endpoint do not form a loop.
- Verify takeoff quantities against the construction documents before ordering.

---

## Tech Stack

- **Framework**: React 19 + TypeScript
- **Bundler**: Vite (route-level code splitting)
- **3D**: three.js
- **Styling**: Tailwind CSS 4
- **Icons**: Lucide React
- **PDF Generation**: jsPDF + jspdf-autotable
- **Testing**: Vitest

---

## Getting Started

### Prerequisites

- Node.js 22 or newer

### Installation

```bash
# Clone the repository
git clone https://github.com/AYushKUmar1161/FrameCalcPro.git
cd FrameCalcPro

# Install dependencies
npm install
```

### Development

```bash
npm run dev
```

Visit `http://localhost:5173/` (or the assigned port) in your browser.

### Run Tests

```bash
npm test
```

### Production Build

```bash
npm run build
```

The output is written to `dist/`. Pushing to `main` runs the linter and the tests, then deploys to GitHub Pages; a failing check stops the deploy.

---

## Disclaimer

**FrameCalcPro is a material estimation application.** It is not a structural engineering or building-code approval tool. Always consult local building codes, structural engineering requirements, and licensed design professionals before construction.

---

## License

Copyright (c) 2026 Ayush Kumar. All rights reserved.

The code is public for viewing only. Copying, modifying, distributing or selling it needs written permission. See [LICENSE](LICENSE).
