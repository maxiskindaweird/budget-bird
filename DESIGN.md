---
name: Budget Bird
description: A private, offline budget for one phone, drawn in slate ink with a little watercolour.
colors:
  page: "#DFEBF3"
  card: "#F8FBFD"
  text: "#243241"
  text-dim: "#4F6275"
  ink: "#5C6E80"
  line: "#C7D8E5"
  money-in: "#335C78"
  money-out: "#9A4A18"
  action: "#F2D67D"
  action-ink: "#644D23"
  action-line: "#644D23"
  reserved: "#7A5815"
  bar-track: "#C7D8E5"
  bar-fill: "#5C7C98"
  goal-fill: "#E9C25F"
  wash-blue: "#B9D0E2"
  wash-gold: "#F2D67D"
  cheek: "#EDBFB7"
  slice-1: "#5C7C98"
  slice-2: "#E9C25F"
  slice-3: "#D98C4F"
  slice-4: "#8FB3CC"
  slice-5: "#E3A8A0"
  slice-6: "#9AA8B5"
typography:
  hero:
    fontFamily: "Newsreader, 'Iowan Old Style', Georgia, serif"
    fontSize: "52px"
    fontWeight: 400
    lineHeight: "52px"
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Newsreader, 'Iowan Old Style', Georgia, serif"
    fontSize: "20px"
    fontWeight: 400
    lineHeight: "26px"
  body:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "22px"
  label:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: "18px"
  tab:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: "13px"
    letterSpacing: "0.01em"
  figure-mono:
    fontFamily: "'Geist Mono', ui-monospace, 'SF Mono', Menlo, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
    fontFeature: "'tnum'"
rounded:
  mark: "6px"
  control: "12px"
  card: "16px"
  sheet: "22px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  gutter: "20px"
  section: "32px"
components:
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "{colors.action-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  chip:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "36px"
  chip-selected:
    backgroundColor: "{colors.text}"
    textColor: "{colors.page}"
  segmented:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.pill}"
    padding: "4px"
  segmented-selected:
    backgroundColor: "{colors.text}"
    textColor: "{colors.page}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "36px"
  row:
    textColor: "{colors.text}"
    typography: "{typography.body}"
    padding: "8px 0"
    height: "44px"
  field:
    textColor: "{colors.text}"
    typography: "{typography.body}"
    height: "44px"
  card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.card}"
    padding: "16px"
  sheet:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.sheet}"
  bar:
    backgroundColor: "{colors.bar-track}"
    rounded: "{rounded.pill}"
    height: "12px"
  bar-fill:
    backgroundColor: "{colors.bar-fill}"
  switch:
    backgroundColor: "{colors.bar-track}"
    rounded: "{rounded.pill}"
    width: "51px"
    height: "31px"
  switch-on:
    backgroundColor: "{colors.action}"
  tab-bar:
    backgroundColor: "{colors.page}"
    textColor: "{colors.text-dim}"
    typography: "{typography.tab}"
    height: "54px"
  tab-current:
    textColor: "{colors.text}"
  toast:
    backgroundColor: "{colors.text}"
    textColor: "{colors.page}"
    typography: "{typography.body}"
    rounded: "{rounded.card}"
    padding: "4px 4px 4px 16px"
    height: "52px"
  review-donut:
    backgroundColor: "{colors.page}"
    width: "200px"
    height: "200px"
  review-dot:
    rounded: "{rounded.pill}"
    width: "10px"
    height: "10px"
---

# Design System: Budget Bird

Written by `impeccable document` on 15 Dec 2026 from the shipped code in `docs/`. The frontmatter holds the default theme's tokens (Budget Bird); the other two themes are under Colors. The Pinned Aesthetic section below is kept word for word from the build.

## Pinned Aesthetic: pen and ink with watercolour

**Binding.** Set by Max in UPDATE-BUDGET-BIRD.md §4 and revised in CHECKPOINT-B-FIXES.md (which wins where they differ). Repeated in PRODUCT.md. Design passes keep it and must not flatten it.

