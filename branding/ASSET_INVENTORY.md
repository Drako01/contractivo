# Asset inventory & provenance

All files in assets/ are original programmatically constructed vector or raster designs for Contractivo, based on the bracket/check concept. They contain no third-party photos, icon packs, external scripts or bundled fonts. Repository MIT license applies; no assertion of trademark registration or clearance. Design approval is pending.

| Asset | Format / dimensions | Intended use |
| --- | --- | --- |
| contractivo-icon.svg | SVG 100×100 | Canonical tile |
| contractivo-icon-128.png | PNG 128×128 | Extension packaging candidate |
| contractivo-icon-256.png | PNG 256×256 | README and distribution candidate |
| contractivo-icon-512.png | PNG 512×512 | High-resolution icon |
| contractivo-symbol.svg | SVG 100×100 | Dark surfaces |
| contractivo-symbol-light.svg | SVG 100×100 | Light surfaces |
| contractivo-monochrome.svg | SVG 100×100 | Theme-controlled |
| contractivo-activity-bar.svg | SVG 24×24 | Activity Bar |
| contractivo-favicon.svg | SVG 100×100 | Web favicon |
| contractivo-logo-dark.svg | SVG 620×156 | Dark horizontal lockup |
| contractivo-logo-light.svg | SVG 620×156 | Light horizontal lockup |
| contractivo-logo-stacked.svg | SVG 600×340 | Stacked light lockup |
| contractivo-banner.svg | SVG 1280×480 | Repository banner |
| contractivo-social-card.svg | SVG 1200×630 | Social preview source |
| contractivo-moodboard.svg | SVG 1600×1100 | Design system presentation |
| control-center-concept.svg | SVG 1440×900 | UX concept; synthetic data |
| ../tokens.json / ../tokens.css | Design tokens | Brand consistency |

PNG icons are generated from the same geometric coordinates and colors as the master, with supersampled coverage; not screenshots. The marketing SVGs are editable source assets, not raster exports. Additional raster exports and visual review of rendered SVGs remain release tasks. Actual product screenshots cannot exist until the UI is implemented.

Before publication: verify raster size/transparency, monochrome rendering and contrast in actual VS Code themes, safe clear space, text fallback, visual fidelity at 24/32/128px, package manifest icon and Activity Bar references; verify that no images violate registry rules. Do not label conceptual assets as live UI.

## Animated walkthrough

- `control-center-demo.gif`: 960 × 540, five frames, 12.2-second loop, indexed brand palette. Original programmatically rendered conceptual asset; no live execution, third-party imagery or real data. GIF frame compression round-trip checked when created; independent browser rendering QA pending.
- `control-center-concept.svg`: preserved editable static design reference.
