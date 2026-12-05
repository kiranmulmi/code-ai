# Design system

The web app's visual language, taken from the Agents page (`apps/web/src/features/agents/`).
Build every screen from the kit in `apps/web/src/components/ui/` and import from the barrel:

```tsx
import { PageHeader, SectionLabel, EntityRow, DetailPane } from '../../components/ui';
```

Keep using the existing components in `apps/web/src/components/`: `Button` (variants `primary`,
`soft`, `ghost`, `danger`, `danger-outline`, `danger-ghost`, `plain`; sizes `md`, `sm`),
`IconButton`, `Badge`, `Modal`, `ConfirmDeleteDialog`, `Switch`, `Markdown`, and the input classes
in `components/form.ts`. Icons come from `lib/icons.tsx` and all take `size`.

## Principles

1. **One page, one story.** Every page opens with a `PageHeader`: a small uppercase eyebrow with
   an icon, a big bold title, one muted line on what the page is for, and at most one primary
   action on the right.
2. **Lead first.** If one thing matters most (the lead agent, the active model, the current
   workspace), show it in a `HeroCard` above the list with its status in a `StatusPill`.
3. **Groups are labelled.** Each group gets an uppercase, letter-spaced `SectionLabel` with a
   count. No boxed headings.
4. **Items have faces.** Named things get an `EntityAvatar`: a monogram on a colour that is
   always the same for the same name. Things without a name-based identity get an `IconTile`.
5. **Lists are roster + detail.** Rows are cards (`EntityRow`) with a bold name, a mono slug, a
   2-line description and small chips. The selected row has a coloured left border. The detail
   (`DetailPane`) has a tinted header, a big avatar, the actions, and uppercase label/value rows.
6. **Colour backs up words.** Status shows a dot _and_ a word. A struck chip has sr-only text.
   Colours come only from theme tokens (`text-ink-3`, `bg-success-bg`, ...). Never hard-code
   colours, so light and dark mode both work. The one exception is the entity palette.
7. **Quiet motion.** Lists fade in with a short stagger (`animate-rise` plus `staggerStyle`).
   Nothing loops. `prefers-reduced-motion` turns all of it off (index.css).
8. **Mobile first.** Headers wrap. Actions drop under the text. DetailRows stack. Split views
   collapse to a list with the detail opening under the selected row.

Type scale used across the kit: page title 26px/800, detail title 19px/800, card title 16px/800,
row title 14px/700, body 12.5–13.5px, meta 11–12px, labels 10.5–11.5px uppercase.

## Components

All components accept `className` unless noted.

### PageHeader — `ui/PageHeader.tsx`

Props: `eyebrow?`, `eyebrowIcon?` (12px icon), `title`, `description?`, `actions?`, `titleId?`.

```tsx
<PageHeader
  eyebrowIcon={<AgentTreeIcon size={12} />}
  eyebrow="Your agent team"
  title="Agents"
  description="Specialists the main agent delegates to."
  actions={
    <Button variant="primary">
      <PlusIcon size={12} /> New specialist
    </Button>
  }
/>
```

### HeroCard — `ui/HeroCard.tsx`

Props: `icon` (about 22px; goes in the accent tile), `eyebrow?`, `title`, `description?`,
`status?` (a StatusPill), `actions?` (a TextLink or a small Button), `footer?` (a note under
the card), `titleAs?` (`'h1' | 'h2' | 'h3'`, default `h2`).

```tsx
<HeroCard
  icon={<LogoIcon size={22} />}
  eyebrow="Lead"
  title="Main agent"
  description="Plans the work and hands parts to specialists."
  status={<StatusPill tone="success">Delegating</StatusPill>}
  actions={<TextLink to="/settings/agent">Agent settings</TextLink>}
/>
```

### StatusPill — `ui/StatusPill.tsx`

Props: `tone?` (`'success' | 'warning' | 'danger' | 'neutral' | 'accent'`, default
`neutral`), `size?` (`'sm' | 'md'`, default `md`), `pulse?` (the dot breathes), `children`.

```tsx
<StatusPill tone="warning" size="sm">
  Not connected
</StatusPill>
```

