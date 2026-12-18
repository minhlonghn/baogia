---
version: alpha
name: Champagne Trace
description: "A dark-led ledger of moving quantities: a near-black vault of quiet charcoal panels, Light tabular figures with small grey units, and almost no colour. One pale-gold trace — a 1.5pt glowing line with faint haze, closed by a single ringed dot — is the only warm element on screen. Change speaks only through a delta pair: green for a rise, muted rose for a fall."
colors:
  primary: "#F4F4F6"
  accent: "#E9D7B0"
  dark:
    canvas: "#030304"
    surface: "#131314"
    raised: "#1F1F22"
    raised-strong: "#2A2A2E"
    hairline: "#1E1E21"
    outline: "rgba(255,255,255,0.17)"
    grid: "rgba(255,255,255,0.05)"
    ink: "#F4F4F6"
    secondary: "#9B9A9F"
    tertiary: "#85848B"
    trace: "#E9D7B0"
    trace-haze: "rgba(233,215,176,0.10)"
    rise: "#58C99A"
    rise-box: "#132826"
    fall: "#E8908A"
    fall-box: "#2A1719"
  light:
    canvas: "#F5F5F7"
    surface: "#FFFFFF"
    raised: "#ECECEF"
    raised-strong: "#E3E3E7"
    hairline: "#E3E3E7"
    outline: "rgba(0,0,0,0.14)"
    grid: "rgba(0,0,0,0.06)"
    ink: "#111113"
    secondary: "#66656B"
    tertiary: "#8A8990"
    trace: "#A88A4E"
    trace-haze: "rgba(168,138,78,0.10)"
    rise: "#1F8F63"
    rise-box: "#DDF2E8"
    fall: "#C0574F"
    fall-box: "#F8E3E1"
typography:
  hero-figure: { fontFamily: SF Pro Display, fontSize: 60px, fontWeight: 300, lineHeight: 64px, letterSpacing: -1.8px }
  panel-figure: { fontFamily: SF Pro Display, fontSize: 31px, fontWeight: 300, lineHeight: 36px, letterSpacing: -0.8px }
  row-figure: { fontFamily: SF Pro Display, fontSize: 24px, fontWeight: 300, lineHeight: 28px, letterSpacing: -0.5px }
  screen-title: { fontFamily: SF Pro Display, fontSize: 30px, fontWeight: 500, lineHeight: 36px, letterSpacing: -0.6px }
  section: { fontFamily: SF Pro Display, fontSize: 20px, fontWeight: 500, lineHeight: 24px, letterSpacing: -0.3px }
  name: { fontFamily: SF Pro Text, fontSize: 16px, fontWeight: 500, lineHeight: 20px, letterSpacing: -0.2px }
  label: { fontFamily: SF Pro Text, fontSize: 14px, fontWeight: 400, lineHeight: 18px, letterSpacing: -0.1px }
  delta: { fontFamily: SF Pro Text, fontSize: 14px, fontWeight: 500, lineHeight: 18px, letterSpacing: 0px }
  unit: { fontFamily: SF Pro Text, fontSize: 13px, fontWeight: 400, lineHeight: 16px, letterSpacing: 0px }
  meta: { fontFamily: SF Pro Text, fontSize: 12px, fontWeight: 400, lineHeight: 15px, letterSpacing: 0px }
  axis: { fontFamily: SF Pro Text, fontSize: 11px, fontWeight: 400, lineHeight: 13px, letterSpacing: 0px }
  tag: { fontFamily: SF Pro Text, fontSize: 9px, fontWeight: 500, lineHeight: 11px, letterSpacing: 0px }
rounded:
  delta-box: 6px
  meter: 2px
  tile: 14px
  panel: 16px
  segment: 9999px
  capsule: 9999px
  disc: 9999px
spacing:
  margin: 16px
  panel-padding: 16px
  tile-padding: 14px
  panel-gap: 12px
  section-gap: 28px
  capsule-height: 32px
  round-button: 38px
  tab-height: 83px
---

## Project overrides

