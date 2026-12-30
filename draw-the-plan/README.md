# Draw The Plan

A fast, zero-build **visual whiteboard studio** built with Vanilla HTML, CSS, and ES Modules. Sketch flowcharts, diagrams, sticky notes, freehand drawings, and slide presentations directly in your browser — with local auto-save, IndexedDB image persistence, and full vector SVG / HiDPI PNG exports.

## Live Demo

> **Vercel Live Link:** `[Add your Vercel URL here](https://YOUR-VERCEL-PROJECT.vercel.app)`
>
> Replace the placeholder above once your Vercel deployment is live.

---

## Features

- **Infinite HiDPI Canvas & Adaptive Grid** — Smooth mouse/trackpad zoom & pan plus 2-finger touch pinch-zoom.
- **Persistent Drawing Tools** — Your selected tool stays active after drawing until you manually switch tools (no jumping back to pointer).
- **Magnetic Curved Arrows & Connectors** — Arrows and lines snap cleanly to shape ports, follow attached shapes when dragged, and bend smoothly via the midpoint curve handle.
- **Multi-Select & Smart Right-Click Menu** —
  - `Ctrl+Click` / `Cmd+Click` / `Shift+Click` to toggle multiple objects, `Ctrl+A` to select all, `Shift+drag` for 1:1 squares/circles/diamonds.
  - Right-click any object (or multi-selection) for **Edit Text**, **Copy**, **Paste**, **Duplicate**, **Group / Link**, **Ungroup / Unlink**, **Bring to Front**, **Send to Back**, **Bullet / Numbered Lists**, **Lock / Unlock**, **Style & Colors**, and **Delete**.
  - Right-click empty canvas for **Paste Here**, **Select All**, **Fit to Screen**, **Command Palette**, **Light / Dark Mode**, and **Toggle Minimap**.
- **6 Board Themes + Dark Mode** — Live mini-board preview cards for *Studio Default*, *Paper*, *Black Board*, *Green Board*, *Math Copy*, and *Shiny White Board*, with automatic fill-luminance text contrast.
- **13-Preset Shape Library** — Click or drag-and-drop *3D Sticky Note*, *Thought Cloud*, *Idea Bulb*, *Question Mark*, *User / Persona*, *Speech Bubble*, *Database*, *Document*, *App Window*, *Mobile Screen*, *Star*, *Process Box*, and *Decision*.
- **Double-Click / Double-Tap Inline Text Editor** — Locked accurately to shape bounds across zoom levels, synced with `visualViewport` on mobile, with auto-continuing bullet and numbered lists.
- **Live 1:1 Minimap** — Renders real shapes (not placeholder boxes) with interactive click/drag panning.
- **Presentation Mode (`Present`)** — Turn **Frame (`F`)** elements into animated slides with 360ms camera easing, strict read-only lock, resize/orientation refit, and automatic pre-presentation camera restore on Exit.
- **Command Palette (`Ctrl+K`) & Zen Mode (`Alt+Z`)** — Keyboard-navigable quick actions including Present, Fit to Screen, Exports, Theme toggles, and Shape insertion.
- **Auto-Save & IndexedDB Media** — Board state auto-saves to `localStorage`; uploaded images are stored in IndexedDB (`DrawThePlanMedia`) so large images survive reloads safely.
- **Pinch-Safe Deferred Eraser & Undo/Redo** — Drag-to-erase previews removals and commits on pointer release (canceling cleanly if a second finger touches for pinch-zoom). Theme toggles do not pollute Undo history.
- **Exports & Backups** — Export **2x HiDPI PNG**, **complete vector SVG** (all 13 presets, inline arrowheads, freehand paths, frames, images, and clipped wrapped text), and **JSON backup/import** (preserving board title, theme, and embedded images).
- **Responsive Studio UI** — Single-row airy top bar on desktop (`>= 1280px`), spacious centered 2-row dock on laptops/tablets, scrollable phone dock with chevron controls and fade edges (`< 640px`), lifted phone minimap, mobile Style bottom sheet, and viewport-clamped Theme menu down to `320px`.

---

## Project Structure

