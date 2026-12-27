# Visual Design System & Website Direction

**Document type:** Product design specification\
**Version:** 1.0\
**Status:** Initial direction\
**Audience:** Product designers, visual designers, frontend engineers,
and creative developers

------------------------------------------------------------------------

## 1. Design intent

Create a distinctive, high-end digital experience for a technically
sophisticated product. The visual identity should sit at the
intersection of an engineering laboratory, a research publication, and a
next-generation technology company.

The interface should communicate:

-   **Technical credibility:** The product is built by people who
    understand the underlying technology.
-   **Clarity:** Complex capabilities are explained through strong
    hierarchy, concise writing, and useful visualisations.
-   **Ambition:** The experience feels forward-looking without resorting
    to generic science-fiction tropes.
-   **Precision:** Spacing, alignment, typography, and component
    behaviour feel intentional.
-   **Openness:** The product feels approachable to developers,
    researchers, and technically curious visitors.

The result should be dark, editorial, structured, and experimental. It
should not look like a generic SaaS template.

### Core design principles

1.  **Composition before decoration.** Make each section interesting
    through scale, alignment, contrast, and rhythm before adding
    effects.
2.  **Show the system.** Prefer diagrams, interfaces, data, and concrete
    demonstrations over abstract marketing claims.
3.  **Use restraint.** Accent colors, gradients, animation, and visual
    effects should have a clear purpose.
4.  **Make complexity legible.** Use progressive disclosure, labels,
    annotations, and visual grouping to explain technical concepts.
5.  **Be consistent, not repetitive.** Reuse a coherent design language
    while varying section composition.
6.  **Design for real content.** Components must work with long titles,
    dense technical copy, real data, and imperfect content.

------------------------------------------------------------------------

## 2. Brand personality and art direction

### Personality

  Attribute      Direction
  -------------- ------------------------------------------------------------
  Confident      Direct language and decisive visual hierarchy
  Technical      Monospace metadata, diagrams, precise labels
  Experimental   Unusual compositions and computational imagery
  Editorial      Large typography, whitespace, deliberate pacing
  Mature         Restrained color, minimal ornament, polished details
  Open           Clear navigation, legible content, accessible interactions

### Visual keywords

`research-driven` · `computational` · `precise` · `editorial` ·
`minimal` · `architectural` · `atmospheric` · `high-contrast` ·
`experimental`

### Avoid

-   Generic purple-blue AI gradients.
-   Glassmorphism as a default surface treatment.
-   Excessive rounded cards and pill-shaped controls.
-   Floating blobs, random glowing orbs, and meaningless particles.
-   Stock photography of people looking at screens.
-   Decorative terminal windows that do not communicate anything.
-   Excessive animation or scroll-jacking.
-   Dense walls of text without hierarchy.
-   Repeating the same three-card section throughout the page.
-   Tiny low-contrast text used merely to make a page look technical.

------------------------------------------------------------------------

## 3. Color system

The palette is predominantly neutral. A single vivid accent provides
emphasis and orientation.

### Foundation palette

  Token                            Value Intended use
  -------------------------- ----------- -------------------------------
  `--color-bg`                 `#0b0c11` Main page background
  `--color-bg-raised`          `#14171f` Raised page regions
  `--color-surface`            `#141a23` Cards, panels, menus
  `--color-surface-hover`      `#1e252d` Hovered surfaces
  `--color-surface-strong`     `#202a33` High-contrast panels
  `--color-border`             `#283845` Default dividers and outlines
  `--color-border-strong`      `#22282e` Emphasised separators
  `--color-text`               `#F1F2EE` Primary text
  `--color-text-secondary`     `#B0B5AE` Supporting text
  `--color-text-muted`         `#7e899c` Metadata and tertiary text
  `--color-accent`             `##6384ce` Primary accent
  `--color-accent-hover`       `#81a2d9` Accent hover state
  `--color-accent-ink`         `#11140B` Text on accent surfaces