- **Appearance locked**: **Champagne Trace — Light Mode** (`#F5F5F7` canvas, `#FFFFFF` panels with `1px #E3E3E7` hairlines, `#111113` Light `300` tabular figures, `#66656B` secondary labels, `#A88A4E` single warm champagne trace, `#1F8F63`/`#DDF2E8` rise delta box, `#C0574F`/`#F8E3E1` fall/warn box, zero drop-shadows on panels).
- **Scope**: Unified Desktop & Mobile design system across all 3 Minh Long I webapps:
  - Mobile (`css/mobile-tokens.css` + `css/mobile.css`): `mobile.html` (Báo giá), `ton-kho/mobile.html` (Kiểm tồn kho), `hang-muon/mobile.html` (Quản lý hàng mượn).
  - Desktop (`css/desktop-tokens.css` + module stylesheets): `index.html` (Báo giá, Hợp đồng & BBGH), `ton-kho/index.html` (Kiểm tồn kho), `hang-muon/index.html` (Quản lý hàng mượn).
- **Navigation & Desktop ergonomics**:
  - Mobile retains concise `10.5px` Vietnamese labels under the 4 bottom tab icons and a top module switcher (`Báo giá · Kiểm tồn · Hàng mượn`).
  - Desktop adapts Champagne Trace Light to high-density keyboard/mouse workflows: unified top module pill switcher, single-row metadata grid, `/` or `Ctrl+K` instant product search focus, active-row `:focus-within` highlight, sticky table headers, and a sticky bottom Totals Ledger anchored by the single `1.5px` champagne trace + ringed dot.

# Design System: Champagne Trace (iOS)

All dimensions are iOS points (front matter writes px; 1px = 1pt). Reference device: iPhone 17 Pro, 402pt wide.

## 1. Visual Theme & Atmosphere

A private vault at night: near-black `#030304` edge to edge, charcoal panels `#131314` set apart only by a 1pt white-5% hairline. No shadows, no panel gradients, no coloured icon tiles — non-data is white, grey or black.

The signature is **the trace**: one 1.5pt pale-gold line (`#E9D7B0`) with a soft glow and faint haze, ending in one ringed dot — a stepped cumulative line on the overview, a bell-shaped curve on a detail. At most one per screen. Figures carry the voice: Light, tabular, tightly tracked, a small grey unit trailing at ~⅓ size, and under each the **delta pair**. Mode: **dark-led**; light is an inversion.

**Key Characteristics:**
- Canvas `#030304`; panels `#131314` r16 (tiles r14), 1pt white-5% edge, zero shadow
- One champagne trace per screen: 1.5pt, glow, haze, one ringed dot
- Light (300) tabular figures: hero 60, panel 31, row 24; grey unit on the baseline
- Delta pair: `+15.60 kWh` green + `+7.0%` in a `#132826` r6 box; falls rose on `#2A1719`
- 32pt outlined capsules (1pt white 17%) with tiny chevron for every picker
- 38pt round buttons `#1F1F22`; 30–34pt glyph discs; 28pt overlapping member tags
- Floating segmented range capsule `1D 7D 1M 1Y` centred under the chart
- Nothing bold, no capitals; dim `#n` ranks; flat 4-icon tab bar

## 2. Color Palette & Roles

**Ink** — `#F4F4F6` figures, names, titles (18.8:1 on canvas) · `#9B9A9F` labels, units, status words (6.6:1 on surface) · `#85848B` codes, ranks, axis, idle tabs (5.0:1; metadata only).

**Surfaces** — canvas `#030304` (also tab bar) · surface `#131314` panels/tiles · raised `#1F1F22` buttons, discs, tags · raised-strong `#2A2A2E` selected segment, meter track · hairline `#1E1E21` row/tab dividers · grid white 5% · outline white 17%.

**Accent discipline**
- **Champagne** `#E9D7B0` (light `#A88A4E`): trace, glow, haze, ringed dot, peak label. Nothing else.
- **Rise** `#58C99A` on `#132826` (7.5:1); **Fall** `#E8908A` on `#2A1719` (7.1:1). Also colour sparklines.
- A 6pt rise-green dot before "Online" is the only other non-neutral mark.
- Light: canvas `#F5F5F7`, panel `#FFFFFF`, raised `#ECECEF`, rules `#E3E3E7`; ink `#111113`/`#66656B`/`#8A8990` (17.3/5.8/3.5:1).

## 3. Typography & Hierarchy