### SectionLabel — `ui/SectionLabel.tsx`

Props: `children` (the label), `count?`, `icon?`, `aside?` (pushed to the right), `id?`,
`as?` (`'h2' | 'h3' | 'h4' | 'p'`, default `h2`).

```tsx
<section aria-labelledby="specialists">
  <SectionLabel id="specialists" count={items.length} aside={<SearchBox … />}>
    Specialists
  </SectionLabel>
  …
</section>
```

### EntityAvatar and identity helpers — `ui/EntityAvatar.tsx`, `ui/identity.ts`

`EntityAvatar` props: `name`, `size?` (`'xs' | 'sm' | 'md' | 'lg' | 'xl'` = 24/36/44/56/72px,
default `sm`), `color?` (overrides the palette), `icon?` (shown instead of the monogram). It is
decorative (`aria-hidden`), so always write the name next to it.

Helpers:

- `displayName(slug, fallback?)`: `"ui-ux-agent"` → `"UI/UX Agent"`.
- `monogram(name)`: `"backend-architect"` → `"BA"`.
- `entityColor(name)`: the same palette colour every time for the same name.
- `tintGradient(color, percent?, height?)`: the CSS for a tinted header wash.
- `ENTITY_PALETTE`: the palette colours.

`features/agents/agentIdentity.ts` (`displayName`, `monogram`, `agentColor`) and `AgentAvatar`
now wrap these helpers.

```tsx
<EntityAvatar name="github-mcp" size="md" />
```

### EntityRow and EntityList — `ui/EntityRow.tsx`

`EntityList` props: `label` (for screen readers), `children`.

`EntityRow` props:

- `name`: the slug the avatar and colour come from.
- `title`, `subtitle?` (mono; hidden under 420px), `description?` (clamped to 2 lines),
  `chips?`.
- `trailing?`: keep it non-interactive, because the row is a button.
- `avatar?`: any face other than the monogram avatar. `color?`: the colour for the selected
  border.
- `selected?`, `expanded?` (narrow layout: sets `aria-expanded`), `onSelect?` (leave it out for a
  static row).
- `index?`: drives the stagger.
- `adornment?`: decoration inside the `<li>`.
- `children`: content under the row, such as the detail on a narrow column.

```tsx
<EntityList label="MCP servers">
  {servers.map((s, i) => (
    <EntityRow
      key={s.name}
      index={i}
      name={s.name}
      title={displayName(s.name)}
      subtitle={s.name}
      description={s.command}
      selected={s.name === selected}
      onSelect={() => setSelected(s.name)}
      chips={
        <Chip size="sm" variant="muted">
          {s.tools.length} tools
        </Chip>
      }
      trailing={
        <StatusPill size="sm" tone="success">
          On
        </StatusPill>
      }
    />
  ))}
</EntityList>
```

### DetailPane, DetailRows, DetailRow, DetailBlock, SubtleBox, MetaDot — `ui/DetailPane.tsx`

- **`DetailPane`** props: `title` (string), `name?` (gives the avatar and the tint), `meta?`
  (the line under the title), `badges?`, `actions?`, `avatar?`, `color?`, `titleAs?`,
  `children`.
- **`DetailRows`**: the `<dl>` with dividers.
- **`DetailRow`** props: `icon?`, `label`, `labelWidth?` (default 120), `children` (the value).
- **`DetailBlock`** props: `icon?`, `label`, `aside?`, `contained?` (default true; wraps the
  content in a SubtleBox), `footer?`, `children`.
- **`SubtleBox`** props: `footer?`, `padded?`, `children`.
- **`DETAIL_LABEL`**: the uppercase label class string.