### Semantic colors

  Token                     Value Use
  ------------------- ----------- --------------------------------
  `--color-success`     `#9BE4A5` Successful states
  `--color-warning`     `#F2C879` Warnings and caution
  `--color-danger`      `#F18484` Errors and destructive actions
  `--color-info`        `#91BDEB` Informational states

### Color rules

-   Use the accent for primary actions, selected states, important data
    points, and occasional visual highlights.
-   Do not use the accent as a large background on every section.
-   Use borders and tonal differences to define surfaces before
    introducing shadows.
-   Maintain readable contrast for all text, including metadata.
-   Do not communicate status through color alone. Pair color with
    labels or icons.
-   Gradients are permitted only when they support a specific visual,
    such as lighting on a 3D object or a chart. They are not a default
    background treatment.

### Suggested CSS variables

``` css
:root {
  color-scheme: dark;

  --color-bg: #0d0e0d;
  --color-bg-raised: #121412;
  --color-surface: #171917;
  --color-surface-hover: #1d201d;
  --color-surface-strong: #242724;

  --color-border: #2b302b;
  --color-border-strong: #414741;

  --color-text: #f1f2ee;
  --color-text-secondary: #b0b5ae;
  --color-text-muted: #777e76;

  --color-accent: #d5ff65;
  --color-accent-hover: #e1ff8b;
  --color-accent-ink: #11140b;

  --color-success: #9be4a5;
  --color-warning: #f2c879;
  --color-danger: #f18484;
  --color-info: #91bdeb;
}
```

------------------------------------------------------------------------

## 4. Typography

Typography is a primary visual asset. Use a contemporary grotesk
sans-serif for communication and a monospace family for technical
context.

### Typeface direction

**Primary typeface:** Geist, Inter, or a similarly neutral grotesk
sans-serif.\
**Monospace typeface:** Geist Mono, IBM Plex Mono, or an equivalent
legible monospace.

Use no more than two type families unless a deliberate editorial
exception is justified.

### Type scale

  Style           Desktop size   Mobile size     Weight   Line height
  ------------- -------------- ------------- ---------- -------------
  Display XL          76--96px      44--56px   500--600    0.98--1.05
  Display L           60--72px      40--48px   500--600    1.00--1.08
  H1                  48--56px      36--42px   500--600    1.05--1.12
  H2                  36--42px      28--34px   500--600    1.10--1.18
  H3                  24--28px      21--24px   500--600    1.15--1.25
  H4                  18--20px      17--19px   550--650          1.25
  Body L                  18px          17px        400     1.55--1.7
  Body                    16px      15--16px        400     1.55--1.7
  Body S                  14px          14px        400     1.45--1.6
  Caption                 12px          12px   450--550           1.4
  Micro label         10--11px      10--11px   500--600          1.35

These are starting ranges. Tune the scale against actual content and
font metrics.

### Typography rules

-   Headlines should be short, assertive, and easy to scan.
-   Use tight tracking for large display text, but avoid making
    letterforms collide.
-   Body copy should have a comfortable measure, ideally 55--75
    characters per line.
-   Use monospace for identifiers, timestamps, technical labels, version
    numbers, and data annotations---not for long paragraphs.
-   Uppercase labels should be small, tracked, and used sparingly.
-   Avoid using font weight alone to create hierarchy. Combine size,
    spacing, color, and placement.
-   Do not reduce text size to force a heading onto one line. Allow
    intentional wrapping.

### Example CSS

``` css
:root {
  --font-sans: "Geist", "Inter", sans-serif;
  --font-mono: "Geist Mono", "IBM Plex Mono", monospace;

  --text-display: clamp(2.75rem, 7vw, 6rem);
  --text-h1: clamp(2.25rem, 5vw, 3.5rem);
  --text-h2: clamp(1.75rem, 3.5vw, 2.625rem);
  --text-h3: clamp(1.35rem, 2vw, 1.75rem);
  --text-body: 1rem;
  --text-caption: 0.75rem;
}
```