- **Source.** The default theme, Budget Bird, is baby blue, taken from the bird's body in Max's drawing (`brand/source.jpg`). Slate ink outlines sit over a little soft watercolour.
- **Pen.**
  - Card borders, bar outlines and the rule under each section title: 1.5px `--ink`.
  - Dividers between rows: 1.5px `--line`.
  - No shadows anywhere.
  - Icons: one inline SVG set of ink lines, 1.75px, round caps and joins, `vector-effect: non-scaling-stroke`, so every size has the same weight.
- **Bars.** A capsule outlined in ink, with a soft, even fill in the bar's role colour and a rounded end. No mark at the end of the fill.
  - In Budget Bird the fill carries an even watercolour tint (`tint`): a texture that tiles along the bar at its own shape, never stretched sideways, and only ever darkens the fill (a multiply glaze), so the fill keeps its 3:1 against the track.
  - The fill slides in with `translateX`.
- **Watercolour: less, and only where it works.**
  - Budget Bird only. Apple Dark and Harbour Night have no washes at all; they keep the ink lines.
  - Three places: inside bar fills (`tint`), behind the empty-state bird (`blot-round-1`, `--wash-blue`) and as the selected tab's marker (`blot-small`, `--wash-gold`). Never behind the balance.
  - Static greyscale-alpha WebP masks in `docs/textures/`, made by `npm run textures` (`scripts/textures.mjs`), 55.6KB in total, tinted by theme roles through CSS `mask-image`.
  - Paper grain (`grain`): `--ink` at 4% over the page, header and tab bar, in every theme. It never takes a tap.
- **Type: exactly five sizes**, as tokens. `tests/ui/type.spec.js` fails on any other font-size in the CSS or on screen.

  | Token | Size / line height | Font | Used for |
  |---|---|---|---|
  | `--fs-hero` | 52 / 52px | Newsreader 400, −0.01em | The Available-to-spend figure only |
  | `--fs-title` | 20 / 26px | Newsreader 400 | Header title, section headings, sheet titles, the amount typed in a sheet |
  | `--fs-body` | 16 / 22px | Geist 400 (buttons 500) | Rows, buttons, chips, inputs (16px, so Safari never zooms a field) |
  | `--fs-label` | 13 / 18px | Geist 500 | Labels above figures, captions, the segmented control, table figures (Geist Mono) |
  | `--fs-tab` | 11 / 13px | Geist 500 | Tab bar labels |

  No handwriting fonts. Labels are 13px `--text-dim`, so the figure under them leads. Only `--text` sits on a wash.
- **Spacing: one scale**, 4, 8, 12, 16, 20 and 32px. Gutter 20px. 32px between sections, 12px between a section heading and its first row. `tests/ui/type.spec.js` checks every margin, padding and gap.
- **Sizes.** Header 44px with the bird 28px tall. Rows 44px. Buttons 44px, weight 500. Chips 36px to the eye with a 44px tap area.
- **Gold on blue.** The gold Spend button always sits on a card, never on the page; its brown border carries its edge.
- **Mascot.** Max's drawing, used as it is: `docs/brand/bird-160.png` at 28px in the header, and `bird-512.png` in empty states.

**Since then (Max, 15 Dec 2026).** Home's Income and Spend moved into the dock above the tabs, so the gold Spend button now sits on the page colour there, as Done does in Settings. Its coin-ink border still carries its edge (6.6:1 on the page). The monthly review's total, added later the same day, is the one other figure set in the hero size. The rest of the section stands.

## Overview

**Creative North Star: "The Inked Pocket Ledger"**

Budget Bird is a ledger kept in a pocket sketchbook. Every edge on screen is drawn with the same pen: 1.5px slate ink for borders and outlines, a softer line between rows, and no shadows. Colour is rationed the way a careful painter rations watercolour: a tint inside the bars, a soft blot behind the empty-state bird, a gold dab under the selected tab, and nothing behind the money. The one figure that matters, Available to spend, is set large in Newsreader. Everything else is a one-line row: name on the left, figure on the right.

