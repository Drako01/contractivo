# Brand guidelines · v1.0 proposed

## Strategy and voice

Name: Contractivo. Descriptor: API & Business Contract Intelligence. Tagline EN: Don't assume. Verify the contract. ES: No supongas. Verificá el contrato. PT-BR: Não presuma. Verifique o contrato. Brand signature: by ArmoTuSitio. Audience: backend, full stack, QA and engineering teams. Promise: traceable observations, repeatable assertions, explicit unknowns. Do not say certified secure, AI-powered oracle, guaranteed compliance or production-ready before qualification. Tone: concise, technical, evidence-first.

## Mark and construction

The original geometry is a 100 × 100 grid: rounded navy tile x2/y2/w96/h96/r22; left bracket (37,23) → (20,50) → (37,77); right mirrored (63,23) → (80,50) → (63,77); check (36,50) → (46,60) → (66,40); stroke 7, round joins/caps. All symbol variants derive from that path. No gradient, shadow, bevel or distortion. Activity Bar uses the same paths scaled 0.24 and currentColor only.

Clear space: reserve at least 12% of symbol height externally around icon/lockup, avoid crowded borders; use 32px minimum full-color symbol; Activity Bar 24px special monochrome. Horizontal wordmark minimum 240px; below that use icon only. Use dark lockup on dark backgrounds, light lockup on light backgrounds, monochrome in theme-controlled spaces. Do not swap violet/teal, modify paths, stretch, add outline or use as verdict indicator. The check in the brand is not a PASS.

## Palette

| Token | Hex | Use |
| --- | --- | --- |
| Deep Navy | #14212D | Core tile, dark campaign |
| Signal Teal | #36D4C4 | Contract brackets, brand emphasis on navy |
| Proof Violet | #A594FF | Check, evidence accent on navy |
| Light Teal | #087F75 | Bracket on paper |
| Light Violet | #6250B8 | Check on paper |
| Ink | #12212D | Text on light |
| Slate | #475C70 | Secondary text on light |
| Muted | #A6B5C5 | Secondary text on navy |
| Paper | #F4F7FA | Light campaign surface |
| White | #F7FAFC | Text on navy |

Brand accent colors not universal foreground colors. Dark mark uses light teal/violet on navy, light mark uses darker variants. For functional status use VS Code theme tokens + text/icon; verify actual contrast in every theme. Target AA: normal text 4.5:1, large text and meaningful non-text 3:1. Do not use teal on white for small text. Tokens JSON/CSS are source of truth.

## Typography and layout

Brand: Inter, Segoe UI, Arial, sans-serif; fallback layout may vary because font files are not bundled. Wordmark bold, tight tracking; do not substitute a decorative font. Functional UI respects VS Code font settings; paths, IDs, JSON use editor monospace. Hierarchy: title 28–32, section 18–20, body 13–16, metadata >=12 px; scale with user zoom. Spacing 4/8/12/16/24/32/48; radius 4/8/12. Calm dark surfaces, subtle borders, clear focus. Use only one primary action per state; do not depend on color alone.

## Applications

- Marketplace PNG square icon: 128/256/512, transparent outside rounded tile; choose 128 or 256 after checking current manifest requirements.
- Activity Bar: SVG 24×24, monochrome currentColor, no tile or words.
- GitHub: PNG icon in README, SVG banner/moodboard as documentation. SVGs are editable masters; Marketplace-specific README must use permitted image types before publishing.
- Social: 1200×630 SVG source; export to PNG for platforms requiring raster. Banner: 1280×480. Favicon: SVG source.
- Control Center: conceptual SVG only. Use theme tokens for real UI, not a hard-coded dark palette. No fake screenshots or synthetic stats presented as results.
- Typography fallback may change actual SVG text; verify text clipping and optionally convert approved lockup text to outlines during final brand production, retaining editable originals.

## Governance

Keep geometry and tokens stable after owner approval. Updates require change log, regenerated PNGs, contrast/icon review and manifest consistency. Names and design are proposed; trademark and marketplace availability require separate verification. See [asset inventory](ASSET_INVENTORY.md) and [UX contract](../docs/UX_UI.md).

## UX benchmark

[Vivativo](https://github.com/Drako01/vivativo) es referencia obligatoria de calidad visual, jerarquía, acción contextual y experiencia. Un clic en la Activity Bar abre/enfoca exclusivamente el Control Center en el editor central, nunca en la sidebar. Mantener identidad Contractivo y aplicar los gates de [UX_UI](../docs/UX_UI.md).