------------------------------------------------------------------------

## 5. Grid, spacing, and layout

The layout should feel architectural: clear columns, consistent edges,
intentional whitespace, and occasional controlled asymmetry.

### Grid

  Viewport                  Columns   Outer padding     Gutter
  ----------------------- --------- --------------- ----------
  Wide desktop, 1440px+          12        64--88px   20--28px
  Desktop, 1024--1439px          12        40--56px   20--24px
  Tablet, 768--1023px             8        28--36px   16--20px
  Mobile, below 768px             4        18--24px   12--16px

### Container widths

-   Main content: 1280--1440px maximum.
-   Reading content: 640--760px maximum.
-   Wide visualisations: up to the main content width.
-   Full-bleed sections: may extend to the viewport edges, while their
    internal content remains aligned to the global grid.

### Spacing scale

Use a consistent base scale, with larger values for section-level
rhythm.

  Token          Value
  ------------ -------
  `space-1`        4px
  `space-2`        8px
  `space-3`       12px
  `space-4`       16px
  `space-5`       20px
  `space-6`       24px
  `space-8`       32px
  `space-10`      40px
  `space-12`      48px
  `space-16`      64px
  `space-20`      80px
  `space-24`      96px
  `space-32`     128px

### Layout principles

-   Align navigation, section labels, headings, and content to a shared
    grid.
-   Use generous vertical spacing between major sections.
-   Use asymmetry intentionally: a narrow text column beside a large
    visual is preferable to arbitrary misalignment.
-   Let important visuals occupy real space. Do not shrink a product
    demonstration into a tiny card.
-   Use full-width rules to establish section boundaries.
-   Prefer square or subtly rounded geometry.
-   Keep card density low. Not every feature needs a card.
-   Use whitespace to create hierarchy, not simply to make the page look
    sparse.

### Border radius

  Token             Value Use
  --------------- ------- --------------------------------
  `radius-none`       0px Dividers, architectural panels
  `radius-sm`         3px Compact controls
  `radius-md`         6px Buttons and standard panels
  `radius-lg`        10px Large visual containers
  `radius-xl`        14px Occasional media surfaces

Avoid excessive pill shapes. Reserve fully rounded shapes for tags,
avatars, or controls whose semantics call for them.

------------------------------------------------------------------------

## 6. Composition and section rhythm

A strong page should alternate between quiet and dense moments.

Use a deliberate rhythm:

1.  **Statement:** A bold headline and concise explanation.
2.  **Evidence:** A product visual, diagram, metric, or concrete
    demonstration.
3.  **Explanation:** A structured breakdown of the capability.
4.  **Contrast:** A full-width visual, dark panel, or unusual
    composition.
5.  **Proof:** Research, examples, integrations, results, or technical
    details.
6.  **Action:** A clear next step.

Do not make every section a centered heading followed by three cards.

### Recommended composition patterns

**A. Asymmetric hero**

-   Text occupies approximately 5 columns.
-   Visual occupies approximately 7 columns.
-   Headline is large and has a deliberate line break.
-   Supporting copy is concise.
-   Primary and secondary actions are adjacent.
-   Visual may extend beyond the text column, but must remain balanced.

**B. Split product showcase**

-   Text and product interface sit side by side.
-   Interface should be large enough to read as a real product.
-   Use annotations to explain relevant parts of the interface.
-   Alternate image/text placement across successive sections.

**C. Numbered feature grid**

-   Each feature has a small index or identifier.
-   Use thin borders to define cells.
-   Vary cell sizes when the content warrants it.
-   Give each feature a clear title, concise explanation, and relevant
    visual.

**D. Full-width technical visual**

-   Use a large diagram, chart, or abstract computational composition.
-   Place a small figure label and caption around it.
-   Keep supporting copy separate from the visual.
-   Ensure the visual communicates something meaningful.

**E. Editorial proof section**

-   Use a strong heading and a compact set of examples, publications,
    benchmarks, or customer evidence.