It is a tool used one-handed, often in a queue straight after paying. Reading lives at the top of each screen and reaching lives at the bottom: the top quarter holds nothing to tap (the Settings gear at the top right is Max's one exception), and the main actions sit in the dock just above the tab bar. Motion is physical but calm. Critically damped springs start from whatever is on screen, so any motion can be interrupted.

It rejects the stock finance-app look: no gradients, glass, glows, drop shadows, coloured icon tiles, all-caps labels or decorative charts. The dark themes keep the ink lines and drop the watercolour.

**Key Characteristics:**
- One pen weight, 1.5px, for every border, outline and divider.
- Five type sizes in two families, plus Geist Mono for table figures.
- Watercolour in three places only, and only in the Budget Bird theme.
- Reading at the top of the screen, reaching at the bottom.
- Springs and short eases on transform and opacity; no keyframes.

## Colors

The palette is the bird itself: a baby-blue page from its body, slate ink for its outline, coin gold for the one main action, and its orange beak, darkened, for money going out.

### Primary
- **Coin Gold** (#F2D67D, `action`): the fill of a main action (Spend, Add, Save, Done, Back up now), the chosen day in Get started, and a switch that is on. Always a fill, never text.
- **Coin Ink** (#644D23, `action-ink` and `action-line`): the text and the 1.5px border on Coin Gold. The border is what carries a gold button's edge on the blue page.

### Secondary
- **Beak Rust** (#9A4A18, `money-out`): money that moved out, and a bar that is over its limit.
- **Harbour Slate** (#335C78, `money-in`): money that came in.
- **Old Gold** (#7A5815, `reserved`): the In goals and Reserved for goals figures.
- **Slate Wash** (#5C7C98, `bar-fill`): limit and category bar fills.
- **Pale Coin** (#E9C25F, `goal-fill`): goal bar fills. It sits below 3:1 on the track, so every goal bar has its amount in words beside it.

### Neutral
- **Baby Blue Page** (#DFEBF3, `page`): the page, header, dock and tab bar.
- **Card White** (#F8FBFD, `card`): cards, sheets and the segmented control's track.
- **Ink Navy** (#243241, `text`): all reading text. The selected chip, the selected segment and the toast are filled with it.
- **Dim Slate** (#4F6275, `text-dim`): labels, captions, placeholders and the tabs not selected.
- **Slate Ink** (#5C6E80, `ink`): borders, bar outlines, icons and the rule under each section title.
- **Soft Line** (#C7D8E5, `line` and `bar-track`): dividers between rows, field underlines and the empty part of a bar.

### Watercolour and illustration (Budget Bird only)
- **Wash Blue** (#B9D0E2, `wash-blue`): the blot behind the empty-state bird.
- **Wash Gold** (#F2D67D, `wash-gold`): the selected tab's marker.
- **Cheek** (#EDBFB7, `cheek`): the bird illustration only.

### The three themes

| Role | Budget Bird (default) | Apple Dark | Harbour Night |
|---|---|---|---|
| page | `#DFEBF3` | `#161617` | `#0E1B1F` |
| card | `#F8FBFD` | `#1C1C1E` | `#142529` |
| text | `#243241` | `#F5F5F7` | `#EEF3F1` |
| text-dim | `#4F6275` | `#A1A1A6` | `#93A7A3` |
| ink | `#5C6E80` | `#A1A1A6` | `#93A7A3` |
| line | `#C7D8E5` | `#38383A` | `#24393D` |
| money-in | `#335C78` | `#30D158` | `#5FD3A6` |
| money-out | `#9A4A18` | `#FF6961` | `#FF8A6B` |
| action (fill only) | `#F2D67D` | `#0071E3` | `#EEF3F1` |
| action-ink | `#644D23` | `#FFFFFF` | `#0E1B1F` |
| action-line | `#644D23` | `#0071E3` | `#EEF3F1` |
| reserved | `#7A5815` | `#F5F5F7` | `#F2B84B` |
| bar-track | `#C7D8E5` | `#2C2C2E` | `#1C3236` |
| bar-fill | `#5C7C98` | `#409CFF` | `#7FB8D4` |
| goal-fill | `#E9C25F` | `#F5F5F7` | `#F2B84B` |
| wash-blue | `#B9D0E2` | none | none |
| wash-gold | `#F2D67D` | none | none |
| cheek (illustration) | `#EDBFB7` | `#EDBFB7` | `#EDBFB7` |

In the dark themes, ink is the text-dim colour. Harbour Night's action is near-white and its bars are harbour blue (Max, 15 Dec 2026), so neither the Spend button nor a spending bar wears money-in's green. `tests/ui/contrast.spec.js` checks every role in all three themes:
- text at 4.5:1 on page and card
- bar fills, button edges and ink at 3:1
- action never equal to money-in
- text over each wash at the wash's darkest pixel
- text over the paper grain
- washes drawn only where allowed, and none in the dark themes

### Donut slices (the monthly review)

The monthly review's donut has six slices, the biggest category first; the sixth is Other and always a grey. Max chose Budget Bird's six from the bird and the page. Only Slate reaches 3:1 on the page, so the ring's inner and outer edges are drawn with the 1.5px ink pen, as the bars are, and every slice is named with its amount in the list under the ring. The dark themes take theirs from their own roles.

| Slice | Budget Bird | Apple Dark | Harbour Night |
|---|---|---|---|
| 1 | `#5C7C98` slate | `#409CFF` bar blue | `#7FB8D4` harbour blue |
| 2 | `#E9C25F` coin | `#F5F5F7` goal white | `#F2B84B` goal amber |
| 3 | `#D98C4F` beak | `#D98C4F` beak | `#EEF3F1` off-white |
| 4 | `#8FB3CC` body blue | `#A8D1FF` pale bar blue | `#4E8FA8` deep harbour blue |
| 5 | `#E3A8A0` cheek | `#EDBFB7` cheek | `#EDBFB7` cheek |
| 6, Other | `#9AA8B5` grey | `#A1A1A6` text-dim | `#7D8F8B` deep text-dim |

`tests/ui/review.spec.js` checks the ink edge at 3:1 on the page. It also checks that neighbouring slices, the sixth beside the first, stay at least ΔE2000 10 apart in full colour and under simulated protanopia, deuteranopia and tritanopia (Machado 2009), and that no slice is a money colour.

### Named Rules
**The Money Moved Rule.** Beak Rust is only for money that left. Goal money is Old Gold, never rust, so putting money aside never looks like spending.

**The No Money Slice Rule.** A donut slice never wears money-in or money-out. A rust slice would read as over its limit; going over is said in words, in Beak Rust, beside the amount.

**The Roles Only Rule.** A screen never uses a raw colour. Every colour comes from a theme role in `docs/css/tokens.css`, so all three themes stay whole.

## Typography

**Display Font:** Newsreader (then Iowan Old Style, Georgia), with optical sizing on. A book face for the hero figure and the titles, so the money reads like a written ledger rather than a dashboard.

**Body Font:** Geist (then the system UI font), for everything that is read or tapped.

**Label/Mono Font:** Geist Mono, for table figures and dates, with tabular numbers. Every figure in a row also uses tabular lining numbers, so amounts line up.

### Hierarchy
- **Hero** (Newsreader 400, 52/52px, −0.01em): Available to spend, the monthly review's total, and the name on the loading screen. A balance too wide for the screen first drops its cents, then scales down from the left; it never clips.
- **Title** (Newsreader 400, 20/26px): the header title, section headings (each over an ink rule), sheet titles and the amount typed in a sheet.
- **Body** (Geist 400, 16/22px; 500 on buttons and chips): rows, buttons, chips and inputs. 16px, so Safari never zooms into a field.
- **Label** (Geist 500, 13/18px, Dim Slate): labels above figures, captions, notes and the segmented control. Table figures use Geist Mono at this size.
- **Tab** (Geist 500, 11/13px, +0.01em): tab bar labels.

Weight 600 is kept for an error, a destructive confirmation, Undo in a toast and the chosen day in Get started.

### Named Rules
**The Five Sizes Rule.** 52, 20, 16, 13 and 11px, as `--fs-hero/title/body/label/tab`, and nothing else. `tests/ui/type.spec.js` fails on any other font size in the CSS or on screen.

## Layout

- **One column.** The reference size is 390×844. The gutter is 20px, and 32px from 900px wide, where the app becomes one centred 600px column and sheets float 32px above the bottom with all four corners round.
- **One spacing scale.** 4, 8, 12, 16, 20 and 32px, and no other value for a margin, padding or gap (`tests/ui/type.spec.js` checks). 32px between sections; 12px from a section heading to its first row.
- **Fixed heights.** Header 44px (the bird 28px tall), rows, fields and buttons 44px, chips 36px to the eye inside a 44px tap area, tab bar 54px plus the safe area.
- **A summary first.** Every page opens with a dim label, an optional figure and plain rows. Nothing in it can be tapped.
- **Reach.** Nothing tappable sits in the top 25% of the screen at 390×844 or 430×932; the hero figure, Home's Total and the Settings gear at the top right are the exceptions (Max chose the gear over a Settings row at the bottom of Home, 2026-12-16, and asked for it on every page, 2026-12-22). Main actions sit in the dock above the tab bar (Home's Income and Spend, Activity's Search and Filter, Insights' views, Settings' Done) or under their list (New bill, Set a limit, New goal). `tests/ui/reach.spec.js` checks both sizes.
- **Heights.** Home fits 390×844 without scrolling. Every other page is 500 to 1,350px tall at 390px wide, except Money owed with nobody owing anything, which is only the bird: no totals above it (Max, 2026-12-15).
- **Fixed and clean** (Max, 2026-12-15: "get rid of this scrolling thing"). The page never rubber-bands past its ends (`overscroll-behavior: none`). With a sheet open, a finger moves only what can scroll, and only while it can: a drag anywhere else, or past a scroller's end, or with two fingers, does nothing, so iOS never drags the screen around under the keyboard. The page itself (`#main`) never draws a focus ring when focus falls back to it: on iPhone that ring was a black line across Money owed.
- **An app, not a document** (Max, 2026-12-15). A long press on a button, row, tab or sheet never selects its words or opens the copy menu; typing fields still do, and the privacy and 404 pages stay selectable.
- **One-line rows.** Name on the left, cut with an ellipsis if it must be; figure on the right. No helper text under headings.
- **Subtext only when needed** (Max, 2026-12-15). A dim note goes under a control only if it warns about data, privacy or a side effect you wouldn't expect (Paying logs spending), says why an action is missing (the most quick spends or categories, a split that can't change), or shows the result of what you typed (a split's shares). Never to explain what something is or how to use it. Settings has none under its switches ("remove the small text in settings", Max, 2026-12-15): Face ID's "Your data isn’t encrypted" is a toast as the lock goes on, and a switch that can't work says why when tapped. The meter's "Resets in … · … a day within limits" is a figure, not a note.

## Elevation & Depth

Flat. There are no shadows anywhere. A layer shows itself in three ways: Card White against the page, the 1.5px ink edge, and the scrim behind a sheet (Ink Navy at 34%; in the dark themes, the page colour at 74%). Paper grain, ink at 4%, lies over the page, header and tab bar in every theme and never takes a tap. It starts 12px below the top: iOS 26 looks 4px down for a solid fixed or sticky bar to colour the status bar with, and blurs the top of the page when it finds none, so the solid header must be the first thing there. The 404 and privacy pages, which have no header, get a 12px page-coloured strip for the same reason.

**Shadow Vocabulary:** none. No `box-shadow`, `drop-shadow`, `filter: blur` or `backdrop-filter` is used.

**The No Shadow Rule.** A layer is shown by its surface and its ink edge, never by a shadow, blur or glow.

## Shapes

Corners come from five radius tokens only: small marks 6px, controls 12px (buttons, fields, menus), cards and toasts 16px, sheets 22px (top corners on a phone, all four on a laptop), and capsules fully round (bars, chips, the segmented control, switches). One pen weight, 1.5px: cards, bars, buttons, chips, the segmented control, switches and sheets are edged in ink; row dividers and field underlines use the soft line. Icons are one inline SVG sprite of ink lines, 1.75px with round caps and joins, the same weight at every size.

## Components

### Buttons
A drawn box, and gold for the main one.
- **Primary:** Coin Gold fill, Coin Ink text and border, 12px corners, 44px tall, 16px sides, Geist 500 at 16px.
- **Secondary:** no fill, Ink Navy text, Slate Ink border.
- **Wide:** full width, for sheet footers and for an action under its list.
- **Text button:** no border, a 44px tap area pulled out by 12px so the words line up with the row's edge. For a sheet's other actions (Edit goal, Delete bill, Remove limit) and the links at the end of Settings.
- **States:** a press scales to 0.97 in 100ms; disabled is 45% opacity and takes no taps; focus is a 2px Ink Navy outline set 2px off. A destructive confirmation (Reset all data) is weight 600.

### Chips
- **Quick spends** sit in a row at the top of the Spend sheet: a capsule 36px tall with an ink border, a plus and the price in Dim Slate. One tap logs it.
- **Choice chips** (Repeats in the bill form): the chosen one is filled Ink Navy with page-coloured text.

### Segmented control
A capsule on Card White with a 4px inset, its options at the Label size. The chosen option is filled Ink Navy. It switches Insights' views (in the dock) and the filter's type.

### Rows, fields and menus
- **Row:** at least 44px, 8px top and bottom, a 1.5px soft line below. Tappable rows tint to 7% Ink Navy on press.
- **Field:** the label on the left in a 92px column (Dim Slate), the input on the right, a soft-line underline that turns Ink Navy on focus. Placeholders are Dim Slate.
- **Select row:** a whole row that opens the system picker, its value in Dim Slate beside a down chevron (Month starts on, Currency).
- **Menu button:** a dropdown that grows out of its button: Category in every sheet that asks for one (the six most-used categories first, then a divider), the Trends range, and Set a limit.

### Milestones
Insights → Habits lists them as a checklist under "Milestones" with "5 of 8" on the right: reached ones first, each with a round mark filled with ink and ticked; the rest an empty ring with how far along they are ("0 of 3") or "Not yet". Round, so no one takes them for boxes to tick. No bars: a yes-or-no milestone has nothing to fill.

### Bars
A 12px capsule with an ink outline over the soft-line track. The fill takes its role colour (Slate Wash; Beak Rust when over; Pale Coin for goals; Harbour Slate for money in), has a rounded end and no end mark, and slides in with `translateX`. In Budget Bird the fill carries the `tint` texture as a multiply glaze.

### Switches
A 51×31px capsule on the bar track with an ink edge. Turned on, Coin Gold fades in over the track and the thumb slides 20px. Sounds and Bird flights show an icon beside the switch that changes with it.

### Cards
Only around a block that holds controls (the switches in Settings, Automatic saving in Goals): Card White, ink edge, 16px corners and padding.

### Navigation
- **Tab bar:** Home, Activity, Budgets, Goals and Insights, 54px, on the page colour under a 1.5px ink rule. Labels are 11px Dim Slate; the current tab is Ink Navy, with a gold watercolour blot under its icon in Budget Bird. Settings and Money owed keep the tab they came from marked. Money owed opens from the end of Activity (left out of search and filter results) and, while anyone owes anything, from Home's figures; it isn't a setting, so Settings has no row for it (Max, 2026-12-16).
- **No page repeats another** (Max, 2026-12-16). Bills live in Budgets only (Insights → Due is gone), and this month's limits too: Insights → Month lists limits only for earlier months. Insights is Month, Trends and Habits.
- **Dock:** a strip on the page colour just above the tab bar, under a soft-line rule, with 8px padding. It holds the current page's controls.
- **Header:** 44px, the bird at 28px beside the page title in Newsreader. On every page but Settings, a 44px Settings gear sits at the right, its edge on the column; Settings closes with Done in the dock instead.

### Sheets
Card White, 22px top corners, an ink edge and a grabber, the title in Newsreader 20px. At most 70% of the screen tall and 560px wide. A sheet springs up (about 350ms) and can be dragged down. Its buttons sit in a footer, [Cancel][main] or [Close][main]; any other action is a text link above it. Nothing scrolls it on the way up: it is not a scroller, because Safari brings the focused control into view a frame late, while the sheet is still below the screen. With the keyboard up, the sheet sits on the keyboard and is never taller than the screen left above it (less the status bar and 24px), so its top stays in sight however iOS pans; the gap kept for the home indicator goes, and the field being typed in stays in view. Field labels fit their 92px on one line ("Who", not "Who do you owe?").
- **The keyboard moves a sheet with a glide** (Max, 2026-12-15: closing the keyboard on New bill was sudden). The frame the keyboard comes or goes, the sheet's top stays where it was, then springs to its new place (`SPRING.keyboard`, 0.3s, no bounce).
- **One height while it's open.** A sheet whose contents change with a switch never grows or shrinks: Filter is as tall as its tallest type, measured before it slides up; Spend, Income and editing an entry stand at the full 70% (Split with others fills it).
- **The status bar darkens with the page.** While a sheet is open, a 12px strip at the very top (`.sheet-edge`, under the status bar, where nothing is tapped) carries the scrim's colour over the page, solid, and fades with the scrim, so iOS paints the status bar the same dark as the page under it rather than the light header.

### Toast
Inverted: Ink Navy with page-coloured text, 16px corners, 52px tall, just above the dock. Undo is weight 600. It closes after 4 seconds, or 6 with Undo, and waits while it has focus or the pointer.

### Available to spend
An eye beside the label says a tap hides the amounts (Max, 2026-12-15); it is crossed out while they are hidden. The eye and the figure do the same; for screen readers the figure is the one button.

### Home
Top to bottom (Max approved the mock, 2026-12-16): Available to spend; Total and In goals; This month; then up to four small figures, two to a row, each a dim label over its value with a dim chevron, as Total has; then Goals, the two closest to done with their bars and a percentage. The figures put first, in bold, what needs action now (two at most: goals holding more than the total, a bill due within 3 days, a limit at 80% or over, then a backup that's due), then Spent today, the next bill ("Bill due in 4 days" over its name), Owed to you or You owe, and the logging streak. Each opens where it's dealt with: the bill, Budgets, Goals, Back up now, Activity, Money owed, Insights → Habits. It all fits 390×844 without scrolling.

### Empty states
The bird with one plain line under it, centred, broken into even lines.

### Loading screen
Opening the app shows Max's bird at 160px with "Budget Bird" under it in the hero size, 12px apart, a little above the middle, on the page colour of the saved theme with the paper grain. It is in `index.html` itself, so it paints before any script, and it covers everything, toasts included. It stays until the app is ready, its fonts are in and 600ms have passed since opening (`MS.splashHold`). Whatever opens with the app (Get started, the monthly review, limit alerts) is built behind it first. Then, a frame later, the bird and the name grow to 104% and dissolve (220ms) while the screen fades a little behind them (400ms, ease-in-out), so they never sit as a ghost over the page coming through. Only opacity and transform move, and taps go through from the first frame of the fade. Under Reduce Motion the screen just fades, in 150ms. The 404 and privacy pages have none.

### Monthly review
A full screen on the page colour. It opens by itself once, on the first launch after a budget month ends with five or more spends in it (after the unlock, when Face ID is on), and any time from Insights → Month → Monthly reviews. From the top:
- the month's name in the title size, and "Spent 1 to 30 Nov" as a Dim Slate label
- the total spent, in the hero size
- the 200px donut: a 28px ring of flat slices with a 1.5px page-coloured gap between them and ink edges, and in the middle the biggest category's name (label) and its share (title)
- one row per slice in donut order: a 10px ink-edged dot, the name and the amount. The rows are 32px, shorter than a 44px row, because nothing in them is tapped. An amount over its limit, and the "+HK$62" after it, are Beak Rust.
- the bird, landed just above the buttons, with a speech bubble
- [Adjust limits][Done] at the bottom; Adjust limits only when something went over, and it opens Budgets. Done, Escape or a swipe down closes the review, and locking the app closes it at once.

It plays one thing at a time, with the timings in `MS`:
1. The page fades in (300ms).
2. The total counts up from 0 (from 0.3s, 800ms).
3. The slices draw clockwise with `stroke-dashoffset` (from 1.1s, 700ms).
4. The rows rise 8px and fade in, 50ms apart (from 1.8s).
5. The overspent amounts fade into Beak Rust (2.4s).
6. The bird flies in and speaks (2.8s), with the goal chime only when nothing went over.

A tap anywhere shows the finished page at once. Under Reduce Motion it all fades in together over 300ms and the bird appears where it sits. With amounts hidden, every figure reads `••••`; the donut and its share still show.

### Signature: the bird
- **Empty states:** Max's bird at 112px on a Wash Blue blot, with a one-line caption and no full stop.
- **Bird check:** when an entry first takes a category over its limit, a speech bubble inside the Spend sheet states the fact ("That puts Food HK$53 over.") and offers [Change it][Log it].
- **Flight:** the bird carries a coin from the button to the figure it changes, then the figure counts. The flying bird is drawn in layers that the code finds by id only, so it can be redrawn.
- **Get started:** the bird talks in a bubble that types its words; the pages slide in from the side they come from.
- **Monthly review:** the bird flies in and lands beside its bubble to say how the limits went. The line is one of three for the outcome, never the same as the month before.

## Do's and Don'ts

### Do:
- **Do** draw every edge with the 1.5px pen: `--ink` for borders and outlines, `--line` between rows.
- **Do** use only the five type tokens (52, 20, 16, 13 and 11px) and the spacing scale (4, 8, 12, 16, 20 and 32px).
- **Do** use the radius tokens only: 6, 12, 16 and 22px, and fully round.
- **Do** put main actions in the dock or under their list, never in the top quarter of the screen.
- **Do** keep rows to one line: name on the left, figure on the right, in tabular numbers.
- **Do** keep Beak Rust for money that moved out and Old Gold for money in goals.
- **Do** animate only transform, opacity and stroke-dashoffset, with the springs and `MS` timings in `docs/js/motion.js`; under Reduce Motion, use fades of 150ms or less (the monthly review's one fade is 300ms).
- **Do** set anything a person typed with `textContent`.

### Don't:
- **Don't** add shadows, gradients, blur or glass.
- **Don't** put watercolour anywhere but bar fills, the blot behind the empty-state bird and the selected tab; never in the dark themes, and never behind a figure.
- **Don't** use `@keyframes`, or animate colour, size or position.
- **Don't** put helper text under a heading or a caption explaining a section, or a note under a control that only explains it.
- **Don't** use a raw colour on a screen; use the theme roles.
- **Don't** redraw, recolour or crop the bird images in `docs/brand/`.
- **Don't** let a sheet grow past 70% of the screen, or put its buttons anywhere but the footer.
- **Don't** add a sixth font size, a handwriting font or uppercase labels.