```text
draw-the-plan/
├── index.html                  # Clean semantic markup & module entry point
├── vercel.json                 # cleanUrls + MIME & security headers for Vercel
├── Start Draw The Plan.bat     # 1-click Windows local server launcher
├── .gitignore                  # Git ignore rules
├── README.md                   # Project documentation
├── css/
│   ├── base.css                # Tokens, fonts, 6 themes, Dark Mode & Zen chrome
│   ├── layout.css              # Responsive top bar, dock, minimap & bottom sheet
│   ├── components.css          # Glass panels, tool dock, swatches, cards & modals
│   └── animations.css          # Spring indicator, press physics & icon keyframes
└── js/
    ├── main.js                 # Bootstrapper & resize/orientation listeners
    ├── state.js                # Central state, element factory, history & toasts
    ├── storage.js              # localStorage auto-save & IndexedDB image store
    ├── themes.js               # 6 board themes, Dark Mode & text contrast math
    ├── geometry.js             # Bounds, Mulberry32 seed, snap ports & hit testing
    ├── renderer.js             # HiDPI canvas renderer & 13 preset shapes
    ├── minimap.js              # Real 1:1 minimap renderer & drag-to-pan
    ├── tools.js                # Pointer/touch/pinch, multi-select & deferred eraser
    ├── textEditor.js           # Inline editor, visualViewport sync & auto-lists
    ├── presentation.js         # Frame slides, camera easing & read-only lock
    ├── ui.js                   # Inspector, Library, Theme menu, Palette & Context menu
    └── export.js               # PNG, full vector SVG, JSON import/export & images
```

---

## Keyboard Shortcuts

| Action | Shortcut |
| --- | --- |
| Select / Hand (Pan) | `1` or `V` / `H` or hold `Space` |
| Rectangle / Diamond / Ellipse | `2` or `R` / `3` or `D` / `4` or `O` |
| Arrow / Line / Pencil | `5` or `A` / `6` or `L` / `7` or `P` |
| Text / Insert Image / Slide Frame | `8` or `T` / `9` or `I` / `F` |
| Eraser | `E` |
| Command Palette | `Ctrl+K` / `Cmd+K` |
| Select All | `Ctrl+A` / `Cmd+A` |
| Multi-Select Toggle | `Ctrl+Click` or `Shift+Click` |
| Constrain 1:1 Shape | Hold `Shift` while drawing |
| Copy / Paste / Duplicate | `Ctrl+C` / `Ctrl+V` / `Ctrl+D` |
| Group (Link) / Ungroup (Unlink) | `Ctrl+G` / `Ctrl+Shift+G` |
| Lock / Unlock | `Ctrl+Shift+L` |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Y` or `Ctrl+Shift+Z` |
| Toggle Minimap / Zen Mode | `M` / `Alt+Z` |
| Delete Selected | `Delete` or `Backspace` |
| Presentation Navigation | `Arrow Left` / `Arrow Right` / `Space` / `Esc` |

---

## Run Locally

> **Important:** Because this app uses native ES Modules (`<script type="module">`), open it over a local HTTP server instead of double-clicking `index.html` (`file://` URLs are blocked by browser CORS rules).

- **Windows (1-click):** Double-click `Start Draw The Plan.bat` and open `http://localhost:8080`.
- **Python:**
  ```bash
  python -m http.server 8080
  ```
- **Node.js:**
  ```bash
  npx serve . -l 8080
  ```

---

## Deploy to Vercel

1. Push the contents of this folder to a GitHub repository:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Draw The Plan"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
   git push -u origin main
   ```
2. Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
3. Keep the default **zero-build settings**:
   - **Framework Preset:** `Other`
   - **Build Command:** *(leave blank)*
   - **Output Directory:** `.` (root)
4. Click **Deploy** — Vercel reads `vercel.json` automatically.
5. Copy your generated `https://*.vercel.app` URL and paste it into the **Live Demo** section at the top of this README.

---

## Tech Stack

- **HTML5 / CSS3 / Canvas 2D API**
- **Vanilla JavaScript (ES Modules)** — zero build step, zero bundler
- **[Tailwind CSS CDN](https://tailwindcss.com/)**, **Google Fonts** (`Inter` & `Patrick Hand`), and **Tabler Icons** (`@tabler/icons-webfont@3.31.0`)
- **localStorage** & **IndexedDB** (`DrawThePlanMedia`) for client-side persistence

---

## License

MIT (or update with your preferred license).