-   Avoid an oversized logo wall unless logos are genuinely important to
    the product.

------------------------------------------------------------------------

## 7. Navigation

The navigation should be compact, stable, and unobtrusive.

### Desktop

-   Brand mark on the left.
-   Primary navigation grouped in the centre or adjacent to the brand.
-   Utility links and primary CTA on the right.
-   Height approximately 64--76px.
-   Thin bottom border or subtle separation from the page.
-   Use a restrained background treatment; avoid a heavy floating pill.

### Mobile

-   Brand mark on the left.
-   Menu control on the right.
-   Expand into a full-screen or near-full-screen menu with clear
    grouping.
-   Make the primary action easy to find.
-   Support keyboard navigation and visible focus states.

### Navigation behaviour

-   Active page should be identifiable through more than color alone.
-   Dropdowns should open predictably and support keyboard interaction.
-   Keep hover transitions short.
-   Avoid hiding essential navigation behind elaborate animations.
-   If the navigation is sticky, ensure it does not consume excessive
    vertical space.

------------------------------------------------------------------------

## 8. Buttons and controls

### Primary button

-   Accent background.
-   Dark text.
-   Compact, confident label.
-   Small directional icon when useful.
-   Minimal radius.
-   Strong contrast.

### Secondary button

-   Transparent or surface background.
-   Thin border.
-   Primary text color.
-   Same dimensions and typography as the primary button.

### Tertiary action

-   Text link with a small arrow or directional indicator.
-   Underline or color change on hover.
-   Avoid styling every link as a button.

### Button dimensions

  Property                Desktop    Compact
  -------------------- ---------- ----------
  Height                 44--48px   36--40px
  Horizontal padding     16--20px   12--14px
  Text                   14--15px   13--14px
  Icon                   14--16px   13--14px

### States

-   **Default:** Clear surface and legible label.
-   **Hover:** Slight background or border shift; optional 1--2px icon
    movement.
-   **Pressed:** Slightly reduced brightness or subtle inset response.
-   **Focus-visible:** High-contrast outline with adequate offset.
-   **Disabled:** Reduced contrast and no hover animation.
-   **Loading:** Preserve button width and show a clear progress
    indicator.

Do not use motion that makes controls feel slow.

------------------------------------------------------------------------

## 9. Cards, panels, and data surfaces

Cards should be used when content is meaningfully grouped. They should
not become the default container for every section.

### Standard panel

-   Surface background one step above the page.
-   One-pixel border.
-   20--28px internal padding.
-   Small or moderate radius.
-   No shadow unless elevation is required.

### Feature panel

-   Small technical label or index.
-   Clear heading.
-   Short description.
-   Optional icon, diagram, or visual.
-   Consistent alignment across a group.

### Metric panel

-   Large numeric value.
-   Small uppercase label.
-   Optional trend or contextual explanation.
-   Monospaced digits when the metric benefits from stable alignment.
-   Never use unexplained numbers as decoration.

### Hover treatment

-   Slightly increase surface contrast.
-   Strengthen the border.
-   Reveal a directional cue only if the panel is interactive.
-   Do not scale cards dramatically or add large glowing shadows.

### Data density

When showing tables, logs, or technical data:

-   Prioritise alignment and scanability.
-   Use tabular numerals.
-   Use clear column labels.
-   Keep row separators subtle.
-   Provide empty, loading, and error states.
-   Allow horizontal scrolling on small screens where necessary rather
    than crushing columns.

------------------------------------------------------------------------

## 10. Imagery and visual assets

Imagery should be treated as a core part of the identity.

### Preferred visual categories

**Computational objects** - Abstract forms that suggest structure,
networks, geometry, or transformation. - Carefully controlled materials
and lighting. - Strong silhouette and composition. - Avoid random
decorative 3D objects.

**Infrastructure visualisations** - Nodes, connections, compute
clusters, pipelines, and distributed systems. - Isometric or
orthographic views where they improve comprehension. - Clear visual
grouping and labels. - Consistent line weights and perspective.

