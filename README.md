# FrameCalcPro

> **Fast, Accurate Framing Material Takeoffs & Cost Estimates**

FrameCalcPro is a modern construction framing material takeoff and cost-estimation web application designed for builders, contractors, framers, and estimators. It enables instant calculation of studs, plates, headers, blocking, sheathing, and material costs from wall dimensions and opening schedules, wrapped in a premium **Watermelon Marigold** visual identity.

---

## ✨ Features

- **Guided 7-Step Estimator Wizard**: Seamless step-by-step workflow covering Project Info, Walls, Openings, Framing Configurations, Material Pricing, Review, and Takeoff.
- **Architectural Wall Visualizer**:
  - Live 2D framing elevation preview.
  - **Drafting Mode** & **Blueprint Mode**.
  - Vector architectural representations for doors and windows (no emojis).
  - 45° architectural slash ticks, dimension annotations, rough sill plates, and cripple stud layouts.
  - Interactive zoom and reset controls.
- **Dynamic Material Takeoff (Bill of Materials)**:
  - Base required quantities vs. order quantities with waste allowances.
  - Category filtering, live search, and column sorting.
  - Inline quantity and unit price editing with instant recalculation.
  - Subtly highlighted **Total Cost** column with tabular typography.
  - Add custom items and reset overrides anytime.
- **Comprehensive Framing Breakdown**:
  - Base studs, end studs, corner studs, king studs, jack/trimmer studs, and cripple studs.
  - Single/double top plates, treated sole plates, and board count conversions.
  - Header sizing (2×4, 2×6, 2×8, 2×10, 2×12, LVL).
  - Wall sheathing net area calculation (subtracting openings) with 4×8 sheet quantities.
  - Mid-span / fire blocking estimation.
- **Multi-Format Export & Sharing**:
  - Branded PDF estimate export with calculation assumptions and legal disclaimer.
  - Machine-readable CSV spreadsheet export.
  - Dedicated browser print layout.
  - JSON project backup & restore and encoded URL share links.
- **Local-First, Optional Cloud Sync**:
  - Works with no account: project data persists locally in `localStorage`.
  - Optional Supabase sign-in and cloud storage when `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are set (see `.env.example` and `supabase/schema.sql`).

---

## Cut List Optimizer

The takeoff reports totals ("150 studs, 420 LF of plate"). The **Cut List & Lumber Order** page turns those totals into an order a framer can act on: exactly which stock boards to buy, and how to cut each one so the least lumber is wasted.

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
- Framing assumptions follow the estimator: its stud, king, jack and cripple counts, its 3 in rough-opening allowance and its doubled headers. Stud length is wall height minus 1.5 in per plate; window headers sit at the standard 83 in head height; LVL is assumed 11-7/8 in deep. The full list is on the page under "Assumptions and limits".
- The estimator counts one row of cripples per window and no sills. Window sills, cripples under sills and cripples over door headers are added as clearly marked extra pieces and can be switched off.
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

## 🎨 Design Identity — Watermelon Marigold

The application is styled with a balanced, modern construction SaaS aesthetic:
- **70–80% Neutral Base**: Clean off-whites (`#FAF9F6`), crisp white cards, slate borders, dark graphite typography.
- **15–20% Brand Accents**: Navigation active borders, interactive category filter pills, metric highlights, primary button gradients.
- **5–10% High-Impact Surfaces**: Hero section, Estimated Material Cost summary cards, and call-to-action banners.

---

## 🛠 Tech Stack

- **Framework**: React 19 + TypeScript
- **Bundler**: Vite (route-level code splitting)
- **3D**: three.js
- **Styling**: Vanilla CSS + Tailwind CSS utilities
- **Components**: shadcn/ui compatible primitives in `/components/ui`
- **Icons**: Lucide React
- **PDF Generation**: jsPDF + jspdf-autotable
- **Testing**: Vitest

---

## 🚀 Getting Started

### Prerequisites

- Node.js (v18 or higher recommended)
- npm or pnpm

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

The optimized output will be built in the `dist/` directory, ready for deployment on Vercel, Netlify, or Cloudflare Pages.

---

## ⚠️ Disclaimer

**FrameCalcPro is a material estimation application.** It is not a structural engineering or building-code approval tool. Always consult local building codes, structural engineering requirements, and licensed design professionals before construction.

---

## 📄 License

MIT License.
