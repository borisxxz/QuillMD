# QuillMD

**English** · [简体中文](./README.md)

A calm, modern **Markdown editor** — a Typora alternative built around the one
thing Typora gets wrong: **every file opens as a tab in the same window**, not a
new app instance. Browse a whole folder in the sidebar, flip between files in
tabs, and write in a clean WYSIWYG editor.

![QuillMD — folder workspace, tabs, and live WYSIWYG rendering](./docs/screenshots/hero_light.png)

## Why QuillMD

Most Markdown editors make you choose between a beautiful WYSIWYG canvas and a
real multi-file workflow. QuillMD gives you both: a **single window** that holds
your whole folder in a file tree, every open document in a **tab**, and an
in-place live-preview editor powered by Milkdown (ProseMirror). It runs on **Windows, macOS, and Linux**, with a shared mobile
renderer for iOS and Android, and the whole interface speaks both **English and 中文**.

## Features

> This branch targets **v0.0.6**. See the [CHANGELOG](./CHANGELOG.md).
> Pandoc 2.14 or later exports native Word table merges. Each merged cell includes the original cell contents in row order, including text hidden in the editor.
> Version 0.0.6 saves caption edits without requiring a resize. Word exports retain loaded local images, captions, line breaks in table cells and manual page breaks. A warning flags formatted images that could not be embedded.

**Editing — everything Typora has**

- Seamless **WYSIWYG live preview** — type Markdown, see it render in place
- Slash menu (`/`) for inserting blocks; smart lists, selection toolbar, link tooltips
- Tables (**with in-cell line breaks**, content-adaptive columns, on-demand horizontal scroll, and live hold-to-resize columns), fenced **code blocks with syntax highlighting**, **LaTeX math**, **Mermaid diagrams**, images, task lists, blockquotes
- **Configurable image host** — paste / drop / upload an image and it runs your upload command (Typora-style), inserting the returned URL
- **Source mode** toggle (`Ctrl/Cmd+/`) for raw Markdown — preserves the reading viewport or a visible editing caret, and can display ordinary source newlines without changing the file
- **Source-preserving rich edits** — QuillMD writes back only what you changed instead of normalizing untouched list markers, blank lines, BOM/CRLF, tables, or surrounding Markdown
- **Plain-text files (`.txt`) open in a fast plain editor** — no markdown reflow, instant on huge files
- Rich-text copy with inline styles (paste into WeChat / email / Notion keeps formatting)
- **Browser-style PDF export studio** (`Ctrl/Cmd+Shift+E`) — real paginated preview with paper, orientation, margins, body font size, scale, contents page, bookmarks, headers/footers, page numbers and ranges; math, Mermaid, tables, and images print without editor chrome
- Relative-path images resolve against the file's folder (display only — your file stays untouched)
- **Double-click an image to view it enlarged** in a lightbox (Esc / click to close)
- **Raw HTML tables** (`<table>…</table>` in the Markdown) render as real tables, like Typora — display only, the source is preserved
- **CriticMarkup review marks** — additions, deletions, substitutions, and comments remain readable in Markdown and can be accepted or rejected individually or in bulk

**Beyond Typora**