**Scientific and technical diagrams** - Architecture diagrams. - Flow
diagrams. - Model or data pipelines. - Charts and performance
comparisons. - Annotated figures with captions and identifiers.

**Product interfaces** - Realistic interface screenshots or carefully
constructed mockups. - Use real or representative content. - Avoid
illegible fake UI text. - Show enough detail to demonstrate product
capability.

**Procedural graphics** - Dot matrices, grids, line fields, coordinate
systems, and generative patterns. - Use as supporting texture, not as a
substitute for product communication.

### Image composition

-   Prefer one strong visual over a collage of unrelated images.
-   Use a limited material and lighting palette across 3D assets.
-   Keep backgrounds dark and controlled.
-   Use accent color as a small focal point.
-   Make sure visuals remain legible at their rendered size.
-   Use captions and figure numbers where the visual carries technical
    meaning.

### Asset consistency

Maintain a consistent visual treatment across: - Lighting direction. -
Shadow softness. - Camera perspective. - Material roughness. -
Background tone. - Accent usage. - Crop and aspect ratio.

Do not mix unrelated illustration styles on the same page.

------------------------------------------------------------------------

## 11. Data visualisation

Charts should look like tools for understanding data, not decorative
widgets.

### Chart style

-   Dark or transparent plot background.
-   Thin, subdued axes and gridlines.
-   Off-white labels.
-   Accent color for the primary series.
-   Secondary series in muted neutral or semantic colors.
-   Minimal legends.
-   Clear units and time ranges.
-   Visible hover or focus details where interactive.

### Chart rules

-   Do not remove context from axes to exaggerate differences.
-   Label units.
-   Use consistent scales when comparing related charts.
-   Prefer direct labels when there are only a few series.
-   Use colorblind-conscious semantic colors.
-   Provide a textual summary or table when the chart contains important
    information.
-   Avoid 3D charts.

### Technical annotations

Use small monospace labels for: - Time ranges. - Model or run
identifiers. - Dataset names. - Units. - Version numbers. - Benchmark
configurations.

Annotations must be readable and should not compete with the main data.

------------------------------------------------------------------------

## 12. Motion and interaction

Motion should reinforce hierarchy, state, and spatial relationships.

### Timing

  Interaction                   Duration
  ------------------------- ------------
  Button hover                120--180ms
  Link hover                  120--160ms
  Card hover                  160--220ms
  Menu open                   180--240ms
  Modal transition            180--260ms
  Section entrance            400--650ms
  Large visual transition     500--800ms

### Easing

Use restrained, natural easing: - UI feedback:
`cubic-bezier(0.2, 0.8, 0.2, 1)` - Enter:
`cubic-bezier(0.16, 1, 0.3, 1)` - Exit: `cubic-bezier(0.4, 0, 1, 1)`

### Interaction ideas

-   A diagram reveals connected nodes as the user explores a process.
-   A product visual responds subtly to pointer movement.
-   A chart reveals precise values on hover or keyboard focus.
-   Section labels and figure numbers appear with restrained entrance
    motion.
-   A terminal or code sample has functional copy controls and clear
    feedback.
-   Navigation indicators transition between active sections.

### Motion constraints

-   Do not animate every element.
-   Avoid constant motion behind body copy.
-   Avoid scroll-jacking and forced scroll experiences.
-   Do not make essential information dependent on animation.
-   Respect `prefers-reduced-motion`.
-   Keep animation performant; prefer transforms and opacity.
-   Provide static fallbacks for complex visuals.

------------------------------------------------------------------------

## 13. Responsive behaviour

Responsive design should preserve the composition's intent, not merely
stack every column.

### Desktop

-   Use the full grid and asymmetrical compositions.
-   Allow large display typography.
-   Show detailed product interfaces and diagrams.
-   Use generous section spacing.

### Tablet