| Role | Size | Weight | Tracking | Use |
|---|---|---|---|---|
| Hero figure | 60 | 300 | −1.8 | Screen total; unit 17 grey |
| Panel figure | 31 | 300 | −0.8 | Source panels; unit 11 |
| Row figure | 24 | 300 | −0.5 | Ranked rows, compact header |
| Screen title | 30 | 500 | −0.6 | "Sources" |
| Section | 20 | 500 | −0.3 | "My performance" |
| Name | 16 | 500 | −0.2 | Panel/row names (header 17) |
| Label | 14 | 400 | −0.1 | Grey labels, key-value rows |
| Delta | 14 | 500 | 0 | Delta pair (12 in rows) |
| Unit / Meta | 13 / 12 | 400 | 0 | Units, codes, ranks, peaks |
| Axis / Tag | 11 / 9 | 400 / 500 | 0 | Grid values; member initials |

SF Pro; `.monospacedDigit()` on all numbers; unit 4pt after figure, same baseline. Pickers end in a 9pt chevron (`Generated ⌄`). **Chinese:** PingFang SC Regular for labels/meta, Medium for names, titles, sections; keep digits in SF Pro; +2pt line height for CJK.

## 4. Component & Surface Craft

- **Header**: place selector (Name 17 + chevron) left; 38pt round icon buttons right, 10pt apart.
- **Hero block**: label → 8pt → hero + unit → 12pt → `7 days ⌄` capsule + delta pair, 10pt gaps.
- **Capsule**: 32pt, 12pt h-pad, no fill, 1pt white 17%; "Filter" swaps chevron for sliders glyph.
- **Delta box**: r6, 6/2pt padding, tint per sign; use true minus `−`.
- **Source panel**: r16, 16pt pad. 30pt disc + Name ··· status word; 16pt → panel figure ··· member tags; 6pt → delta pair ··· 62×22 sparkline.
- **Member tags**: 28pt raised discs, 1.5pt canvas ring, −6pt overlap, overflow `+2`.
- **Compact header**: meta label over row figure, delta right; hairline below.
- **Ranked list**: one r16 panel, 106pt rows, hairlines inset 16pt. Disc 32 + Name, code line + copy glyph, `#n` top-right; figure + delta left, sparkline right, `⤒ 3.1 kW` under it.
- **Metric tiles**: 2–3 across, r14, 14pt pad; label over figure 22/300; meter tiles add a 3pt bar.
- **Key-value group**: r16, 42pt rows, grey label left, ink value right, inset hairlines.
- **Detail nav**: 38pt round back/more; Name + code left, `● Online` right.
- **Tab bar**: canvas, 0.5pt top rule, 4 icon-only slots (24pt); selected filled ink, idle outline tertiary.

## 5. Layout, Spacing & Rhythm

- Margin 16; panel pad 16; tile pad 14; panel gap 12; tile gap 10; section head 28 above / 14 below.
- Header 16pt under status bar; hero label 36pt below it.
- Main chart 280–300pt tall, full-bleed on overview, inset on detail; ticks 10pt under baseline; segmented capsule 20pt below; tiles 26pt below that.
- Bottom inset = 83pt tab + 16pt. 2/4pt steps; one hero figure per screen; leave black air.

## 6. Data, Media & Interactive States

- **Trace**: 1.5pt champagne, glow 35% blur 6pt, haze 10%→0%. Dot 7pt fill, 2pt canvas ring, 12pt halo 25%. Detail peak: value label 8pt above + 1pt dashed drop line white 15%; sunrise/sunset glyph + time at baseline ends.
- **Grid**: white-5% horizontals, value 4pt above at left; no verticals.
- **Sparklines**: 1.3pt rise/fall, no fill, no dots. **Meters**: 3pt ink on `#2A2A2E`, r2.
- **Segmented**: 32pt capsule on `#131314`, 46pt segments; selected `#2A2A2E` with ink text; 200ms slide.
- **Scrub**: long-press moves the dot; hero figure updates live.
- **Pressed**: raised fill + scale 0.98; never a tint.
- **Empty**: dashed grey baseline + one secondary line; no trace, no dot.

## 7. Do's & Don'ts

**Do**
- Keep exactly one champagne trace, on the chart that owns the screen, closed by one ringed dot.
- Follow every figure with the identical delta pair.
- Set figures Light, tabular, with a small grey unit.
- Separate surfaces with 5% hairlines and tonal steps, never shadows.
- Use outlined 32pt capsules for pickers and a segmented capsule for range.

**Don't**
- Never put champagne on text, buttons, icons or fills; never a second glowing line.
- Never bold or coloured figures.
- Never area charts or bars in colour.
- Never coloured icon tiles, gradients on panels, or shadows.
- Never more than one warm element on a screen.
- Don't use capitals, bold weights, or system grouped `List` styling.
