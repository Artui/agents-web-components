# Theming, density, and placement

The chat shell is styled inside its Shadow DOM and exposes a large set of `--ag-ui-*` CSS custom
properties (colors, status, surface, spacing, layout), so you theme it from outside without
piercing the shadow boundary. Set them anywhere above the element and they inherit in — on the
element itself, on a wrapper, or on `:root` for a whole page. The closest declaration wins, the
way any inherited CSS property behaves:

```css
/* All three work. The most specific one that applies wins. */
:root      { --ag-ui-accent: #4f46e5; }  /* whole page */
.chat-dock { --ag-ui-accent: #0f766e; }  /* one region */
ag-ui-chat { --ag-ui-accent: #b91c1c; }  /* one widget */
```

> Until 0.20.x the defaults were declared on `:host`, which set them *on the element* — and an
> element's own value beats anything inherited from an ancestor, so only the `ag-ui-chat { … }`
> form did anything and the wrapper form silently did nothing. The defaults now sit behind an
> internal alias, so all three forms work.

A few of the knobs, at Quiet's light values:

```css
ag-ui-chat {
  --ag-ui-accent: #232326;        /* #f0f0f2 in the dark scheme */
  --ag-ui-bg: #ffffff;            /* #161618 */
  --ag-ui-fg: #1b1b1d;            /* #ececee */
  --ag-ui-radius: 12px;
  --ag-ui-header-btn-size: 30px;  /* the header's controls; 44px on touch */
  --ag-ui-header-gap: 4px;

  /* What is drawn on top of the accent and danger fills. Unset, the one on
     the accent is white or black by the accent's luminance (see Text on the
     accent below), and the one on danger is the scheme's (see Text on the
     danger colour); set either to pin a colour of your own. */
  --ag-ui-on-accent: #ffffff;
  --ag-ui-on-danger: #ffffff;     /* #111111 in the dark scheme */

  /* Layout */
  --ag-ui-width: 380px;
  --ag-ui-height: 560px;
  --ag-ui-inset: auto 24px 24px auto;
  --ag-ui-shadow: 0 1px 2px rgb(0 0 0 / 0.05), 0 12px 32px -16px rgb(0 0 0 / 0.22);
}
```

`--ag-ui-radius` is the theme's corner radius. It rounds the panel's frame and the corners inside
the panel that have no radius of their own: the answer well, the conversation list's *New chat*
button and filter field, and the *Undo* on a run notice. The frame is the exception where it meets
the edge of the window. `page` and `sidebar` draw it square, and so does every placement but
`embedded` on a small viewport, while the corners inside keep the theme's radius, since none of them
meets that edge. `--ag-ui-panel-radius` sets the frame on its own, in any placement. Each theme
gives the floating frame a radius of its own (`--ag-ui-frame-radius`: 14px in Quiet against 12px
inside), and a host's `--ag-ui-radius` still sets both.

### Control sizes

The buttons and labels of the chat's cards, its lists and its task controls, those of the Skills,
Routines, Connectors and Agents editors, in the chat and on their own elements, and those of `<ag-ui-inbox>`,
`<ag-ui-threads>`, `<ag-ui-widget>`, `<ag-ui-answer>` and an A2UI surface share one size, so the
controls of a row are one height whatever their text or look, and one button is as tall in a chat as
alone on a page. These tokens move it, under every theme:

| Token | Default | What it sets |
| --- | --- | --- |
| `--ag-ui-control-size-sm` | `24px`; 44px on touch | The least height of a small control: a day of the week, a connector tool's choice, *Steer*, *Answer*, *Cancel* and *Stop* on a delegated task, and the buttons of a pill in `<ag-ui-threads>` |
| `--ag-ui-control-size-md` | `30px`; 44px on touch | The least height of a button in a row, a question or a footer, of *Connect* in the transcript, of *Resume* and *Fork*, of a starter, a file and a queued message above the composer, of the buttons of a saved widget, an answer and a conversation's row, and of a button and a choice chip on an A2UI surface |
| `--ag-ui-control-size-lg` | `36px`; 44px on touch | The least height of a button that answers a question: on an approval, a confirmation or a question in the chat, in the inbox, and in what a saved widget asks |
| `--ag-ui-control-radius` | two thirds of `--ag-ui-radius` (`8px`) | The corner of those buttons, under every theme. Unset, `classic`, `code`, `soft` and `ledger` each keep a corner of their own |

Under every theme a filled button is the main action, a hairline the other ones, a red outline one
that takes something away, and a red fill the button that confirms it. An action repeated on every
row has no line. A label (a skill's scope, a connector's tag) is a soft wash with no line, except under
`code`, which gives it no fill and writes it in brackets, and under `ledger`, which gives it no fill and
writes it in monospace capitals. A label and a day you can pick are fully
round, unless the theme has a corner of its own for them. A chosen day or tool permission is filled with
`--ag-ui-accent`, and the editors' checkboxes take it too. Under the pointer a button, a day, a tool
permission and a choice chip get a soft wash in their own text colour.
On a delegated task the filled button is the next one to press: *Answer*, then *Send* once a reply is
open. Above the composer a starter is an outlined choice, and a queued message has a dashed line in
the colour of its muted text (`--ag-ui-muted`) and the corner of a bubble (`--ag-ui-msg-radius`),
which `density="compact"` leaves as the theme has it. The marked row of the `/` and `@` menus has a
bar in the accent on the edge its text starts at: the left one, or the right one under `dir="rtl"`.

The default theme draws an attached file as a label, and *New chat* in the accent. `classic`, `code`,
`soft` and `ledger` draw *New chat* in the text colour, fill an open *Steer* with grey and a pressed
thumb with a tint of the accent, and give the accent to the checkboxes and radios of the transcript
as well. The inbox, the thread list, a widget and an answer have no themes: they take the looks of
the default one.

A button's line is `--ag-ui-border`, else `--ag-ui-line`. With neither set it is, in the default
theme, a hairline, and a darker one where the button lies on a wash: in the questions of a widget and
of the thread list, and in the rows of the checkpoint menu.

The sizes are a `min-height`, so a `::part()` rule that makes one of these buttons shorter sets
`min-height` as well as `padding`.

On a touch screen (`pointer: coarse`) each of the three is 44px by default, under every theme, so
every button with words on it, every day and every tool permission is at least that tall. The ones
that are as tall as their words for a mouse (*View raw*, *Thoughts*, *Finished*, *Undo*, *Copy* on a
block of code) take a size there too. The text and the space between the buttons stay, and so do the
labels. A token you set is your size for a mouse and for a finger alike; to set it for a mouse only,
put it in `@media (pointer: fine)`.

## Themes

`theme` is up to two words, in any order, matched as words (`~=`):

```
theme = [name] [scheme]
name   = quiet | soft | ledger | classic | <a word of your own>
scheme = light | dark | auto            default: light
```

| Value | Result |
| --- | --- |
| *(absent)* | Quiet, light |
| `dark` | Quiet, dark |
| `auto` | Quiet, following the system's `prefers-color-scheme` |
| `soft`, `soft dark`, `ledger auto` | that theme in that scheme |
| `classic`, `classic dark` | the look from before themes, for a host that pins it |
| `acme` | a word the component does not ship adds no rules, so this is Quiet, ready for your `[theme~="acme"]` CSS |
| `soft acme` | starts from Soft; your `[theme~="acme"]` rules layer on top |

The built-in themes:

| Theme | Look |
| --- | --- |
| `quiet` | The default. Neutral graphite on white, no bubble for the agent's turn, hairlines, status as an icon. Set one brand accent and the user's turn, the send button and the links follow it. |
| `soft` | Rounded and tinted: surfaces and cards mixed from the accent, pill buttons and chips, a deep frame shadow. Violet by default. |
| `ledger` | Dense and editorial: paper and ink, square corners, serif for what the agent says and monospace for the chrome. Buttons and labels are in monospace capitals, which the stylesheet makes of your strings, and a card that asks has a line in the text colour with the accent along the edge its text starts at. `--ag-ui-control-radius` sets the corner of its buttons, days, tool permissions and choice chips. |
| `classic` | The look before themes: the indigo header, the accent user bubble, the status pill and the round launcher. Its buttons, days, tool permissions, choice chips and files have one corner, `8px` (`6px` on a delegated task), and `--ag-ui-control-radius` sets it for all of them. A card that asks has a grey line with the accent along its top edge, and a label a `5px` corner. |
| `code` | A dark terminal, in one scheme: monospace, a green accent, small corners, question cards with a green edge where their text starts, and labels written in brackets, `[Company]`, which a screen reader does not read out. |

**The default scheme is `light`, not `auto`**, because the widget sits on your page and only you
know that page's scheme. A light admin screen on a machine in dark mode would otherwise get a dark
panel on a white page. If your page follows the system, say `auto`.

Each theme is three seeds, `--ag-ui-bg`, `--ag-ui-fg` and `--ag-ui-accent`, each declared with
`light-dark()` so the scheme word picks the half. Every other colour is mixed from them with
`color-mix(in oklch, ...)` -- hover, borders, the secondary text inks, washes, the user's turn (the
accent at 12% over the background) -- and every derived value still reads its own public token
first, so each stays an override point. The tokens the themes add:

- **Inks and lines:** `--ag-ui-ink-2`, `--ag-ui-ink-3`, `--ag-ui-line`, `--ag-ui-line-strong`.
- **Surfaces:** `--ag-ui-wash`, `--ag-ui-accent-ink`, `--ag-ui-tint`, `--ag-ui-tint-2`.
- **Type:** `--ag-ui-text-xs`, `--ag-ui-text-sm`, `--ag-ui-text-md`, `--ag-ui-text-lg`,
  `--ag-ui-leading`, `--ag-ui-serif`.
- **Frame:** `--ag-ui-frame-radius`, `--ag-ui-frame-shadow`. These are what a theme sets for the
  frame; `--ag-ui-panel-radius` and `--ag-ui-shadow` stay the final say, and are what a docked
  placement squares or flattens. The header's *More* menu, the `/` and `@` menus and the list of
  checkpoints cast the same shadow, in every placement, so `--ag-ui-shadow: none` flattens them too;
  their border stays.
- **Charts:** `--ag-ui-chart-1` to `--ag-ui-chart-6`. A host's value beats the theme's.
- **Status marks:** `--ag-ui-ico-check`, `--ag-ui-ico-error`, `--ag-ui-ico-declined`, `--ag-ui-ico-interrupted`
  (not finished, in every theme), mask images drawn in the state's colour, and `--ag-ui-ico-chevron`, the step group's disclosure chevron.