-   Reduce outer margins and headline scale.
-   Convert some 12-column compositions to 8-column layouts.
-   Rebalance visuals and text rather than blindly stacking.
-   Simplify complex diagrams where necessary.

### Mobile

-   Use a four-column grid.
-   Reduce section spacing while retaining clear separation.
-   Stack content in a deliberate reading order.
-   Keep headings expressive but avoid excessive line lengths.
-   Convert multi-column feature grids to one column or horizontal
    scrolling only when appropriate.
-   Crop or simplify large visuals carefully.
-   Make tables scrollable when columns cannot be meaningfully reflowed.
-   Ensure buttons and touch targets are comfortably usable.
-   Avoid hover-only interactions.

### Responsive acceptance checks

Test at minimum: - 390px wide mobile. - 430px wide mobile. - 768px
tablet. - 1024px laptop. - 1440px desktop. - 1920px wide desktop.

Check for overflow, clipped headings, broken diagrams, inaccessible
navigation, and uneven section spacing.

------------------------------------------------------------------------

## 14. Accessibility and usability

The visual direction must not compromise usability.

-   Meet WCAG 2.2 AA contrast requirements where applicable.
-   Ensure all interactive controls are keyboard accessible.
-   Use visible focus indicators.
-   Provide meaningful accessible names for icon-only controls.
-   Use semantic headings in a logical order.
-   Do not use color as the only way to convey meaning.
-   Support reduced motion.
-   Ensure text remains readable when zoomed.
-   Use descriptive alt text for informative images and empty alt text
    for purely decorative imagery.
-   Provide labels and error messages for form controls.
-   Avoid tiny metadata that is essential to understanding the
    interface.

------------------------------------------------------------------------

## 15. Frontend implementation direction

### Suggested stack

-   React or Next.js.
-   Tailwind CSS.
-   CSS custom properties for design tokens.
-   Lucide icons.
-   Motion for interactions that need a dedicated animation system.
-   Three.js only for a specific, justified 3D experience.

### Component architecture

Suggested component groups:

``` text
src/
  components/
    navigation/
      SiteHeader
      DesktopNavigation
      MobileNavigation
      Footer

    ui/
      Button
      TextLink
      Badge
      Input
      Tabs
      Tooltip
      Dialog

    layout/
      Container
      Section
      SectionHeader
      Grid
      Divider

    content/
      FeaturePanel
      MetricPanel
      ProductShowcase
      QuoteBlock
      ResourceCard

    visualizations/
      Chart
      ArchitectureDiagram
      TechnicalFigure
      AbstractVisual

  styles/
    tokens.css
    typography.css
    global.css
```

### Implementation rules

-   Components should be reusable but not over-abstracted.
-   Prefer composition over large components with many conditional
    props.
-   Keep design tokens centralised.
-   Avoid arbitrary one-off values when a token exists.
-   Use semantic HTML.
-   Keep decorative visuals separate from interactive controls.
-   Avoid unnecessary client-side JavaScript.
-   Lazy-load large visual assets.
-   Optimise images and use appropriate formats.
-   Avoid loading large 3D libraries for simple visual effects.
-   Ensure layouts work when content is longer than expected.

### CSS conventions

-   Use tokens for color, spacing, radius, and typography.
-   Use `clamp()` for fluid typography where appropriate.
-   Use grid and flexbox for layout.
-   Use container queries only where component-level responsiveness is
    useful.
-   Avoid deeply nested selectors and fragile positional styling.
-   Keep hover, focus, active, and disabled states explicit.

------------------------------------------------------------------------

## 16. Content and copywriting direction

The visual system depends on concise, specific writing.

### Voice

-   Direct.
-   Technically informed.
-   Calm and confident.
-   Clear rather than promotional.
-   Ambitious without exaggerated claims.

### Writing rules

-   Lead with what the product enables.
-   Prefer concrete capabilities over vague superlatives.
-   Keep hero copy short.
-   Use descriptive headings.
-   Explain technical terminology when the audience may not know it.
-   Avoid unsupported claims, invented metrics, and meaningless labels.
-   Use consistent terminology across pages.