```tsx
<DetailPane
  name={s.name}
  title={displayName(s.name)}
  meta={
    <>
      <span className="font-mono">{s.name}</span>
      <MetaDot />
      edited {when}
    </>
  }
  actions={
    <>
      <Button variant="primary" size="sm" onClick={edit}>
        <EditIcon size={11} /> Edit
      </Button>
      <Button size="sm" onClick={duplicate}>
        <CopyIcon size={11} /> Duplicate
      </Button>
      <Button variant="danger-ghost" size="sm" aria-label="Delete" onClick={askDelete}>
        <TrashIcon size={12} />
      </Button>
    </>
  }
>
  <DetailRows>
    <DetailRow icon={<TargetIcon size={13} />} label="Called when">
      {s.description}
    </DetailRow>
    <DetailRow icon={<WrenchIcon size={13} />} label="Can use">
      <ChipList>…</ChipList>
    </DetailRow>
  </DetailRows>
  <DetailBlock icon={<InstructionsIcon size={13} />} label="Instructions" aside="1.2k chars">
    <Markdown text={body} />
  </DetailBlock>
</DetailPane>
```

### Chip, ChipList, IconChip — `ui/Chip.tsx`

- **`Chip`** props:
  - `variant?`: `'tinted'` (on/allowed), `'muted'` (neutral fact), `'struck'` (off: dashed and
    struck through), `'warning'`, `'danger'` or `'coral'`.
  - `size?`: `'sm' | 'md'`.
  - `icon?`, `title?`.
  - `srLabel?`: hidden text, such as "(not allowed)".
  - `as?`: `'span' | 'li'`.
- **`ChipList`** props: `label?`, `children`. It is a `<ul>`, so give its chips `as="li"`.
- **`IconChip`** props: `title`, `tone?` (`'muted' | 'accent' | 'warning' | 'danger'`), and an
  icon as `children`. It is a 20px icon-only tile for compact rows. Put the words in an
  `sr-only` span.

```tsx
<ChipList label="Tools">
  <Chip as="li" icon={<FileIcon size={11} />}>
    Files
  </Chip>
  <Chip as="li" variant="struck" srLabel="(not allowed)">
    Commands
  </Chip>
</ChipList>
```

### EmptyState — `ui/EmptyState.tsx`

Props: `icon?`, `title?`, `text?`, `actions?`, `align?` (`'start' | 'center'`), `compact?` (a
quiet placeholder inside a pane), `children` (for example, starter cards).

```tsx
<EmptyState icon={<ServerIcon size={20} />} title="No MCP servers yet"
  text="Connect one to give the agent new tools."
  actions={<Button variant="primary">Add a server</Button>} />
<EmptyState compact align="center" text="Pick a server to see it here." />
```

### Surface and SurfaceSection — `ui/Surface.tsx`

- **`Surface`** props:
  - `tone?`: `'card'` (the `.panel` look, default), `'flat'`, `'subtle'` or `'dashed'`.
  - `padding?`: `'none' | 'sm' | 'md' | 'lg'`.
  - `accentEdge?`: `'accent' | 'warn' | 'danger' | 'success'`, a 4px left edge for callouts.
  - `as?`: the element to render.
  - Any HTML attributes.
- **`SurfaceSection`** props: `icon?`, `title?`, `description?`, `aside?`, `children`. It is a
  band separated by a divider.

### Fieldset, FormField, ToggleRow — `ui/FormField.tsx` (settings forms)

- **`Fieldset`** props: `legend`, `icon?`, `description?`, `aside?`, `bare?` (no card), and
  `children` (the rows, split by dividers).
- **`FormField`** props: `label`, `hint?`, `error?`, `layout?` (`'row' | 'stack'`),
  `labelWidth?` (default 200), and `children`. Pass `children` as a render prop
  `(props) => control` so FormField can wire `id`, `aria-describedby` and `aria-invalid`.
- **`ToggleRow`** props: `label`, `hint?`, `control` (for example, a `Switch`).

```tsx
<Fieldset icon={<GearIcon size={13} />} legend="Behaviour">
  <FormField label="Max steps" hint="Per run, before it stops and asks." error={err}>
    {(p) => (
      <input {...p} type="number" className={`${INPUT} ${err ? INPUT_ERROR : INPUT_OK} mt-0`} />
    )}
  </FormField>
  <ToggleRow
    label="Plan first"
    hint="Write a plan before big tasks."
    control={<Switch isOn={plan} onChange={setPlan} label="Plan first" />}
  />
</Fieldset>
```

(Check the `Switch` props in `components/Switch.tsx`.)

### TabBar — `ui/TabBar.tsx`