- **Tabs** — many files in one window (`Ctrl/Cmd+Tab` to cycle); a `+` in the top bar for a new doc; right-click a tab to copy its path / name, reveal it in Finder/Explorer, or close others
- **Split view** — two documents side by side, both editable (right-click a tab → "Open in Split", or the split button in the top bar; close with the ✕ on the right pane)
- **Word-grade formatting toolbar (`Aa`)** — works in both rich and source mode: format painter, underline (`<u>`, `Mod-U`), 8-color highlighter, merged single-layer `<span style>`, per-paragraph alignment / first-line indent / line height / space before & after, 8×8 table grid, page break, live `[TOC]` card, 1-click **Full width** toggle, A4/Letter/B5 Page View with inline header/footer/watermark synced to PDF export, cm/mm ruler, and footnote manager drawer
- **Image layout & 8-handle resize** — drag handles with `Shift` aspect-ratio lock, exact pixel inputs, left/center/right alignment & text wrap, border/radius/shadow, captions (`<figure>`), and 1-click reset to pure Markdown
- **Auto-fit tables & middle insert** — tables default to content auto-fit width/height; insert or delete rows/columns at any middle boundary via outer-edge hover `+` handles, floating table toolbar (`+Row↑/+Row↓/+Col←/+Col→`), or right-click submenu; drag col width / row height, cell shading, zebra striping, border presets (default / all / three-line academic / none), merge/split, `Auto-fit` reset, and full PDF/HTML export parity
- **Adjustable editor width** — wide `1280px` default (presets `860 / 1280 / 1560 / Full`, slider up to `2000px`) plus a 1-click `Full` toggle in the formatting toolbar
- **Document and code fonts** — choose separately from installed system fonts, with search and live preview
- **Composable Custom CSS** — enable, reorder, rename, and remove named CSS snippets; the expanded settings preview covers common Markdown elements, and desktop can inspect real document selectors
- **Custom themes** — drop a `.css` into the themes folder; **Typora themes work directly**; optional system appearance following lets you choose separate light and dark themes
- **Unsaved scratch tabs survive a restart** — a new, never-saved doc is still there next time you open QuillMD
- **Folder workspace** — a file tree with create / rename / duplicate / delete / reveal / export-PDF, plus **drag-and-drop to move** and expand-all / collapse-all
- **Cloud-sync folders** — explicitly connect an existing local folder to WebDAV or S3-compatible storage, with upload/download, joining, two-way sync, previews, and conflict preservation; ordinary workspaces are never uploaded automatically
- **Strict offline mode** — one switch makes the app stop all networking: updates, cloud sync, image-host uploads, remote document resources, export image fetching, and external links are disabled; local writing and offline exports keep working
- **Open in the same window** — double-clicking a file in Finder/Explorer adds a tab; "Open with QuillMD" on a folder opens it as a workspace
- **Command palette** (`Ctrl/Cmd+P`) — fuzzy-jump to any file or command
- **Find in file** (`Ctrl/Cmd+F`) — highlights matches in the document with a live count
- **Outline panel** (`Ctrl+Shift+L`) — jump, expand/collapse by level, and drag-reorder sibling sections; when the side outline is closed, a quiet floating chapter navigator is available at the right edge
- **Custom keyboard shortcuts** — record, clear, or restore application shortcuts with conflict feedback; menus and in-editor commands share the same effective configuration
- **Settings center** — Appearance now groups themes, typography, fonts, Custom CSS, tables, and source styling; Editor contains only writing behavior such as spellcheck, newline display, and the selection toolbar
- Live word / character count & reading time
- Session restore — reopens your folder and tabs
- Auto-refreshing file tree & open files — watches for external changes and clearly warns before an external save could overwrite local unsaved edits
- **Home button** in the activity bar — back to the welcome page anytime (open tabs stay loaded)
- **Loading skeleton** for large documents, so opening a big file isn't a blank pause
- Unsaved-changes warning when closing the window or quitting (not just closing a tab)
- **In-app updates** — checks for a new QuillMD release, shows the notes, and can download and install it; manual check is also available in Settings
- **Mobile read-only mode** — a top-bar lock on iOS and Android prevents accidental edits while retaining scroll, selection, copy, and links

Command palette — fuzzy-jump to any file or command:

![Command palette](./docs/screenshots/command_palette.png)

## Themes

Eight high-contrast themes (**4 light + 4 dark**) — Warm Amber, Pure Studio, Coastal Azure, Botanical Jade, Warm Espresso, Arctic Indigo, Midnight Violet, and Obsidian Emerald (with automatic migration for legacy Morandi theme IDs) —
switchable with `Ctrl+Shift+T` or the status-bar picker.

| Warm Amber | Pure Studio | Coastal Azure | Botanical Jade |
| :---: | :---: | :---: | :---: |
| ![Warm Amber](./docs/screenshots/hero_light.png) | ![Pure Studio](./docs/screenshots/theme_pure.png) | ![Coastal Azure](./docs/screenshots/theme_azure.png) | ![Botanical Jade](./docs/screenshots/theme_matcha.png) |
| **Warm Espresso** | **Arctic Indigo** | **Midnight Violet** | **Obsidian Emerald** |
| ![Warm Espresso](./docs/screenshots/theme_dark.png) | ![Arctic Indigo](./docs/screenshots/theme_nord.png) | ![Midnight Violet](./docs/screenshots/theme_violet.png) | ![Obsidian Emerald](./docs/screenshots/theme_obsidian.png) |

## Keyboard shortcuts

Most application shortcuts can be customized in **Settings → Keyboard**. Text-formatting commands such as bold, italic, and highlight remain editor-native shortcuts.

| Action             | Shortcut                      |
| ------------------ | ----------------------------- |
| New file           | `Ctrl/Cmd+N`                  |
| Open file          | `Ctrl/Cmd+O`                  |
| Open folder        | `Ctrl/Cmd+Shift+O`            |
| Save / Save As     | `Ctrl/Cmd+S` / `…+Shift+S`    |
| Export as PDF      | `Ctrl/Cmd+Shift+E`            |
| Close tab          | `Ctrl/Cmd+W`                  |
| Command palette    | `Ctrl/Cmd+P`                  |
| Find in file       | `Ctrl/Cmd+F`                  |
| Bold               | `Ctrl/Cmd+B`                  |
| Toggle sidebar     | `Ctrl/Cmd+Shift+B`            |
| Toggle outline     | `Ctrl+Shift+L`                |
| Toggle source mode | `Ctrl/Cmd+/`                  |
| Toggle theme       | `Ctrl+Shift+T`                |
| Cycle tabs         | `Ctrl+Tab` / `Ctrl+Shift+Tab` |