- **Form fields:** `--ag-ui-input-bg`, the fill of the approval form's, the editors' and the
  connectors' fields (the panel's background unset), and `--ag-ui-select-chevron`, the colour of
  the chevron every select draws (the field's text colour unset).
- **Focus:** `--ag-ui-ring`, the step group head's focus outline. Unset, it is two parts accent
  to three parts ink (`--ag-ui-fg`), which holds 3:1 against the panel for any accent.

The font is part of the theme: Quiet, Soft and Ledger set their own stack (Inter, then the system
UI font), and Classic inherits the page's font as the component always did. To take the page's font
under any theme, set `--ag-ui-font` to the page's family, or to the page's own font token:

```css
ag-ui-chat { --ag-ui-font: var(--body-font); }   /* or the family itself */
```

`--ag-ui-font: inherit` does not do this. A CSS-wide keyword in a custom property applies to the
custom property itself, so it takes the `--ag-ui-font` of the parent, which nothing sets, and the
theme's stack wins.

### Text on the accent

`--ag-ui-on-accent`, unless you set it, is picked from the accent's own luminance: white on an
accent darker than WCAG relative luminance 0.179, black on a lighter one, which is the better of
the two on every colour (never under 4.58:1). It is computed with relative colour syntax with
channel arithmetic, behind `@supports` for that exact expression: Chrome 119, Firefox 128, Safari
18.

**The fallback.** Two browsers at or above the floor cannot compute it: Firefox 120 to 127, which
lack relative colour syntax, and Safari 17.5 and 17.6, which shipped an earlier draft that rejects
this expression. They keep a fixed colour per theme instead:

| Theme | Without relative colour syntax |
| --- | --- |
| `quiet`, `soft`, `ledger` | the scheme's: white in the light scheme, near-black (`#111111`) in the dark one |
| `classic`, `code` | white in both schemes, the colour they always drew |

On every built-in accent but code's the fixed colour is on the same side as the computed one, so
those browsers see the same contrast. On code's green the computed pick is black (8.3:1) and the
fallback white (2.5:1), as it always was. What they miss is the correction for a host's accent: a
mid-tone brand accent can fall under 4.5:1 there, under any theme. If you support those browsers
and set a mid-tone accent, set `--ag-ui-on-accent` yourself. There is no script path.

### Text on the danger colour

`--ag-ui-on-danger` is the text on a filled danger button, such as the *Delete* that confirms. Unset,
it is white in the light scheme and near-black (`#111111`) in the dark one, whose danger colour is a
light red. Once you set `--ag-ui-danger` it is
white in both schemes, so set `--ag-ui-on-danger` too when your danger colour is a light one. The
count on an unread badge (`--ag-ui-badge-fg`) follows the same rule, and is white once you set
`--ag-ui-badge-bg`. The filled button that confirms in the Skills, Routines and Connectors editors is
the exception: its text is white or black by the luminance of your danger colour, as on the accent.
Firefox 120 to 127 and Safari 17.5 and 17.6 cannot compute that either and take the scheme's colour,
white in light and near-black in dark, so set `--ag-ui-on-danger` yourself if you support them.

All of this needs a plain colour, and so does the accent. When `--ag-ui-accent`, `--ag-ui-danger` or
`--ag-ui-badge-bg` is a gradient, no text colour can be worked out from it and the text takes the
colour of what is around it, so set `--ag-ui-on-accent`, `--ag-ui-on-danger` or `--ag-ui-badge-fg` as
well.

### The accent and the status colours as text

The component also writes in the accent, the danger and the success colour: a link, *New chat* (under the default
theme only), *View raw*, *Delete*, a failed file, a status word or its mark. A brand's colour is often too pale for that on a light
panel, or too deep on a dark one. So when you set `--ag-ui-accent`, `--ag-ui-danger` or
`--ag-ui-success`, the text takes a shade made from your colour, darker on a light panel and lighter on a
dark one, that holds 4.5:1 on the panel and on a row under the pointer.

- **It covers every element**: `<ag-ui-chat>` and the A2UI surfaces in it, `<ag-ui-answer>`, `<ag-ui-threads>`,
  `<ag-ui-inbox>`, `<ag-ui-widget>`, `<ag-ui-widgets>` and the standalone skills, routines, connectors and named agents editors.
- **A colour at or below a WCAG relative luminance of 0.135 on a light panel, or at or above 0.33 on a dark
  one, is drawn exactly as you gave it.** Any other takes a shade. The limits leave room for a row under the
  pointer, so that takes in some colours that already read, which are drawn slightly darker or lighter:
  `#2563eb` and `#6b6b6b` on white, `#6c8cff` on a dark panel.
- **It is made for a panel that is nearly white or nearly black, and for sRGB colours.** On a mid-tone panel
  (`#444444`, `#d0d0d0`) it reads better than your colour but can stay under 4.5:1, and a wide-gamut colour
  can fall just short of it.
- **A fill keeps the colour itself**, and `--ag-ui-on-accent` and `--ag-ui-on-danger` the text on it.
- **The panel is told from its text**, `--ag-ui-fg`, not from the scheme word, so a dark panel made of your
  own colours gets the lighter shade. Its text has to be light for that: under a mid-grey such as `#808080`
  the panel is taken for a light one.
- **`--ag-ui-accent-ink`, `--ag-ui-tool-fg` and `--ag-ui-muted` are drawn as you give them.** Unset, the
  first two follow the shade: the ink is 82% of it, and in `classic` and `code` a tool's name is the shade.
- To give one place another colour, style its [part](#parts-and-slots), which outranks all of this.

It is computed with relative colour syntax, so the browsers without it (see [the fallback](#text-on-the-accent))
draw your colour as text the way you gave it.

`classic dark` and `code` each write and fill with one light red, `#f87171` and `#ff7b72`, with dark text
on the fill. `classic dark` writes its indigo as `#a5a0ff`.

`classic` draws the light header and the launcher in the accent, so their text is picked from it, white or
black, as on a filled button. If you set `--ag-ui-header-bg` or `--ag-ui-launcher-bg`, the text on it stays
white until you set `--ag-ui-header-fg` or `--ag-ui-launcher-fg`. This needs a style query as well (Chrome
111, Safari 18, Firefox 151); without one the text is white.

### Keeping a brand accent on the header

Quiet draws the header, the launcher and the tool names in the panel's own colours, so a host that
sets only `--ag-ui-accent` gets a neutral header. To put the accent back without leaving Quiet, set
the surfaces to the accent and the text on them to a colour that reads on it. The same recipe holds
under every other theme:

```css
ag-ui-chat {
  --ag-ui-header-bg: #3d5afe;
  --ag-ui-header-fg: #ffffff;
  --ag-ui-launcher-bg: #3d5afe;
  --ag-ui-launcher-fg: #ffffff;
  --ag-ui-tool-fg: #3d5afe;
}
```

- **The header buttons follow `--ag-ui-header-fg`, under every theme.** Unset, each theme draws
  them its own way at 0.85 opacity: Quiet, Soft and Ledger in their third ink, Classic and Code in
  the header text, each on its own hover square. Once you set the header text they draw in it at
  full opacity, and the hover square is the opposite of that text at about a fifth (a darker square
  under white text, a lighter one under dark text), so a hovered button reads at least what your
  header pair reads. A theme word of your own starts from Quiet, so it holds there too. No
  `::part(header-button)` rule is needed. The opposite is computed with relative
  colour syntax; the browsers without it (see the fallback above) mix the square from the text
  itself, which on a mid-tone header can take the hovered glyph under your pair (white on
  `#3d5afe`: 3.75:1).
- **`--ag-ui-header-btn-hover` sets the hover square outright** under every theme, whether or not
  the header text is set, and is drawn exactly as given. For a square that lightens under white
  text instead, at the cost of contrast on a mid-tone header:

  ```css
  ag-ui-chat { --ag-ui-header-btn-hover: color-mix(in srgb, #ffffff 18%, transparent); }
  ```
- **A full-panel view's bar is on the panel, so its buttons do not follow the header.** The back
  and add buttons of the Skills, Routines, Connectors and Agents panels carry `header-button` too, but in
  the chat they draw in `--ag-ui-fg` on a `--ag-ui-hover` square, whatever `--ag-ui-header-fg`
  and `--ag-ui-header-btn-hover` say. A `::part(header-button)` rule reaches them as well; to
  style them apart, use `back-button`, `new-skill-button`, `new-routine-button`,
  `new-connector-button` or `new-named-agent-button`.
- **`--ag-ui-tool-fg` colours every tool call**, in a step group as well as in the card displays.
  Unset, a grouped call is drawn in the second ink (`--ag-ui-ink-2`) under every theme.
- Pick the pair yourself: `--ag-ui-header-fg` is not derived from the header colour the way
  `--ag-ui-on-accent` is from the accent.

### Forced colours

A reader's high-contrast mode, such as Windows contrast themes, replaces a page's colours with the
reader's own and drops its shadows. Under it (`forced-colors: active`) every element of this package,
in every theme, says with the reader's system colours what it otherwise says with yours:

- **What is chosen, and the main button**, is `HighlightText` on `Highlight`: a day of a routine, *Ask* or
  *Always allow*, a chip of an A2UI surface, a pressed thumb, a pinned widget's *Pin*, *Approve*, *Save*,
  *Resume*, an unread count (the inbox's, and the launcher's, the collapsed bar's and the sheet strip's badge),
  the open conversation in the history drawer, the active row of the `/` and mentions menus. A main button that is disabled keeps the reader's own grey.
- **A button under the pointer** is that pair turned round.
- **The inbox's badge button and the *Delete* that confirms in the history drawer** have a line. A label, such as a
  skill's scope or a tool's *New*, has none, and neither has a file's chip in the default theme.
- **The dots of an awaited answer** are in `CanvasText`. An upload's progress is in `Highlight`, on a track
  with a line in `CanvasText`.
- **The running mark** of the collapsed bar and the sheet's strip is in `CanvasText`, and so is the mark of
  a collapsed chat that waits for you.
- **A chart's legend** is the one exception: each swatch keeps its series' colour, your
  `--ag-ui-chart-*` tokens included, as its line, bar or point does.
- **A question an editor asks**, such as the one before a connector is removed, has a line around it.
- **The mark of a tool call, and of a folded group of them**, is in `CanvasText`: its icon, the dot of one that
  waits for you, the chevron. A spinner, there and wherever else one turns, keeps the gap that tells it from a ring.
- **A conversation's mark** keeps its shape, a ring or a dot. *Running* and *unread* are in `Highlight`,
  *waiting* and *failed* in `CanvasText`.

There is nothing to set. Your tokens and your `::part()` rules still give these places their sizes, corners
and spacing, but not their colours: the pair is `!important`, since a fill of yours under the reader's text
could not be read. What the open conversation and an active row hold takes the row's colours too. That is so
with `forced-color-adjust: none` on the element too. A mark, a label, the inbox's badge button and every other
place take a system colour from a `::part()` rule of yours:

```css
@media (forced-colors: active) {
  ag-ui-threads::part(mark-waiting) { border-color: LinkText; }
}
```

### Overriding a theme, lightest layer first

Four layers, each documented and each lighter than the next. Reach for the first one that does
the job.

#### (a) Tokens

Any `--ag-ui-*` token, on the element or any ancestor, as above. Per theme, from your own CSS:

```css
body { --ag-ui-accent: #0f766e; }          /* accent only: the rest follows */
ag-ui-chat[theme~="soft"] { --ag-ui-accent: #c2410c; --ag-ui-frame-radius: 12px; }
```

A page rule always beats the theme's own value, because the theme only ever sets the private
alias behind the public token.

#### (b) Parts

`::part()` reaches the structural elements, as listed in [Parts and slots](#parts-and-slots):

```css
ag-ui-chat::part(header) { background: linear-gradient(#f2f7f6, transparent); }
```

#### (c) A theme of your own

Name it, and style the name. An unknown word adds no built-in rules, so it starts from Quiet (or
from the built-in theme beside it):

```html
<ag-ui-chat theme="acme dark"></ag-ui-chat>
```

```css
ag-ui-chat[theme~="acme"] {
  --ag-ui-bg: light-dark(#fbfaf7, #10161c);
  --ag-ui-fg: light-dark(#14212b, #e4ebf0);
  --ag-ui-accent: light-dark(#0b5cad, #6cb2ff);
  --ag-ui-frame-radius: 4px;
}
```

Use `light-dark()` in the seeds and the scheme word, and the theme toggle, work for your theme
too.

#### (d) `extraStyles`: the last mile

> **Unstable.** `extraStyles` reaches the class names inside the shadow root, and those are not a
> public API: they may change in any minor release. Layers (a) to (c) are the supported ones; use
> this for what they cannot reach, and expect to revisit it on upgrade.

```ts
const sheet = new CSSStyleSheet();
sheet.replaceSync(`.message--assistant { padding: 10px 12px; border-radius: 10px; }`);
chat.extraStyles = [sheet];
```

- `extraStyles: readonly CSSStyleSheet[]`, per element, default `[]`. Two elements can carry
  different sheets.
- Adopted after the built-in sheet, so a rule of equal specificity wins.
- Setting it re-adopts at once. The array is copied, so changing the one you passed does nothing
  until you set it again; changing a sheet's rules does apply, since the sheet itself is shared.
- Constructed sheets are not subject to `style-src`, so this works under the same strict CSP as
  the built-in sheet. There is no string form and no `<style>` injection.

## Small viewports

At **600px wide and below** (the [breakpoint](#the-breakpoint), which you can move)
every placement but `embedded` becomes one full-bleed
shape: edge to edge, no radius, no shadow, no resize grips. A phone is not an
eighth placement — it is an override that collapses the others onto one of them.
The host picked a placement for the desktop it was designing, and a 380x560
panel with a 24px margin is not a smaller version of that decision, it is most
of the screen with a frame drawn round it.

`embedded` is left alone deliberately: it sits in a box you sized and placed, and
only you know whether that column should become the whole screen.

The [greeting layout](#the-greeting-on-an-empty-page) changes shape here too, and
it is the one part of this that `embedded` gets as well, because it moves nothing
about the box you placed: an empty conversation keeps its composer at the foot of
the panel, with the starters against it and the greeting over the space above
them, instead of centring all three together.

The corner placements still rest at their launcher, so a full-bleed panel is
something the user opens rather than something they are given.

**To keep your desktop layout at every width**, set `data-small-viewport="off"`.
To show a [bottom sheet](#bottom-sheet) instead of the full-bleed panel, set
`data-small-viewport="sheet"`.

### The breakpoint

`data-small-viewport-breakpoint` is the width, in CSS px, at and below which all of
this applies. The default is 600.

```html
<ag-ui-chat endpoint="/agent/" data-small-viewport-breakpoint="720"></ag-ui-chat>
```

It takes a positive whole number; anything else logs a console error and uses 600. It
is live, and the maximize control follows it too.

While the width is at or below the breakpoint the element stamps `data-narrow` on
itself, so your own rules can use the same cut without repeating the number. It says
only how wide the screen is: it is there under `data-small-viewport="off"` too.

```css
ag-ui-chat:not([data-narrow]) ~ main { margin-right: 420px; }
```

**A size or inset token set at every width restates the phone shape too.** The phone
block reads `--ag-ui-inset`, `--ag-ui-width`, `--ag-ui-height` and `--ag-ui-max-height`
before it falls back to the full-bleed values, so a host rule such as the one below keeps
its 420x640 panel with a 24px margin on a phone, and the panel runs off the screen's left
edge. Scope the desktop sizes to `:not([data-narrow])` and the phone shape needs nothing:

```css
/* Wrong on a phone: the tokens apply at every width. */
ag-ui-chat {
  --ag-ui-inset: auto 24px 24px auto;
  --ag-ui-width: 420px;
  --ag-ui-height: 640px;
  --ag-ui-max-height: 80vh;
}

/* Right: desktop only. On a phone the panel is full-bleed with no reset. */
ag-ui-chat:not([data-narrow]) {
  --ag-ui-inset: auto 24px 24px auto;
  --ag-ui-width: 420px;
  --ag-ui-height: 640px;
  --ag-ui-max-height: 80vh;
}
```

Setting the tokens at every width stays right for a host that wants a non-full-bleed phone
panel of its own design. The size a user dragged is a separate matter; see
[Sizes, keyboard, and parts](header-and-panel.md#sizes-keyboard-and-parts) for its precedence.

The breakpoint is a width rather than a pointer test, and that is on purpose: a
touch laptop is coarse-pointered and wide, a narrow desktop window is
fine-pointered and small. Width decides the layout; the pointer decides which
controls make sense.

### Bottom sheet

`data-small-viewport="sheet"` shows the panel on a narrow screen as a sheet that rises
from the bottom edge, with a handle to resize it. It is opt-in, and it covers the same
placements as the full-bleed shape: `floating`, `bottom-left`, `sidebar`, `side` and
the default. `embedded` and `page` are left as they are, and so is every placement
above the [breakpoint](#the-breakpoint).

```html
<ag-ui-chat endpoint="/agent/" data-small-viewport="sheet" data-sheet-detents="0.5 1"></ag-ui-chat>
```

#### Detents

A detent is a height the sheet rests at. `data-sheet-detents` lists them as fractions
above 0 and up to 1, separated by spaces or commas, in any order. The default is
`0.6 1`, which an invalid value falls back to. It is live.

A fraction is of the screen height less the safe-area insets and the
[top gap](#sheet-tokens). The on-screen keyboard does not change what it is a fraction of.

The sheet opens at the lowest detent. The user moves it by:

- **dragging** the handle or the header. On release it settles on the nearest detent,
  and a quick flick moves it one detent in the direction of the flick;
- **dragging the message list down** once it is scrolled to the top. An upward drag
  always scrolls the list;
- **the keyboard**, with the handle focused: the up and down arrows step between
  detents, and Enter or Space cycles through them.

#### Closing

The header's close button closes the sheet: it collapses the panel, to whatever
`collapse-to` says, and fires `ag-ui-toggle`. The sheet also closes on Esc (see
[the order it works in](header-and-panel.md#esc-in-the-bottom-sheet)), on a swipe down
that is let go past the midpoint between closed and the lowest detent, or flicked down
past the lowest detent, and on a tap on the backdrop.

`data-sheet-dismissible="false"` turns off the last two: a swipe snaps back to the
lowest detent and a tap on the backdrop does nothing. Esc and the close button still
close the sheet.

#### The peek strip

With `collapse-to="peek"`, closing the sheet does not swap it for the round launcher or
the bar: the sheet stays at the bottom edge as a strip, its collapsed state. The strip
shows what the [bar](header-and-panel.md#collapsing-to-a-bottom-bar) shows: the title,
the unread badge, a running mark while an interaction is in flight, "Waiting for you" in its place
while the chat [waits for the person](header-and-panel.md#a-collapsed-chat-that-waits-for-you), and a history button.

```html
<ag-ui-chat endpoint="/agent/" data-small-viewport="sheet" collapse-to="peek"></ag-ui-chat>
```

- **Opening.** A tap on the strip, a swipe up from it, or the handle (a click, or the
  up arrow with it focused) opens the sheet at its lowest detent. Focus moves to the
  handle, never the composer, so opening from the strip does not raise the on-screen
  keyboard. The history button opens the sheet with the conversation list over it.
- **Closing onto it.** Everything that closes the sheet (the close button, Esc, a swipe
  down, a tap on the backdrop) leaves it on the strip, with focus on the strip's title.
  Under `data-sheet-dismissible="false"` a swipe and the backdrop still cannot close it,
  so only Esc and the close button reach the strip.
- **Events.** Reaching the strip fires `ag-ui-toggle` with `{ collapsed: true }`, and
  leaving it `{ collapsed: false }`, as the launcher does. The strip is not a detent and
  fires no `ag-ui-sheet-detent`.
- **The page.** While the sheet rests on the strip nothing is dimmed and the page above
  can be used. The strip stands on the bottom safe-area inset
  (`--ag-ui-viewport-inset-bottom`), above the home indicator; the page is not padded,
  so leave room under your own content if the strip would cover it.

`peek` takes effect only where the sheet does: with `data-small-viewport="sheet"`, at or
below the [breakpoint](#the-breakpoint). Everywhere else it falls back to the launcher
(or `sidebar`'s rail), and a width change across the breakpoint swaps the two.

#### Dimming

Every open detent dims the page by default. Dimmed means modal, as one state: the page
behind is dimmed by a backdrop, the panel carries `aria-modal`, Tab stays inside it, and
closing it returns focus to what had it before the sheet opened (the strip's title under
`peek`). The strip is never dimmed.

`data-sheet-undimmed` names the largest detent left undimmed. Every detent up to and
including it leaves the page undimmed and usable: no backdrop, no `aria-modal`, and the
page behind can be read, scrolled, tapped and tabbed to. The detents above it dim. Its
value must be one of `data-sheet-detents`; any other value is ignored, so every detent
dims. It is live.

```html
<!-- 0.6 leaves the page usable; 1 dims it. -->
<ag-ui-chat endpoint="/agent/" data-small-viewport="sheet" data-sheet-undimmed="0.6"></ag-ui-chat>
```

The trade-off: an undimmed detent lets the user watch and use the page while the agent's
visible actions on it run, such as scrolling an element into view and flashing it. A dimmed
one keeps the user's attention, and their taps, on the conversation. Before 0.34.0 only
the detent `1` dimmed; setting `data-sheet-undimmed` to your largest detent below `1`
restores that, `0.6` with the default detents.

While a drag crosses from an undimmed height to a dimmed detent, the backdrop's opacity
follows the sheet's height, so the dim fades in under the finger, and out toward the
strip or closed.

#### Fixed and sticky bars under the dim

The dim covers what the element covers, and no more. The backdrop is the panel's sibling in
the element's shadow root, `position: fixed` with `inset: 0`, at `z-index: -1` inside the
element's own stacking context, so it sits behind the panel and in front of everything the
element is in front of. It does not use the top layer (no `<dialog>`, no popover). The element
itself is `position: fixed` at `z-index: var(--ag-ui-z-index)`, `2147483000` by default.

So with the default, the dim covers the whole page except what the host has in the top layer:
an open modal `<dialog>` or a popover stays above it whatever the z-index. **It cannot cover
host content stacked above the element without a change on the host's side.** Two things put
content there:

- **A lower `--ag-ui-z-index`.** A host that sets one to keep the panel under its own header
  or nav keeps that bar bright above the dim at every dimmed detent, and a tap on it reaches
  the bar rather than the backdrop, so it does not close the sheet.
- **An ancestor that makes a stacking context** (a `z-index` on a positioned ancestor, a
  `transform`, `filter`, `opacity` below 1, `isolation: isolate`, `will-change`). The element
  then stacks at that ancestor's level, whatever its own z-index. A `transform`, `filter`,
  `will-change: transform` or `contain: paint` ancestor also becomes the box the fixed backdrop
  fills, so the dim covers only that box. Keep the element out of such an ancestor: a child of
  `<body>`, or of a wrapper that styles none of these.

To keep your fixed or sticky bars under the dim, lift the element while the dim shows. The
element carries `data-sheet-backdrop` from the moment any of the dim shows (a drag fading it
in, or a dimmed detent) until it has faded out, so the bars stay under it for the whole fade.
Lifting on `data-sheet-dimmed` instead drops the element the moment the sheet stops dimming,
and the bars pop bright above a dim that is still fading:

```css
ag-ui-chat {
  --ag-ui-z-index: 5; /* under the page's own bars the rest of the time */
}

ag-ui-chat[data-sheet-backdrop] {
  --ag-ui-z-index: 30; /* above every fixed or sticky bar while any of the dim shows */
}
```

The lifting rule has to win over the rule that lowered the z-index: if you lowered it with an
`id` or a longer selector (`#assistant { --ag-ui-z-index: 5 }`), add the attribute to that same
selector (`#assistant[data-sheet-backdrop]`), or the lower value holds and the bar stays
bright with no error.

The sheet's height already leaves `--ag-ui-viewport-inset-top` free, so a bar you reserve
there stays where it is: it is dimmed, not covered, and a tap on it closes the sheet like any
other tap on the dim. The demo's page does this with its phone bar (a sticky bar at
`z-index: 21` over an element at `5`).

#### The on-screen keyboard

The keyboard lifts the sheet so the composer stays above it. If the sheet is then
taller than the room left in the visual viewport, its top is clipped to that room
rather than pushed off the screen.

#### The `ag-ui-sheet-detent` event

`ag-ui-sheet-detent` (the `SHEET_DETENT_EVENT` constant, `detail` typed
`SheetDetentDetail`) carries `{ detent }`, the fraction the sheet rests at. It fires
each time the sheet opens, and each time it comes to rest at another detent. It does
not fire during a drag or when the sheet closes.

```js
chat.addEventListener("ag-ui-sheet-detent", (event) => {
  console.log(event.detail.detent); // 0.6, then 1 after a drag up
});
```

#### Styling hooks

While the sheet is open the element carries `data-sheet="partial"`, or
`data-sheet="full"` at the detent `1`, `data-sheet-dimmed` while the open sheet is
dimmed and modal, `data-sheet-backdrop` while any of the dim shows, through its fade-out,
and `data-sheet-dragging` while a drag is in progress. `data-sheet`
says how tall the sheet is, not whether it dims. While it rests on the
[peek strip](#the-peek-strip) the element carries `data-sheet-peek` instead of
`data-sheet`. The parts are `panel`, `sheet-handle`, `backdrop` and, on the strip,
`sheet-strip` (the row), `sheet-strip-title` (its open button, with the title),
`sheet-strip-badge` (the unread count), `sheet-strip-waiting` (the waiting mark and its words) and `sheet-strip-history` (the history button)
(see [Parts and slots](#parts-and-slots)).

#### Sheet tokens

| Token | What it sets |
| --- | --- |
| `--ag-ui-sheet-backdrop` | The colour of the backdrop behind the sheet at a dimmed detent. |
| `--ag-ui-sheet-top-gap` | The room left above the sheet at the detent `1`. Default `24px`, where the backdrop shows and a tap closes the sheet. |
| `--ag-ui-panel-radius` | The radius of the sheet's top corners. Default `16px` here. |

Set `--ag-ui-sheet-top-gap: 0` for a sheet that fills the screen at `1`. There is then
no backdrop to tap, so it closes by Esc, the close button or a swipe.

## The conversation list

The chat-history list slides over the transcript at every width and under every
placement, a full page included. Opening it moves nothing underneath: the
conversation, the centred greeting and the composer are exactly where they were.
While it is open it is a modal dialog: focus moves into it, Tab stays inside it,
and Escape, its close control or a click on the backdrop beside it closes it and
returns focus to where it was. `openThreads()` and `closeThreads()` do the same
from your own chrome.

The list also grows a filter once there are eight or more conversations in it
— above that a search box is worth having, below it it is a control asking to be
used on a list you can already read in one glance. It matches the title **and**
the preview, because the title is often the model's one-line summary and the
phrase you remember is as likely to be inside the conversation as on it, and it
filters what the drawer already holds rather than going back to the server for a
list that is already in memory. `data-threads-search="always"` shows it over any
list and `"never"` hides it, for a host whose lists are always short or always long.

The rows are grouped by when they were last active: **Today**, **Previous 7 days**
and **Older**, counted from local midnight. A group with no rows is not drawn,
and a list that falls in one group draws no heading at all. A conversation with no
readable date goes under Older. A filtered list keeps its groups. The headings
are not in the Tab order, are styled as `::part(drawer-group-label)`, and take
their text from the `threadsToday`, `threadsPreviousWeek` and `threadsOlder`
strings. Every drawer has them: the slide-over, the bar's popover and the popover
beside your own button.

`--ag-ui-drawer-backdrop` is the colour that dims the chat behind the list, `rgba(20, 20, 50, 0.32)`
unset, in either scheme. An embedded chat dims nothing.

## Reserving the space your own chrome occupies

A fixed placement covers the viewport it is given, and it does not know about
your sticky header. Tell it which edges are already spent and every placement
does its own arithmetic:

```css
ag-ui-chat {
  --ag-ui-viewport-inset-top: 64px;    /* your nav bar */
}
```

`page` and `full` inset by all four edges; `sidebar` and `side` by three, leaving
the docked edge free; `floating` adds them to its own margins.
**The heights follow on their own** — that is the point of these rather than
restating `--ag-ui-inset` per placement, which leaves you to keep
`--ag-ui-height` and `--ag-ui-max-height` in step by hand and overflows the panel
off the bottom of the screen the one time you forget.

Four longhands rather than one shorthand because a custom property is a token
stream and CSS cannot index one; the height arithmetic needs the vertical pair on
its own. Any CSS length works — `px`, `rem`, `env(safe-area-inset-*)`, or a
`calc()` combining them; the widget reads the resolved value rather than the text
you wrote, so the number it clamps against is the one the stylesheet uses:

```css
ag-ui-chat {
  --ag-ui-viewport-inset-top: env(safe-area-inset-top);
  --ag-ui-viewport-inset-bottom: env(safe-area-inset-bottom);
}
```

If your chrome changes height — a bar that wraps at narrow widths — measure it
and publish the value, since no CSS length tracks it:

```js
new ResizeObserver(() => {
  document.documentElement.style.setProperty("--bar-h", `${bar.offsetHeight}px`);
}).observe(bar);
```

```css
ag-ui-chat { --ag-ui-viewport-inset-top: var(--bar-h, 0px); }
```

`--ag-ui-edge-gutter` (default `24px`) is the gap a resting `floating` panel
keeps between itself and that box. The size cap subtracts the same one, so a
panel grown to its limit reaches the far edge of the usable box and no further —
set it to `0` for a panel flush against the corner.

`--ag-ui-anchor-gap` (default `8px`) is the gap between the panel and the button
it rises from under `collapse-to="none"`; see [Collapsing to a bottom
bar](header-and-panel.md#collapsing-to-a-bottom-bar).

`--ag-ui-keyboard-inset` overrides the lift an on-screen keyboard earns. The
widget measures the hidden band and publishes it as
`--ag-ui-visual-viewport-inset-bottom`; state this one instead to outrank that
measurement, or set it to `0px` to opt out of the lift entirely.

`--ag-ui-keyboard-inset-top` does the same at the top. To show a field a
keyboard would cover, a mobile browser pans the visible area down the page, and
a panel anchored to the screen (`page`, `full`, `side`, `sidebar`, and at phone
width the corner placements too) moves down with it. An `embedded` panel renders
in your own box rather than against the screen, so it does not move at any width.
The widget publishes the pan as `--ag-ui-visual-viewport-inset-top`, and the
panel moves by as much of it as goes past your `--ag-ui-viewport-inset-top`,
since the pan scrolls a reserved bar away with the page. State
`--ag-ui-keyboard-inset-top` to outrank that distance, or `0px` to keep the
panel below your reserved top.

`--ag-ui-viewport-height` and `--ag-ui-viewport-width` state the usable box
outright, for the case where no viewport-percentage length describes it. An
on-screen keyboard is the one that matters: it changes neither `vh` nor `dvh` nor
`svh` on any current mobile browser, so a full-bleed panel has to be told the
visual viewport's height rather than deriving it. The widget does that itself;
where it has nothing to report, the panel falls back to `100dvh` rather than
`100vh`, because iOS Safari resolves `vh` to the screen with its bars collapsed
and a panel sized from it runs under them.

Marks are variables too, so one vocabulary covers a re-theme rather than
leaving half the transcript in the built-in set: `--ag-ui-tool-icon-done` /
`-error` / `-declined` for tool status, and `--ag-ui-disclosure-collapsed` /
`--ag-ui-disclosure-expanded` for every expandable row. On a right-to-left
page the built-in collapsed mark points left; a mark of your own is drawn as
given, so give one that points left there.

```css
ag-ui-chat {
  --ag-ui-disclosure-collapsed: "+";
  --ag-ui-disclosure-expanded: "-";
}
```

## Where to put the variables

There is one vocabulary — the `--ag-ui-*` names above — and it works from any ancestor. What
differs is only *which* declaration wins, and that is ordinary CSS inheritance:

```css
/* A whole page or design-system scope. */
:root { --ag-ui-accent: var(--brand-600); --ag-ui-radius: 4px; }

/* One region — the widget picks this up through the wrapper. */
aside.support-dock { --ag-ui-accent: #0f766e; }

/* One widget. Beats both of the above, because it targets the element. */
ag-ui-chat#support { --ag-ui-accent: #b91c1c; }

/* Set at runtime with el.style.setProperty(...) — an inline style beats all of the above. */
```

Two that do not work:

```css
/* ::part() reaches structural elements, not variables — a custom property set
   here applies to that part's own subtree, not to the whole shell. */
ag-ui-chat::part(panel) { --ag-ui-accent: #b91c1c; }

/* The internal --_* aliases are private and unversioned; they are renamed
   without notice. Always set the public --ag-ui-* name. */
ag-ui-chat { --_accent: #b91c1c; }
```

The preset attributes below sit *underneath* anything you declare: a `theme="dark"` widget still
honours an explicit `--ag-ui-bg` from your CSS, so you can adopt a preset and correct one token
rather than re-declaring the whole palette.

`--ag-ui-accent` reaches further than the widget: it also colours the rings the DOM driver draws
on **your** page. Each primitive reads it from the computed style of the element it is about to
touch, so setting it on `:root` (or on any ancestor of the elements the agent drives) themes the
highlights too. Without it they fall back to the package indigo.

For the common cases there are three CSS-reactive **preset attributes** (no JS API), so you don't
have to hand-tune the variables:

- `theme` — a theme name and a scheme; see [Themes](#themes).
- `density` — `comfortable` (default) / `compact`.
- `placement` — `floating` (default) / `sidebar` / `page` / `embedded`. `embedded` drops the
  fixed positioning and z-index so the widget sits in normal document flow; `page` is a
  full-screen [centred reading column](#page-placement) for a route of its own.

  Four, because those are the four shapes that differ structurally: a corner panel, a docked
  rail, a surface that owns the screen, and a thing in your layout. Three older values --
  `bottom-left`, `side` and `full` -- still parse and still work, and are no longer documented:
  each is a variant of one of the four rather than a shape of its own. `full` is `page` with
  `--ag-ui-content-max-width: none`, `bottom-left` is `floating` with a different
  `--ag-ui-inset`, and `side` is `sidebar` that collapses to the floating launcher instead of
  an edge rail. Nothing warns and nothing breaks; there is simply less to choose between.

**`embedded` fills the box your page gives it, so give it one.** It is the placement app-shell
layouts reach for, and a grid or flex item defaults to `min-height: auto` — which lets a growing
transcript push the composer off the bottom of the window instead of scrolling inside the panel. The
fix belongs to the containing element, not to the widget:

```css
.assistant-pane { min-height: 0; overflow: hidden; }   /* the box the element is given */
```

```html
<ag-ui-chat endpoint="/agent/" theme="dark" density="compact" placement="sidebar"></ag-ui-chat>
```

See [`src/ui/shell/token_styles.ts`](https://github.com/Artui/agents-web-components/blob/main/src/ui/shell/token_styles.ts) for the full variable list and
[`src/ui/placement/`](https://github.com/Artui/agents-web-components/tree/main/src/ui/placement/) for the placement presets. The
[`demo/`](https://github.com/Artui/agents-web-components/tree/main/demo/) (`make demo`) has a scenario for each: placements, themes and tokens, answers and
reasoning, tool display, and the rest, each switched live on its own page.

The demo server binds every interface and prints the addresses this machine can be reached on, so you can open the demo on a phone — which is the only way to see the small-viewport layout with a real on-screen keyboard rather than a resized desktop window. `HOST=127.0.0.1` keeps it to this machine.

## Parts and slots

For styling beyond the `--ag-ui-*` variables, every structural element exposes a `part` so you can
reach it from outside the Shadow DOM with `::part()` — no shadow piercing. The part names are
**public API** (additions are non-breaking; renames are breaking):

```css
ag-ui-chat::part(panel)   { border-radius: 0; }
ag-ui-chat::part(header)  { background: #111; }
ag-ui-chat::part(send)    { text-transform: uppercase; }
ag-ui-chat::part(tool-card) { font-family: var(--my-mono); }
ag-ui-chat::part(confirm-args-raw) { max-height: 80px; } /* the exact text alone, not the list */
```

**A state is a part name too.** `::part()` cannot be followed by an attribute selector, so
`::part(place)[data-excluded]` matches nothing: the `data-*` attributes on a part are for scripts and
tests. While a state you may want to style lasts, the element has a second name beside its own, such as
`place place-withheld`, and loses it when the state ends:

```css
ag-ui-chat::part(child-session-link) { color: navy; }
ag-ui-chat::part(child-session-link-waiting) { color: crimson; } /* after the rule above */
ag-ui-chat::part(mention-item skill-item-active) { background: #eef; } /* both names at once */
```

Your rule on the plain name also beats the component's own colour for the state: with the first line
alone, a child that waits on a person is navy too. Two `::part()` rules weigh the same, so the later one
wins: write the rule for the state after the one for the plain name.

A withheld place's label and detail keep their own muted colour, so a colour on `place-withheld` does not
reach them: use `place-label` and `place-detail`, whose rules hold while the place is shared too.

An attribute on the element itself is within reach, as it is in your page: while a run is in flight,
the Send button, which is then Stop, is `ag-ui-chat[data-running]::part(send)`.

Every part, by the feature it belongs to. Spelled out rather than abbreviated: the list used to
read `tool-card` *plus* `-icon` / `-name`, which is compact and is also how an entire feature went
missing from it for two releases. A test reads this table and compares it with the parts the
component sets, so a new one cannot ship undocumented.

| Feature | Parts |
| --- | --- |
| Shell | `panel`, `header`, `heading` (the title and the subtitle under it), `title`, `subtitle` (around the `subtitle` slot), `icon`, `header-controls`, `messages`, `empty`, `greeting`, `pending`, `pending-quiet` (the "Still working" line beside the dots), `stopped`, `usage-line`, `jump-latest`, and one per resize grip: `resize-handle` plus `resize-handle-top`, `resize-handle-bottom`, `resize-handle-left`, `resize-handle-right`, `resize-handle-top-left`, `resize-handle-top-right`, `resize-handle-bottom-left`, `resize-handle-bottom-right` |
| Header buttons | `header-button` on each, plus `skills-button` (with `data-skill-editor-button`), `routines-button` (with `data-routines-url`), `connectors-button` (with `data-connectors-url`; in the More menu unless `data-connectors-button`), `named-agents-button` (in the menu, with `data-named-agents-url`), `history-button`, `checkpoints-button`, `new-button`, `maximize-button`, `collapse-button`, `theme-toggle` (its mark's holder is `theme-icon`), `more-button` (only while its menu holds something), `make-routine-button` (in the menu, with `data-routines-url` and a prompt on screen), `how-it-works-button` (in the menu, with `data-welcome`); `header-menu` on the [More menu](header-and-panel.md#the-header-row-and-its-more-menu) |
| [Bottom sheet](#bottom-sheet) | `sheet-handle` (the drag handle, the panel's first child, above the header), `backdrop` (behind the sheet at a dimmed detent), `sheet-strip`, `sheet-strip-title`, `sheet-strip-badge`, `sheet-strip-waiting`, `sheet-strip-waiting-mark` (the box around it), `sheet-strip-history` (the [peek strip](#the-peek-strip)) |
| Collapsed widget | `launcher`, `launcher-icon`, `launcher-badge`, `launcher-waiting` (while the chat [waits for you](header-and-panel.md#a-collapsed-chat-that-waits-for-you)) in `launcher-waiting-mark` (the box that places it), `rail-label`, `bar` (the [bottom bar](header-and-panel.md#collapsing-to-a-bottom-bar)'s wrapper, around the launcher), `bar-place` (the place beside the bar's title, plus `bar-place-withheld` while the user withholds it; its text carries `place-label` and `place-detail`), `bar-history` |
| Spinner | `spinner`, [beside a line that says what is under way and in a button that is working](#the-spinner), in the chat and in the elements beside it |
| Answers | `answer` (the per-turn group), `message` (plus `message-user`, `message-assistant`, and `message-failed` on the bubble of a failed run, whose icon is `message-failed-icon`), `code-copy` (the Copy button on a code block, plus `code-copy-copied` or `code-copy-failed` for a moment after a press), `enqueued-messages` and `enqueued-messages-note` (what a run took in mid-turn, and the caption of the user's lines in it), `mention` (each mention in a sent message, semibold), `model-file` (a [file the model made](server-pushed-ui.md#files-the-model-makes)) with `model-file-image`, `model-file-row`, `model-file-name`, `model-file-size` and `model-file-download`, `citations` (the collapsed sources list under an answer that cites them) and in it `citations-summary` (the line that opens it), `citations-list`, `citation` (one numbered entry), `citation-quote` (the cited words of the answer, plus `citation-quote-content` or, for a citation marker, `citation-quote-marker`), `citation-source`, `citation-title` (a link when the source has one, so `:any-link` matches it) and `citation-excerpt`, `answered-by-model` (the line naming the model a fallback answer came from), `avatar` (plus `avatar-user`, `avatar-assistant`; the copy of a slotted avatar before each message), `message-footer` (under a finished answer, after its action row, holding the two below), `answer-note` (the `data-answer-note` line) |
| Reasoning | `thoughts`, `thoughts-toggle`, `thoughts-body`, `thoughts-label` |
| [The welcome](welcome.md) | `welcome` (the card) or `welcome-message` (the ready-made message, which is a `message message-assistant` in an `answer` too), each plus `welcome-newcomer` for a new person, `welcome-mark` (the message's "Ready-made"), `welcome-hello`, `welcome-text`, `welcome-facts`, `welcome-fact`, `welcome-how` (the link to How this works) |
| [How this works](welcome.md#how-this-works) | `how-rows`, and for each feature `how-row`, `how-words` (the box around the next two), `how-name`, `how-text` and `how-open` (the button, or the link to your widgets); above them the welcome's `welcome-facts` and `welcome-fact` |
| Follow-up suggestions | `suggestions`, `suggestion-chip` |
| Message actions | `run-error-offer` (the new-conversation offer under a failed run), `run-error-continue` (**Continue** under a failed run that [Continue started](concepts.md#a-run-that-meets-the-round-limit)), `message-actions`, `message-action` (plus `message-action-retry`, `message-action-copy`, `message-action-up`, `message-action-down`, and `message-action-<id>` for each of the host's own `messageActions`), and the icon holder inside each: `message-action-icon` (plus `message-action-icon-retry`, `message-action-icon-copy`, `message-action-icon-up`, `message-action-icon-down`, `message-action-icon-<id>`); a host action without an icon holds `message-action-label` (plus `message-action-label-<id>`) instead |
| Queued messages | `queued`, `queued-label` (*Waiting to send*, ahead of the chips), `queued-chip` |
| A list that is being read, or could not be | `list-notice`, over the rows of the thread drawer and of the checkpoints panel. It holds the loading line with its `spinner`, or a `load-failure` as below. |
| A conversation that is loading, after 300 ms | `conversation-loading`, and `spinner` in it |
| A conversation or a list that could not be loaded | `load-failure`, `load-failure-text`, `load-failure-retry` (its button, which has `aria-busy="true"` while it loads) |
| Run notices | `run-notice` (plus `run-notice-interrupted`, `run-notice-attachment-pending`, `run-notice-compaction`, `run-notice-skill`, `run-notice-guide`, `run-notice-history-replaced`, `run-notice-chart-undrawable`, `run-notice-surface`, `run-notice-not-connected`, `run-notice-round-limit`, `run-notice-mcp-app`, `run-notice-model-file`), `run-notice-icon`, `run-notice-text`, `run-notice-undo`, `run-notice-continue` |
| Tool cards | `tool-card` (plus one status modifier: `tool-card-pending`, `tool-card-deferred`, `tool-card-held`, `tool-card-done`, `tool-card-error`, `tool-card-declined`, `tool-card-interrupted`, and `tool-card-preparing` beside `tool-card-pending` while the call's [arguments are written](tool-calls.md#while-a-call-is-being-written)), `tool-card-head`, `tool-card-icon` (plus the same modifier: `tool-card-icon-pending`, `tool-card-icon-deferred`, `tool-card-icon-held`, `tool-card-icon-done`, `tool-card-icon-error`, `tool-card-icon-declined`, `tool-card-icon-interrupted`, `tool-card-icon-preparing`), `tool-card-name`, `tool-card-status` (plus `tool-card-status-pending`, `tool-card-status-deferred`, `tool-card-status-held`, `tool-card-status-done`, `tool-card-status-error`, `tool-card-status-declined`, `tool-card-status-interrupted`, `tool-card-status-preparing`), `tool-card-decision`, `tool-card-answered-by`, `tool-card-stopping` (while a stopped run waits for the call's [page tool](concepts.md#stopping-a-run)), `tool-card-toggle`, `tool-card-body`, `tool-card-section` (plus `tool-card-args-section`, `tool-card-result-section`), `tool-card-section-head` (a region's heading row), `tool-card-section-label` (plus `tool-card-args-label`, `tool-card-result-label`), `tool-card-args` (plus `tool-card-args-formatted` while the list or what the host draws is shown, `tool-card-args-raw` while exact text is), `tool-card-result` (plus `tool-card-result-formatted`, `tool-card-result-raw`), `tool-card-raw-toggle` (View raw), `tool-card-fields`, `tool-card-field` (plus, in a titled row, the kind the server's catalog gives the value: `tool-card-field-kind-moment`, `tool-card-field-kind-duration`, or `tool-card-field-kind-<kind>` for a kind of the server's own), `tool-card-field-label`, `tool-card-field-value` (plus `tool-card-field-value-empty`, `tool-card-field-value-count`, `tool-card-field-value-json` and `tool-card-field-value-boolean` for a value of that kind) (the [readable list](tool-calls.md#readable-arguments-and-results)), `tool-card-field-group`, `tool-card-field-items`, `tool-card-field-item` (plus `tool-card-field-item-empty`, `tool-card-field-item-count` and `tool-card-field-item-boolean`), `tool-card-field-item-label` (its [nested values](tool-calls.md#nested-objects-and-lists)), `tool-card-rows`, `tool-card-row`, `tool-card-row-title` (a list result's [titled rows](tool-calls.md#a-list-result-drawn-as-titled-rows)), `tool-card-approval`, `tool-card-subagent`, `tool-card-repeat` |
| Tool-step group | `tool-group` (plus one state modifier: `tool-group-waiting`, `tool-group-held`, `tool-group-running`, `tool-group-done`, `tool-group-error`, `tool-group-interrupted`, `tool-group-declined`), `tool-group-head`, `tool-group-icon` (plus the same modifier: `tool-group-icon-waiting`, `tool-group-icon-held`, `tool-group-icon-running`, `tool-group-icon-done`, `tool-group-icon-error`, `tool-group-icon-interrupted`, `tool-group-icon-declined`), `tool-group-label`, `tool-group-meta`, `tool-group-list`, `tool-group-stop` (plus `tool-group-stop-sending` while its request is out; Stop beside the head while a sub-agent runs), `tool-group-stop-icon` (the mark it draws) and `tool-group-stop-error` (a refused one's words) |
| Delegated sub-agents | `subagent` (plus a name for each of [its states](tool-calls.md#style-a-sub-agents-states), as the parts in it have), `subagent-row`, `subagent-icon`, `subagent-status`, `subagent-steps`, `subagent-step`, `subagent-step-icon`, `subagent-step-name`, `subagent-controls`, `subagent-question`, `subagent-actions`, `subagent-steer`, `subagent-answer`, `subagent-cancel`, `subagent-stop`, `subagent-reply`, `subagent-reply-input`, `subagent-reply-send`, `subagent-control-error` |
| Child sessions | `child-session-link` (plus `child-session-link-waiting` while the child waits on a person), `parent-breadcrumb`, `parent-breadcrumb-link`, `child-report` (a child's report or question in its parent's transcript, plus `child-report-question` on a question and `child-report-failed` on the report of a child that failed), `child-report-body` (its drawn markdown), `child-report-toggle` (Show more or Show less under a long report), `child-report-link` |
| Arguments a card that asks leaves out | `arguments-not-shown` (the [line that says how many](tool-calls.md#arguments-a-card-leaves-out)), `arguments-not-shown-row` (the line and its View raw, on an approval, a confirmation and a widget's question), `approval-raw-toggle` (that View raw on an approval) |
| Client-side confirmation | `confirm`, `confirm-body`, `confirm-args` (plus `confirm-args-formatted` while the list or what the host draws is shown, `confirm-args-raw` while exact text is), `confirm-raw-toggle` (this card's View raw), `confirm-actions`, `confirm-button` (plus `confirm-confirm`, `confirm-cancel`, `confirm-always`); the arguments are the tool card's list, with its parts: `tool-card-raw-toggle` (every View raw), `tool-card-fields`, `tool-card-field`, `tool-card-field-label`, `tool-card-field-value`, `tool-card-field-group`, `tool-card-field-items`, `tool-card-field-item` and `tool-card-field-item-label`, with their `-empty`, `-count` and `-boolean` forms. The question an MCP App or a connector's view asks has the same parts, and `mcp-app-consent` |
| An MCP Apps view's consent card | the same parts as the confirmation card, with `mcp-app-consent` beside `confirm` on the card |
| An MCP Apps view | `mcp-app-stage` (the box around the view's frame; `::part(mcp-app-stage):popover-open` while it is fullscreen), `mcp-app-loading` (the box that says the view is loading, with `spinner` in it; 320px high, as the frame is at first) and `mcp-app-exit` (the button that leaves fullscreen). What the frame shows is the view's own document, which no part reaches |
| A connector's MCP Apps view | `mcp-app-provenance` (the line above its frame naming its connector) and, inside it, `mcp-app-refused` (the domains it was not allowed) |
| Server-side approval | `approval`, `approval-body`, `approval-actions`, `approval-button` (plus `approval-approve`, `approval-deny`), `approval-decision` (in their place once answered), `approval-edit`, `approval-args`, `approval-error`, `approval-modes`, `approval-mode` (plus `approval-mode-fields`, `approval-mode-json`), and under an argument projection `approval-fields`, `approval-field` (plus one name for the control it holds: `approval-field-kind-text`, `approval-field-kind-number`, `approval-field-kind-checkbox`, `approval-field-kind-select` or `approval-field-kind-date`), `approval-field-label`, `approval-field-input` (plus `approval-field-input-invalid` once Approve was refused for what it holds), and on a connector's call `connector-provenance`, `approval-always`, `approval-always-note`, `approval-always-asks`. Arguments drawn by your `formatToolPayload` are in `tool-card-args`, under `tool-card-raw-toggle` |
| Typed question | `question`, `question-body`, `question-options`, `question-choice`, `question-choice-text`, `question-radio`, `question-input`, `question-actions`, `question-button` |
| Composer | `composer`, `composer-surface`, `composer-tools`, `input`, `send` (Stop while a run is in flight: `ag-ui-chat[data-running]::part(send)`), `attach-button`, `voice-button` (plus `voice-button-recording` while it records and `voice-button-transcribing` while the clip is turned into text), `composer-counter` (the length counter beside Send, shown near `maxlength`, plus `composer-counter-over` while the text is longer than that) |
| Place chip | `place` (plus `place-withheld` while the user withholds the place), `place-icon`, `place-label`, `place-detail`, `place-toggle`, `place-toggle-icon` (the eye inside the toggle, plus `place-toggle-icon-shared` or `place-toggle-icon-withheld`) |
| [Saved widget chip](host-seams.md#what-the-chat-is-about-a-saved-widget) | `reference`, `reference-icon`, `reference-label`, `reference-include` (the list of what the agent looks at), `reference-remove` |
| Attachments | `attachment-tray`, `attachment-note` (the line under the tray that says why its files are not being sent), `attachment-chips` (the read-only chips on sent bubbles), and the shared chip parts `attachment-chip` (plus `attachment-chip-error` on a file that did not upload), `attachment-chip-icon`, `attachment-chip-name`, `attachment-chip-size` (plus `attachment-chip-size-error` while it says what went wrong), `attachment-chip-bar`, `attachment-chip-bar-fill`, `attachment-chip-retry`, `attachment-chip-remove` |
| Mentions | `mention` (a name in a sent message), and in [the menu](mentions.md) over the composer `mention-palette`, `mention-item`, `mention-item-label`, `mention-item-desc` and `mention-note` (the line for a search that is out, found nothing or failed). The first four are also `skill-palette`, `skill-item`, `skill-item-title` and `skill-item-desc`, so a rule for the `/` palette styles both; the row the keys are on is also `skill-item-active`, in this menu alone `::part(mention-item skill-item-active)` |
| Skills | `skill-chips`, `skill-chip`, `skill-palette`, `skill-item` (plus `skill-item-active` on the row the keys are on), `skill-item-title`, `skill-item-desc`, `skill-item-token`, `skill-hint` (the composer hint: a skill’s missing placeholders, a run continuation picked with nothing typed or while a run is in flight, the `composerTooLong` refusal of a message over `maxlength`, and a [voice recording](#voice-input) that came to nothing), `skill-manage` (the "Manage skills" row, also a `skill-item`) |
| Full-panel view | `panel-view`, `panel-view-bar`, `panel-view-title`, `panel-view-sub` (the count or the name beside the title), `panel-view-actions` (the box around the bar's add button), `panel-view-body`, `panel-view-footer`, `panel-view-status` (the line that says what a save did), and in its bar `back-button` |
| The editors, shared | `editor-button` (every button of the skill editor, the routines, the connectors and the named agents that reads a word, beside its own name below, except a row's main button, a routine's last run and the Ask and Always allow pair), and in the skill, routine and named agent forms and the connectors' add form `editor-label`, `editor-hint`, `editor-error`, and on each switch, a connector's tools included, `editor-switch` (its row), `editor-switch-label` and `editor-switch-input` (the checkbox, so `:checked` matches it). A tool's description is an `editor-hint` too. While a list loads there is `editor-loading` (the line that says so), and under a list that failed `editor-retry` (its *Try again*). A form that is being written, or each field of a skill that is being shared, is also `editor-held`: [While something is saved](editors.md#while-something-is-saved). A chat panel whose code could not be fetched, and an editor element whose chat could not read what the server offers, draw `editor-unavailable` (the line that says so) over the same button: [While a list loads](editors.md#while-a-list-loads-and-when-it-does-not) |
| Skill editor | `skill-rows`, `skill-row` (plus `skill-row-off` while the skill is off, and `skill-row-read-only` on one the person may not change), and in each row `skill-row-button` (the button that opens the skill), `skill-name`, `skill-scope` (whose skill it is, plus `skill-scope-personal`, `skill-scope-shared` or `skill-scope-<value>` for [a scope of your own](skills.md#whose-skill-it-is)), `skill-description`, `managed-mark` (who manages it, where the server says), `skill-meta` (Off, and who may use it); `skill-empty`, `skill-unavailable` (the list could not be read), `skill-form` and in it `skill-field-label`, `skill-field-hint`, `skill-field-error` (under the field it names), `skill-form-error` (above the fields), `skill-name-input`, `skill-description-input`, `skill-body-input` (each plus `skill-input-invalid` while the server refuses it), `skill-switch`, `skill-switch-label`, `skill-switch-hint`, `skill-switch-input`, `skill-form-notice` (the skill is reachable by no one); for [sharing](skills.md#sharing-a-skill-and-taking-it-back) the badge's `skill-scope` again, `skill-share` (Share or Stop sharing), `skill-share-unsaved` (the line that says to save first), `skill-share-question` and in it `skill-share-prompt`, `skill-share-who`, `skill-share-check`, `skill-share-agent`, `skill-share-agree`, `skill-share-cancel` and `skill-share-status` (while it is sent), and on a new skill `skill-create-scopes`, `skill-create-scope` and `skill-create-scope-input`; the buttons `skill-save`, `skill-cancel`, `skill-turn-on`, `skill-turn-off`, `skill-draft` (Draft one with the agent), `skill-write` (the empty state's own), and in the view's bar `new-skill-button`; for [a skill the person may not change](skills.md#a-skill-you-may-use-and-not-change) `skill-view-notice` and in it `managed-mark` again, `managed-reason` and `managed-link`, then `skill-view` with an `editor-label` and a `skill-view-text` for each of its texts, and the button `skill-copy` (Copy as my own) |
| Routines | `routine-rows`, `routine-row` (plus `routine-row-paused` while the routine is paused), and in each row `routine-row-button` (the button that opens the routine), `routine-name`, `routine-question` (the first line of its prompt), `routine-schedule`, `routine-meta` (the line around `routine-next`), `routine-next`, `routine-actions` (the box under the row's button) with `routine-last` (plus `routine-last-failed` when the last run failed) and `routine-buttons` (the box around the buttons); `routine-empty`, `routine-unavailable` (the list could not be read), `routine-toggle`, `routine-run`, `routine-delete` (with the server's `canDelete`), `routine-delete-question` and in it `routine-delete-prompt`, `routine-delete-kept`, `routine-delete-agree`, `routine-delete-cancel`, `routine-delete-status` (the delete on its way, or why it was refused, plus `routine-delete-status-failed` on a refusal), `make-routine`, `routine-form`, `routine-form-error` (a refusal about no one field), `routine-field-error` (one shown under its field), `routine-field-label`, `routine-field-hint`, `routine-kind` (the weekly or interval choice), `routine-day` (plus `routine-day-chosen` while the day is ticked), `routine-time` (the hour and minute group, its selects `routine-hour` and `routine-minute`), `routine-name-input`, `routine-prompt-input`, `routine-every-input`, `routine-timezone-input` (the last four plus `routine-input-invalid` while the server refuses what they hold), `routine-save`, `routine-cancel`, `routine-tools`, `routine-tool`, `routine-switch`, `routine-switch-input`, `routine-tool-name`, `routine-destructive`, `routine-grant-question` (what granting a destructive tool asks) and in it `routine-grant-prompt`, `routine-grant-agree`, `routine-grant-cancel`, and in the view's bar `new-routine-button` |
| Connectors | `connector-rows`, `connector-row` (plus `connector-row-off` while the connector is off), and in each row `connector-row-button` (the button that opens the connector), `connector-name`, `connector-host`, `connector-meta` (the line around the status), `connector-status` (plus one of `connector-status-connected`, `connector-status-attention` while it asks to connect or to review, `connector-status-refused`, `connector-status-unreachable` and `connector-status-team-missing`), `connector-state` (a read-only row's On or Off) and `connector-reason` (why the server was refused, or why the host says the connector may not be used, on the connector's screen too); `connector-empty`, `connector-unavailable` (the list could not be read), `connector-detail-status` (a read-only connector's On or Off with its sign-in, on its screen), `connector-action` (the row's Connect, Sign out, Review or Turn on, and Connect or Sign out on a connector's screen), the buttons `connector-add`, `connector-save`, `connector-cancel`, `connector-open-again`, `connector-remove`, `connector-toggle`, `connector-sign-out`, `connector-test`, `connector-turn-all-on`; `connector-sign-out-question` (what that Sign out asks where the credential is everyone's) with `connector-sign-out-prompt`, `connector-sign-out-note` and `connector-sign-out-agree`; `connector-remove-question` (what Remove asks) with `connector-remove-prompt`, `connector-remove-note` and `connector-remove-agree`; `connector-form` and in it `connector-field-label`, `connector-field-hint`, `connector-field-error` (under the field it names), `connector-form-error` (under the fields), `connector-preset-input`, `connector-name-input`, `connector-url-input` (`:read-only` matches it while a preset holds the URL), `connector-token-input` (the last three plus `connector-input-invalid` while the field is refused), and the shared-credential switch `connector-shared` with `connector-shared-label`, `connector-shared-hint` and `connector-shared-input`; `connector-notice`, `connector-url` (the server's address, on the waiting screen and a connector's), `connector-wait`, `connector-spinner`; `connector-tools-head` (the line above the tools) and in it `connector-count`, `connector-tools`, `connector-app-tools` (the tools only the connector's view calls) with `connector-app-tools-title` and `connector-app-tools-note`, `connector-tool` (plus `connector-tool-off` while its switch is off, or `connector-tool-removed` once the server dropped it), and in each tool `connector-tool-switch`, `connector-tool-name`, `connector-tool-description`, `connector-tool-input`, `connector-tag` (New, Changed, View changed or Removed, plus `connector-tag-new`, `connector-tag-changed`, `connector-tag-view-changed` or `connector-tag-removed`), `connector-ask` (the line that says what happens on each call), `connector-locked` (Asks every time), `connector-seg` (the Ask and Always allow pair) and `connector-seg-button` (each of the two, plus `connector-seg-button-pressed` on the chosen one), and in the view's bar `new-connector-button`; see [Connectors](connectors.md#parts) |
| Named agents | `named-agent-search` (the search box), `named-agent-no-matches`, `named-agent-rows`, `named-agent-row` (plus `named-agent-row-on`, `named-agent-row-paused` or `named-agent-row-off`), and in each row `named-agent-row-button` (the button that opens the agent), `named-agent-row-head` (the line with its name and state), `named-agent-name`, `named-agent-state` (plus `named-agent-state-on`, `named-agent-state-paused` or `named-agent-state-off`, on the page too), `named-agent-description`, `named-agent-reason` (why it is paused, on the page too) and `named-agent-ask` (Ask it, on the page too), `named-agent-ask-unsaved` (on the page, why Ask it is off while a change is not saved); `named-agent-empty`, `named-agent-unavailable` (the list could not be read); on an agent's page `named-agent-page`, `named-agent-head` and in it `named-agent-head-line` and `named-agent-switch`, `named-agent-form` with `named-agent-form-end` (the box around Save) and the button `named-agent-save`, or `named-agent-texts` for a person who only reads them, then `named-agent-section` (each section, plus `named-agent-description-section`, `named-agent-instructions-section`, `named-agent-work-section`, `named-agent-tools-section`, `named-agent-limits-section` or `named-agent-steward-section`) with a `named-agent-heading` and `named-agent-text`, and `named-agent-handle` with `named-agent-handle-name`; in the forms `named-agent-fields` (what is held during a save), `named-agent-field`, `named-agent-input` on each text and amount (plus its own name, `named-agent-name-input`, `named-agent-description-input`, `named-agent-instructions-input`, `named-agent-run-usd-input` or `named-agent-day-usd-input`, and `named-agent-input-invalid` while it is refused); for the limits `named-agent-limits-form`, `named-agent-amounts`, `named-agent-tool`, `named-agent-tool-input` (the checkbox), `named-agent-tool-name`, `named-agent-tool-note`, the button `named-agent-limits-save`, and `named-agent-amount-list` where they are only read; for scheduled work `named-agent-work`, `named-agent-work-loading`, `named-agent-work-none`, `named-agent-work-unavailable`, `named-agent-routines`, `named-agent-routine`, `named-agent-routine-name`, `named-agent-routine-schedule` and `named-agent-routine-paused`; `named-agent-question` (whether the person will answer for it) with `named-agent-question-why`, `named-agent-question-prompt`, `named-agent-answer-agree` and `named-agent-answer-cancel`; on a new agent `named-agent-notice` with `named-agent-notice-works` and `named-agent-notice-memory`, and the buttons `named-agent-create` and `named-agent-cancel`; and in the view's bar `new-named-agent-button`; see [Named agents](named-agents.md) |
| Thread drawer | `drawer`, `drawer-backdrop`, `drawer-panel`, `drawer-header`, `drawer-title`, `drawer-new`, `drawer-close`, `drawer-filter`, `drawer-list`, `drawer-empty`, `drawer-row-refused` (the line under a row whose rename or delete was refused), `drawer-group-label`, `drawer-row` (plus `drawer-row-child` on a child session's row), `drawer-children`, `drawer-row-select`, `drawer-row-title`, `drawer-row-routine` (on a routine's run), `drawer-row-time`, `drawer-row-preview`, `drawer-row-actions`, `drawer-row-rename`, `drawer-row-delete`, `drawer-rename-input`, `drawer-confirm`, `drawer-confirm-label`, `drawer-confirm-yes`, `drawer-confirm-no` |
| `<ag-ui-widget>` | `widget`, `header`, `title`, `pin`, `pin-icon` (the pin inside it, plus `pin-icon-pinned` while the widget is pinned), `refresh`, `print`, `print-status` (the line that says a print is being prepared), `chat-about` (with the attribute of that name), `managed-mark` ([who manages it](widget.md#who-manages-a-widget), under the title), `saved`, `surface`, `footer` (the row of buttons under the surface), `messages`, `withheld`, `unread`, `status` (plus `status-failed` while it says that something failed), `retry`, `frozen`; on the Export button and its question, `export`, `export-question`, `export-prompt`, `export-incomplete`, `export-choice`, `export-item`, `export-formats`, `export-format`, `export-cancel`, `export-status` (plus `export-status-failed`); on the card that asks before an action writes, `consent`, `consent-prompt`, `consent-tool`, `consent-arguments` (plus `consent-arguments-formatted`, `consent-arguments-raw`), `consent-raw-toggle` (its View raw), `consent-decline`, `consent-agree`, and in `consent-arguments` the tool card's list parts, `tool-card-raw-toggle` and the `tool-card-field` names, as on the confirmation above |
| `<ag-ui-widgets>` | `widgets-print` (the Print all button), `widgets-print-status` (the line that says a print is being prepared), `widgets` (the grid of cards), `widgets-messages`, `widgets-status` (plus `widgets-status-failed` while the list could not be read), `widgets-empty`, `widgets-retry`, `delete`, `delete-question`, `delete-prompt`, `delete-shared`, `delete-cancel`, `delete-agree`, `delete-status` (the Delete button on each card, its question and what came of it, plus `delete-status-failed`), `share`, `share-question`, `share-prompt`, `share-who`, `share-check`, `share-snapshot`, `share-cancel`, `share-agree`, `share-status` (the same for Share and Stop sharing, plus `share-status-failed`), `share-refused` (why a card cannot be shared), `shared-mark` (beside a shared card's title), and each part of `<ag-ui-widget>` above, on every card, though not the A2UI parts inside its `surface` |
| Charts | `chart-block`, `chart-title`, `chart-legend` |
| Checkpoints panel | `checkpoints`, `checkpoints-header`, `checkpoints-title`, `checkpoints-list`, `checkpoints-empty`, `checkpoint-row`, `checkpoint-label`, `checkpoint-time`, `checkpoint-id`, `checkpoint-branch`, `checkpoint-actions` (the pair's wrapper), `checkpoint-action` (plus `checkpoint-resume`, `checkpoint-fork`) |

> **Hiding `::part(header)` hides the controls inside it.** The history, checkpoints, new-chat,
> theme and collapse buttons are all children of the header, so a host that renders its own title
> bar and does `ag-ui-chat::part(header) { display: none }` loses thread switching entirely. Every
> one of them has an imperative equivalent, so your own chrome can drive them:
>
> | Control | Method |
> | --- | --- |
> | History drawer | `chat.openThreads()` |
> | Checkpoints panel | `chat.openCheckpoints()` |
> | New chat | `chat.newChat()` |
> | Collapse | `chat.toggleCollapsed()` / `chat.setCollapsed(bool)` |
> | Theme toggle | `chat.toggleTheme()` |
>
> ```js
> myHeaderButton.onclick = () => chat.openThreads();
> ```
>
> The built-in buttons call exactly these methods, so the two routes cannot drift. If you only want
> to restyle the header, prefer `::part(header)` styling or the `header-actions` slot over hiding it.
>
> To drop single controls instead, name them in
> [`data-hidden-controls`](header-and-panel.md#leaving-controls-out-of-the-header)
> (`data-hidden-controls="history new"`), or hide their parts:
> `ag-ui-chat::part(history-button), ag-ui-chat::part(new-button) { display: none }`.
> `display: none` removes them from the accessibility tree and the tab order as well, and the
> [More menu](header-and-panel.md#the-header-row-and-its-more-menu) never holds a control a rule hides.

To draw your own icon in a part that holds one, leave the built-in one undrawn and paint yours
through a CSS mask:

```css
ag-ui-chat::part(place-toggle-icon) {
  fill: none;
  stroke: none;
  background: currentColor;
  mask: url("/static/eye.svg") center / contain no-repeat;
}

ag-ui-chat::part(place-toggle-icon-withheld) {
  mask-image: url("/static/eye-off.svg");
}
```

Coarse **slots** let you replace whole regions with your own markup (project light-DOM children
with a matching `slot=`). Slot names are **public API** like the parts: additions are
non-breaking, renames are breaking. A test reads this table and compares it with the slots the
chat creates, so a new one cannot ship undocumented.

| Slot | Where |
| --- | --- |
| `icon` | A header brand icon, before the title. |
| `subtitle` | A line under the title, clipped with an ellipsis rather than widening the header. Takes no space when empty. |
| `header-actions` | Extra controls between the title and the built-in buttons. |
| `greeting` | The greeting's text, above the empty state, where the [greeting layout](#the-greeting-on-an-empty-page) is on. Replaces the text only; `empty` and the starters still render beneath it. |
| `welcome` | The words of the [welcome](welcome.md#your-own-words-and-your-own-look), with `data-welcome`. The card or message around them and the starters under it stay. |
| `how-it-works` | Your own lines at the foot of [How this works](welcome.md#how-this-works), after the chat's. |
| `empty` | The empty-state shown before any message. Replaces the starters and the start card of the [welcome](welcome.md). |
| `pending` | The indicator at the foot of the answer, shown while a run goes on with nothing else moving there: before the first token, between a tool result and the next round, while a call's arguments stream, and under a call or reasoning still moving once the run has sent nothing for 30 seconds. Replaces the whole built-in indicator, bubble included, so `::part(pending)` no longer shows, and nor does the "Still working" line it gains after 30 quiet seconds. The screen-reader announcement is unchanged, but the built-in indicator's own label goes with it, so give a loader that is only a graphic an `aria-label` or text of its own. |
| `above-composer` | Directly above the composer, below the skill chips, hint, queued turns and attachment tray. Takes no space when empty, and moves with the composer in the [greeting layout](#the-greeting-on-an-empty-page). |
| `footer` | Below the composer. |
| `user-avatar` / `assistant-avatar` | An avatar beside each message of that role. [Cloned per message](#avatars), never drawn itself. |
| `launcher` | The collapsed widget's mark — the floating launcher, or the sidebar rail. |
| `icon-send` / `icon-stop` | The composer button's two glyphs (idle and mid-run). |
| `icon-attach` / `icon-voice` | The paperclip and mic glyphs. |
| `icon-history` / `icon-checkpoints` / `icon-new` / `icon-maximize` / `icon-collapse` | The header controls' glyphs. A slotted `icon-collapse` wins over `data-collapse-icon`. |
| `icon-skills` / `icon-routines` / `icon-connectors` / `icon-named-agents` | The glyphs of the [skill editor's](skills.md#the-skill-editor), [routines'](skills.md#routines), [connectors'](connectors.md) and [named agents'](named-agents.md) header buttons, in the row or in the More menu. |
| `icon-make-routine` / `icon-how-it-works` / `icon-more` | Make this a routine and How this works, in the More menu, and the More button itself. |
| `icon-back` | The back button in a full-panel view's bar (skills, routines, connectors, named agents, How this works). |
| `icon-new-skill` / `icon-new-routine` / `icon-new-connector` / `icon-new-named-agent` | The add button in the skill editor's, routines', connectors' and named agents' view bars. |
| `managed-mark-<skill id>` | Your own content, such as a logo, in place of "Managed by Northwind" on that skill's row and where it opens; see [a skill you may use and not change](skills.md#a-skill-you-may-use-and-not-change). |
| `named-agent-mark-<agent id>` | Your own mark or picture of that [named agent](named-agents.md#a-mark-or-picture-of-your-own), on its row and on its page. |
| `icon-theme-light` / `icon-theme-dark` | The [theme toggle's](#theme-toggle) mark while the panel is drawn light, and while it is drawn dark. The built-in mark shows where a click goes (a moon in light, a sun in dark); a mark you slot is yours to choose. |
| `theme` | The theme toggle's mark in both schemes, for a host with one mark. A scheme's own slot wins over it. |
| `routine-time` / `routine-timezone` | A control of your own for the routine form's time and timezone; see [the time and timezone fields](skills.md#the-time-and-timezone-fields). |

```html
<ag-ui-chat endpoint="/agent/">
  <img slot="icon" src="/logo.svg" alt="" />
  <button slot="header-actions" onclick="openHelp()">?</button>
</ag-ui-chat>
```

## Avatars

Slot an avatar for either role and a copy of it stands beside each message of that role, the
assistant's at the left of its answers and the user's at the right of theirs:

```html
<ag-ui-chat endpoint="/agent/">
  <img slot="assistant-avatar" src="/bot.svg" alt="" />
  <span slot="user-avatar" class="initials">AV</span>
</ag-ui-chat>
```

The node you slot is never drawn itself; each message gets a deep copy, with its `slot` and every
`id` removed (an `id` would repeat once per message). A copy lives in the shadow root, so your
page's stylesheet does not reach it: style it inline, or through `::part(avatar)`,
`::part(avatar-user)` and `::part(avatar-assistant)` on its wrapper. The wrapper is hidden from
screen readers, since the same picture beside every message says nothing new.

| Token | Default | |
| --- | --- | --- |
| `--ag-ui-avatar-size` | `28px` | The wrapper's width and height; an `<img>` covers it. |
| `--ag-ui-avatar-radius` | `50%` | Its corner radius. |

The avatar is read when a message is drawn, so changing it later changes the next message, and a
thread you reopen redraws with the current one. With neither slot set nothing is added and no
message moves. Messages a run took in mid-turn (the `enqueued-messages` group) carry none.

## The subtitle

`slot="subtitle"` puts a line under the title, for example the scope the assistant answers in:

```html
<ag-ui-chat endpoint="/agent/" title-text="Copilot">
  <span slot="subtitle">Answers scoped to Example Co</span>
</ag-ui-chat>
```

It is clipped with an ellipsis rather than widening the header, so it never pushes a control into
the More menu, and it takes no space while the slot is empty, including one a framework fills
after the element connected. Style it through `::part(subtitle)`.

## Header and launcher icon

Give the header a brand icon with either the `icon` slot (any markup) or the `data-icon-url`
convenience attribute (an `<img>`); the slot wins when both are set, and with neither the header
stays icon-less. The same icon seam feeds the collapsed sidebar rail. Size it via
`--ag-ui-icon-size` (default `22px`) and round it with `--ag-ui-icon-radius` (default `4px`).

```html
<ag-ui-chat endpoint="/agent/" data-icon-url="/logo.png"></ag-ui-chat>
```

## Sidebar placement

`placement="sidebar"` is a full-height **docked** panel that slides open/closed and collapses to a
slim **icon rail** rather than the [floating launcher](header-and-panel.md#collapsing-to-the-launcher) — the same
element, shaped by the placement. It docks right by default; `data-side="left"` docks it left. The
panel slides out through the edge it docks against. Collapse state reuses the `collapsed` attribute
(persisted per-tab), and the rail carries `aria-expanded`. The slide honours
`prefers-reduced-motion`.

```html
<ag-ui-chat endpoint="/agent/" placement="sidebar" data-side="left"></ag-ui-chat>
```

It overlays the page by default (no host-layout coupling). To make the host content reflow around
it instead, set `--ag-ui-position: static` and place the element in your own grid/flex layout.

## Page placement

`placement="page"` turns the widget into a full-screen chat **page**: a full-bleed background with
the conversation in a centred reading column (default ~820px, set via `--ag-ui-content-max-width`).
The assistant turn spans the column width while the user message stays a right-aligned pill. Unlike
`full` (edge-to-edge, left-aligned), it's the layout you want for a dedicated `/chat` route. Pairs
naturally with the [answer well](#the-answer-well).

```html
<ag-ui-chat endpoint="/agent/" placement="page" data-answer-well></ag-ui-chat>
```

### The greeting on an empty page

Until the first message is sent, a page shows a greeting with the composer centred beneath it,
and the composer moves to the foot of the page once the conversation has something in it. On a
phone it starts at the foot, for the reason below.

```html
<ag-ui-chat endpoint="/agent/" placement="page" user-name="Ada"></ag-ui-chat>
```

- **The text** is `Hello, {name}`, filled from `user-name`, or `Hello there` when there is no
  name. Both are string-table keys, `greeting` and `greetingNoName`, so `strings` and
  `data-strings` translate them like everything else. `user-name` is live: a name that arrives
  after an auth handshake replaces the greeting on screen.
- **Your own greeting** goes in `slot="greeting"`, which replaces the text and nothing else. A
  brand mark belongs there too. The `empty` slot and `data-starters` still render beneath it.
- **Styling**: the `greeting` part, plus `--ag-ui-greeting-font` (default: the widget's font) and
  `--ag-ui-greeting-size` (default `clamp(1.5rem, 4vw, 2.25rem)`, scaling with the viewport rather
  than stepping at a breakpoint).
- **`data-empty`** is present on the element while the conversation is empty, for chrome of your
  own that should react to the same state.
- **Which placements**: on by default for `page`, which is a route of its own. `data-greeting="off"`
  restores the plain layout there. `embedded` opts in with `data-greeting` (any value but `off`),
  for an app shell that gives the panel a page-sized box. The corner placements and the sidebar
  never show it: a panel opened from a launcher is already mid-task. To say more than hello, in any
  placement, see [Welcoming a new person](welcome.md). With `data-welcome="message"` the greeting is off everywhere.
- **On a phone** the composer stays at the foot, the starters (or your own `empty` content) sit
  against it, and the greeting takes the middle of what they leave — the middle of the
  transcript when there are none. Centring is a shape for a screen with room to spare; at
  [600px wide and below](#the-breakpoint) (by default) the room is what the on-screen keyboard takes, and a
  composer centred over an empty band sits halfway up what is left of the screen, with the
  prompts that start a conversation nowhere near the field that sends one.
  `data-small-viewport="off"` keeps the centred shape at every width, as it keeps the rest of
  the desktop layout.

The composer's rows stay centred while you type, while a draft grows and while attachments are
added, because the centring is two equal flexible halves either side of them and growth splits
into both. Nothing in the DOM moves, so focus, the caret and IME composition are unaffected.

**Sending is what moves it**, not typing, and the composer slides to the foot of the page over
`--ag-ui-motion` (a single frame under reduced motion). Everything else that changes the
conversation snaps: a restored conversation mounts docked, picking a thread from the list or
continuing a run docks at once, and a new chat returns to the centre at once. While a slow
conversation store is still fetching, the page stays docked with the greeting hidden, so a
restored conversation never paints the empty layout first.

## The answer well

Each assistant turn renders inside one `.answer` group (part `answer`) that holds its streamed
text, tool cards, and pending indicator — so a turn that calls tools reads as a single answer
rather than a string of loose siblings. Add the boolean `data-answer-well` attribute to box that
group in a bordered, padded "well"; without it the layout is the flat stack as before. The well is
pure CSS and turn-scoped — no JS API — and themeable via `--ag-ui-well-bg`, `--ag-ui-well-border`
and `--ag-ui-well-radius` (and `::part(answer)`).

The well's corners default to `--ag-ui-radius`, 12px unless you set it, in every placement. The
panel's own frame is different: `page` and `sidebar` draw it square because it meets the edge of
the window, but nothing inside the panel does, so the well stays round there too. Set
`--ag-ui-well-radius` to round the well differently from the rest of the panel.

```html
<ag-ui-chat endpoint="/agent/" data-answer-well></ag-ui-chat>
```

## Model reasoning (thoughts)

When a reasoning model streams its chain-of-thought (a server forwards it as AG-UI reasoning
events — enable a thinking budget via `MODEL_SETTINGS`, see its docs), the element renders a muted,
collapsible **thoughts region** (part `thoughts`) at the top of the current answer group. It opens
while the model reasons and folds away on the answer's first token; the reader can reopen it. The
web component handles the `REASONING_*` event family (and the retired `THINKING_*`, which
`@ag-ui/client` still converts onto it, with a console warning, during its deprecation window), so
no client config is needed — the thoughts appear whenever the server forwards reasoning.

The header is a toggle only once reasoning has text: a provider that opens and closes reasoning
without sending any (redacted thinking, or summaries off) gets a plain label with no body, and no
`thoughts-toggle` part. When reasoning ends the header settles to how long it took, string
`thoughtFor` (`"Thought for {seconds}s"`, the sum of the turn's reasoning rounds); under a second it
reads `thoughts`. A tool call likewise offers its details only over something: with no arguments
and a blank result its toggle, and a one-step group's row, are not offered until a result with text
arrives.

## The composer

The composer is one bordered surface (part `composer-surface`) that owns the border and the focus
ring: the field sits on top and grows with what is typed until it hits its ceiling and scrolls,
and a tool row (part `composer-tools`) sits underneath with the paperclip and mic as quiet icon
buttons on the left and a circular **Send** on the right. Send is icon-only — its accessible name
still comes from the `send` / `stop` [strings](i18n.md#internationalization-i18n) — and it becomes the
Stop control mid-run by swapping its glyph, so nothing moves when a run starts.

```css
ag-ui-chat {
  --ag-ui-composer-radius: 14px;
  --ag-ui-composer-max-height: 40vh;  /* where the growing field starts scrolling */
  --ag-ui-tool-btn-size: 30px;        /* the paperclip / mic hit targets */
  --ag-ui-send-size: 30px;            /* the send circle */
  --ag-ui-glyph-size: 18px;
  --ag-ui-glyph-stroke: 1.75;
}
```

Every glyph is a slot with the built-in mark as its fallback (`icon-send`, `icon-stop`,
`icon-attach`, `icon-voice`), so projecting your own icon set never means restyling a character.

## Motion

One duration and two curves drive every collapse, expand and slide-over, so the whole widget
settles as one thing:

```css
ag-ui-chat {
  --ag-ui-motion: 0.28s;
  --ag-ui-ease: cubic-bezier(0.32, 0.72, 0, 1);      /* the settle */
  --ag-ui-ease-pop: cubic-bezier(0.34, 1.36, 0.64, 1); /* the arrival, with overshoot */
}
```

Under `prefers-reduced-motion: reduce` the duration collapses to a single frame: states still
change, nothing travels. Set `--ag-ui-motion: 0s` to switch the animation off outright.

The [bottom sheet](#bottom-sheet) settles between detents on the same duration. While it is
being dragged it follows the finger with no transition.

### The spinner

A wait that has no other mark is a line of text with a small ring turning before it: a list of
routines, skills, connectors, named agents or widgets that loads, a conversation, a widget or an answer that loads, checking
what can be saved as a widget, saving it, a widget's refresh, export, share, delete and actions, a print that is
being prepared, and a connector's sign-in, whose ring is larger. A button that is
working has the ring before its label, and the mic and Stop have it in place of their glyph. It is one part,
`spinner`, in every element that draws one, and two variables:

```css
ag-ui-chat, ag-ui-connectors, ag-ui-named-agents, ag-ui-widget, ag-ui-widgets, ag-ui-answer {
  --ag-ui-spinner-size: 14px;          /* unset, that of the text beside it, and 24px for a sign-in */
  --ag-ui-tool-spin-duration: 1.2s;    /* one turn, a tool card's icon included */
}
ag-ui-chat::part(spinner) { border-top-color: crimson; } /* the part of the ring that turns */
```

In a button it grows no larger than the label. To have the words alone, set
`--ag-ui-spinner-size: 0px`, with the unit. Under `prefers-reduced-motion: reduce` the ring stands still.

### Disabled controls

A button, a field or a set of fields that cannot be used is drawn at `--ag-ui-disabled-opacity`, `0.5`
unless you set it. So are a form of the editors while it is being written, and a button that waits for
another one's write. A button that is working keeps its full ink.

## Voice input

Set `data-transcribe-url` (the server's transcription endpoint) to reveal a mic button in the
composer (part `voice-button`, with `voice-button-recording` and `voice-button-transcribing` while
it is at work). Click it to record via `MediaRecorder`, click again to stop — the
clip is POSTed to the endpoint and the returned transcript is dropped into the textarea. Swap the
transport with a custom `transcribeHandler` — `(audio: Blob) => Promise<string>` — to use a
different STT endpoint or a browser Web Speech adapter without touching the button; when set, the
mic appears even with no `data-transcribe-url`.

While the clip is transcribed, the [spinner](#the-spinner) turns in the button in place of the glyph. When a recording
comes to nothing, the line over the composer (part `skill-hint`) says why and a screen reader hears it, until the person
types or records again. It also says when a recording stopped at the two-minute limit, until its words are in the field.
A microphone that was refused, is missing or cannot record has its own words, the string
`microphoneUnavailable`. A transcription that fails shows the `error` of the endpoint's answer, so word that for the
person, and the string `transcriptionFailed` for any other failure. What a `transcribeHandler` of yours throws is never
shown: it is a warning in the console.

```html
<ag-ui-chat endpoint="/agent/" data-transcribe-url="/agent/transcribe/"></ag-ui-chat>
```

## Theme toggle

`theme` is a plain attribute you can set yourself, and a host can always drop its own switch into
`slot="header-actions"`. For convenience, the boolean `data-theme-toggle` attribute adds a built-in
light⇄dark toggle to the header (part `theme-toggle`) that flips the scheme word of `theme` and
persists the choice per tab. Only the scheme changes: `soft` becomes `soft dark`, `soft dark`
becomes `soft light`, and `auto` becomes the opposite of what the system shows, an explicit
choice. With no scheme word the toggle flips the scheme the panel is drawn in, so a host rule
that sets the element's `color-scheme` (to follow the page's own dark mode) is flipped from,
and the written word then holds against that rule. The toggle's glyph follows a `theme` the host
writes later too, so a host's own picker and the toggle never disagree, and under `auto` it
follows the system's `prefers-color-scheme` as it changes. One change it cannot see: a host rule
that changes the element's `color-scheme` at runtime (a class swapped on your page, say) fires no
event, so the glyph keeps the scheme it last drew until the next click or `theme` write. Write the
scheme word into `theme` instead, or set `theme` again after your rule changes. Only the scheme
is saved, too:
on the next load it is put beside whatever theme name the markup carries, so `dark` chosen on a
`soft` page restores as `classic dark` on a `classic` one. Off by default so it never competes with
a host-supplied control.

```html
<ag-ui-chat endpoint="/agent/" data-theme-toggle></ag-ui-chat>
```

The built-in mark shows where a click goes: a moon while the panel is light, a sun while it is
dark. Your own marks go in `slot="icon-theme-light"` (shown while the panel is drawn light) and
`slot="icon-theme-dark"` (while dark), so what each shows is yours to choose. `slot="theme"` is one
mark for both schemes, and a scheme's own slot wins over it. A scheme you give no mark keeps the
built-in one.

```html
<ag-ui-chat endpoint="/agent/" data-theme-toggle>
  <svg slot="icon-theme-light" aria-hidden="true"><!-- a moon: click for dark --></svg>
  <svg slot="icon-theme-dark" aria-hidden="true"><!-- a sun: click for light --></svg>
</ag-ui-chat>
```