### Example copy structure

**Eyebrow:** `INFRASTRUCTURE / 01`

**Headline:** A clear statement of the product's central capability.

**Supporting text:** One or two sentences explaining what it does, who
it helps, and why it matters.

**Primary action:** `Explore the platform`

**Secondary action:** `Read the documentation`

These are structural examples, not required final copy.

------------------------------------------------------------------------

## 17. Page design direction

The exact information architecture should follow the product's real
capabilities. The following is a suggested starting point for a
technical product website.

### Homepage

Purpose: Establish the product's value and visual identity quickly.

Suggested sections: 1. Navigation. 2. Hero statement and primary visual.
3. Compact proof or credibility strip. 4. Core product explanation. 5.
Product interface showcase. 6. Capability or feature grid. 7. Technical
architecture or workflow visual. 8. Research, examples, or ecosystem
proof. 9. Closing CTA. 10. Footer.

### Product overview

Purpose: Explain the product as a coherent system.

Include: - Product summary. - Core capabilities. - Workflow or
architecture diagram. - Product screenshots. - Integrations or
compatibility. - Relevant technical details. - CTA to try, contact, or
learn more.

### Feature detail page

Purpose: Explain one capability in depth.

Include: - Focused hero. - Problem and solution. - Process or
architecture diagram. - Detailed capability breakdown. - Example or
product interface. - Technical constraints or requirements. - Related
resources. - CTA.

### Research or resources page

Purpose: Demonstrate technical depth and provide useful material.

Include: - Clear categories. - Search or filtering where needed. -
Publication or resource metadata. - Consistent list or card treatment. -
Dates, authors, and tags. - Empty and loading states.

Do not create pages merely to fill out a sitemap. Every page should have
a clear audience and purpose.

------------------------------------------------------------------------

## 18. Design quality checklist

Before considering a page complete, review it against this checklist.

### Visual identity

-   [ ] The page has a clear focal point.
-   [ ] The neutral palette is consistent.
-   [ ] Accent color is used with restraint.
-   [ ] Typography has a clear hierarchy.
-   [ ] Technical labels are consistent.
-   [ ] Imagery follows a coherent art direction.

### Layout

-   [ ] Sections align to the global grid.
-   [ ] Spacing follows the defined scale.
-   [ ] Content density varies intentionally.
-   [ ] Not every section uses the same card layout.
-   [ ] Product visuals are large enough to understand.
-   [ ] The page has a deliberate visual rhythm.

### Interaction

-   [ ] Buttons have all required states.
-   [ ] Focus states are visible.
-   [ ] Navigation works on touch and keyboard.
-   [ ] Motion is purposeful.
-   [ ] Reduced-motion preferences are respected.

### Responsive

-   [ ] No horizontal overflow.
-   [ ] Headlines wrap intentionally.
-   [ ] Visuals remain legible.
-   [ ] Navigation is usable.
-   [ ] Tables and diagrams have suitable mobile behaviour.

### Engineering

-   [ ] Tokens are centralised.
-   [ ] Components are reusable where appropriate.
-   [ ] Images are optimised.
-   [ ] Large effects are performant.
-   [ ] Semantic markup and accessibility are considered.

------------------------------------------------------------------------

## 19. Final creative direction

The finished experience should feel like a carefully art-directed
technical publication brought to life as a product website.

Its identity should come from the relationship between: - Bold,
editorial typography. - Restrained monochromatic surfaces. - A precise
grid and strong alignment. - Small, deliberate accent-color moments. -
High-quality computational imagery. - Real product interfaces and useful
technical diagrams. - Subtle, purposeful motion.

The site should be visually memorable without becoming noisy. It should
feel sophisticated without becoming cold, technical without becoming
inaccessible, and experimental without sacrificing clarity.

**The governing principle: every visual decision must either improve
comprehension, establish identity, or create a meaningful moment of
emphasis. If it does none of these, remove it.**