## Install

Grab the latest installer from [GitHub Releases](https://github.com/borisxxz/QuillMD/releases) or [CNB Releases](https://cnb.cool/boris007/QuillMD/-/releases).

> ℹ️ Builds aren't code-signed yet, so Windows / macOS will warn on first launch — it's **not malware and not actually damaged**. Follow the steps below to allow it. The source is fully open; build it yourself if you prefer.

### 🍎 macOS (step by step)

1. Check your chip: **Apple menu → "About This Mac"**:
   - **"Apple M1 / M2 / M3…"** (Apple Silicon) → download **`QuillMD-x.x.x-arm64.dmg`**.
   - **"Intel"** → download **`QuillMD-x.x.x.dmg`** (the one without the `-arm64` suffix).
2. Double-click the `.dmg` and **drag the QuillMD icon into the Applications folder**.
3. **First launch** (important): double-clicking usually shows **"damaged and can't be opened"** or **"can't verify the developer"** — that's just the missing signature. Use either:

   - **Option A (easiest, recommended)**: in Finder → **Applications**, **Control-click (or right-click) QuillMD → Open**, then click **Open** in the dialog. After this it opens normally by double-click.
   - **Option B (if A still says "damaged")**: open **Terminal** (Launchpad → Other → Terminal), paste this line and press Return:

     ```bash
     xattr -cr /Applications/QuillMD.app
     ```

     then double-click QuillMD again.

> You only need to do this **once per Mac**; updates generally won't require it again.

### 🪟 Windows

1. Download **`QuillMD-Setup-x.x.x.exe`** and run it.
2. If a blue **SmartScreen** "Windows protected your PC" prompt appears, click **More info → Run anyway**.
3. Follow the installer (you can choose the install folder), then launch from Start menu / desktop.

> **Back up personal files outside the installation folder before updating or uninstalling.** The Windows uninstallers shipped with v0.0.1 through v0.0.6 can remove text, HTML and JSON files and entire subfolders in that folder. Even if you choose a different installation folder, setup may run the previous uninstaller first. Verify your backup and move documents and attachments out of the program folder. Changes in the development version do not modify an older uninstaller already on your PC.

> Signing & notarization are planned — see the [CHANGELOG](./CHANGELOG.md).

### 🐧 Linux

1. Download **`quillmd_x.x.x_amd64.deb`** for Ubuntu/Debian-based 64-bit distributions.
2. Install it from the software center, or run:

   ```bash
   sudo dpkg -i quillmd_x.x.x_amd64.deb
   sudo apt-get install -f
   ```

3. Start QuillMD from the applications menu. The current desktop release is built and package-validated on Ubuntu.

## Feedback & Support

Please file bug reports or feature requests in [GitHub Issues](https://github.com/borisxxz/QuillMD/issues). For security vulnerabilities, report them privately via [GitHub Security Advisories](https://github.com/borisxxz/QuillMD/security/advisories/new).

## Develop

```bash
npm install        # if Electron's binary download is blocked, set a mirror first:
                   #   ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
npm run dev        # hot-reload dev mode
npm run build      # bundle main + preload + renderer into out/
npm start          # run the built app
npm run dist       # package for the host OS (Windows NSIS / macOS dmg+zip)
```

Working in this repo with an AI agent? Start from [docs/ai-handoff.md](./docs/ai-handoff.md), then read [AGENTS.md](./AGENTS.md) and [CLAUDE.md](./CLAUDE.md).

## Tech

Electron + Vite + React shell, with **Milkdown Crepe** (ProseMirror) as the
editor engine. The shell — tabs, file tree, command palette, outline, theming,
i18n — is custom. See [`docs/`](./docs/README.md) for architecture, feature
implementation, and the bugs/decisions log.

## Docs

- [ROADMAP.md](./ROADMAP.md) — shipped / near-term / longer-term (incl. Android & iOS mobile)
- [SOP.md](./SOP.md) — Windows install / update / release troubleshooting SOP
- [docs/architecture.md](./docs/architecture.md) — tech stack, process model, structure, data flow
- [docs/features.md](./docs/features.md) — how each feature works (mapped to files)
- [docs/implementation-notes.md](./docs/implementation-notes.md) — root causes of key bugs, design decisions
- [docs/development.md](./docs/development.md) — develop, build, Windows/macOS packaging, CDP e2e tests
- [docs/user-guide-feature-coverage.md](./docs/user-guide-feature-coverage.md) — user-visible features, code owners, guide pages, and release checks

## Contributing

This project is independently maintained. Configure contribution and
security contacts in your own repository before accepting reports.

## Acknowledgements

QuillMD is independently maintained and includes code from 杨庭毅's HorseMD (MIT). See [LICENSE](./LICENSE) for the preserved copyright notice.

## License

[MIT](./LICENSE) © QuillMD contributors