Props:

- `items` (`{ id, label, icon?, count?, disabled? }[]`), `value`, `onChange`, `label`.
- `variant?`: `'underline'` (page tabs) or `'segmented'` (a view or filter switch).
- `size?`: `'sm' | 'md'`.
- `panelId?`: when given, the bar uses `tablist`/`tab` roles. Without it, it is a group of
  `aria-pressed` buttons.

Arrow keys, Home and End move between items.

```tsx
<TabBar
  variant="segmented"
  label="Show"
  value={filter}
  onChange={setFilter}
  items={[
    { id: 'all', label: 'All', count: 12 },
    { id: 'on', label: 'Enabled' },
  ]}
/>
```

### IconTile, SplitView, TextLink, TextButton, staggerStyle

- **`IconTile`** (`ui/IconTile.tsx`) props: `size?` (`'sm' | 'md' | 'lg'`), `tone?` (`'solid'`,
  `'soft'`, `'muted'`, `'warning'` or `'danger'`), and an icon as `children`. Use it as the face
  of things that have no monogram, and as the `avatar` of an `EntityRow`.
- **`SplitView`** (`ui/SplitView.tsx`) props: `isSplit`, `list`, `detail`. It makes a
  260–340px list column plus a sticky detail. Measure the page width yourself, for example with
  the agents page's `useElementWidth`, and split at 760px or wider.
- **`TextLink`** (`ui/TextLink.tsx`) takes react-router `Link` props plus `chevron?` (default
  true). It is the accent "Settings ›" link.
- **`TextButton`** is the same look for an `onClick`.
- **`staggerStyle(index, step = 40, max = 8)`** (`ui/motion.ts`) returns the `animationDelay`
  style for `animate-rise` or `animate-fade-in` list items.

## How to convert a screen

**Every screen**

- [ ] Replace the ad-hoc title block with a `PageHeader`: eyebrow plus icon, title, one-line
      description, at most one primary action.
- [ ] Remove hard-coded colours. Use theme tokens only, and check the screen in light and dark.
- [ ] Use `Surface` (or `.panel`) for cards, and `SubtleBox` for recessed content.
- [ ] Turn status text into a `StatusPill` (dot and word). Turn tags and capabilities into
      `Chip`s in a `ChipList`.
- [ ] Use an `EmptyState` when there is nothing yet, with the primary action inside it.
- [ ] Deletes still go through `ConfirmDeleteDialog`, and every save, rename and delete still
      shows a toast (docs/standards.md).

**List page** (MCP servers, skills, workspaces, models, chats, memory)

- [ ] `PageHeader` with a "New …" primary action.
- [ ] Optional: a `HeroCard` for the one item that matters most (the default model, the current
      workspace).
- [ ] A `SectionLabel` with a count (and a search box in `aside`) above each group.
- [ ] `EntityList` + `EntityRow`. Use `name` for named things. Use `avatar={<IconTile …/>}` for
      typed things.
- [ ] Wide (760px or more): `SplitView` with a `DetailPane` for the selected item. Narrow: put
      the `DetailPane` as the row's `children` and set `expanded`.
- [ ] In the `DetailPane`: put Edit (primary sm), Duplicate (ghost sm) and Delete (danger-ghost
      icon) in `actions`. Show facts as `DetailRow`s inside `DetailRows`. Show long content
      (instructions, config, logs) in a `DetailBlock`.

**Card grid page** (when items have no detail)

- [ ] Same header and section labels. Keep the cards, but build them on `Surface` and put chips
      in the card's footer.

**Settings page**

- [ ] `PageHeader`, then one `Fieldset` per group of settings (legend plus icon).
- [ ] Each setting is a `FormField` (label and hint on the left, control on the right) or a
      `ToggleRow` for on/off settings.
- [ ] Read-only facts (versions, paths) are `DetailRow`s in `DetailRows` inside a `Surface`.
- [ ] Sub-pages or modes use a `TabBar` (`underline` for pages, `segmented` for views).

**Dialogs**

- [ ] Keep `Modal`. Inside it, group fields with `Fieldset bare` and use the same `FormField`
      rows.
