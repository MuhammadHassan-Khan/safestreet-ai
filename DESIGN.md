# Design System

## Visual Direction

SafeStreets AI uses a restrained civic operations interface: near-black navigation, dark-blue work surfaces, white primary text, and a single blue action color.

- Use solid colors only. Do not use gradients, glow effects, or decorative blur.
- Avoid iPhone-like rounded consumer-app styling. Prefer modest radii, clear borders, and direct hierarchy.
- Keep semantic colors for status: red for critical, amber for warning, green for resolved/healthy.

## Core Palette

- Ink: `#070b14`
- Canvas: `#0b1120`
- Panel: `#111827`
- Raised panel: `#172033`
- Primary blue: `#2563eb`
- Primary blue hover: `#1d4ed8`
- Light blue: `#93c5fd`
- Primary text: `#f8fafc`
- Muted text: `#94a3b8`
- Border: `rgba(148, 163, 184, 0.18)`

## Typography

- Interface: system sans-serif stack.
- Display: system sans-serif stack with a heavier weight.
- Keep clear scale steps and readable 12px minimum for UI labels.
- Use tabular numerals for measurements, counts, timestamps, and IDs.

## Layout and Components

- Desktop shell: fixed near-black rail, solid dark-blue top bar, and a dark canvas.
- Panels: dark-blue surfaces, 1px borders, modest 12px radii, and subtle depth.
- Primary actions: solid blue with white text.
- Secondary actions: transparent/dark surface with a visible border.
- Navigation: solid active blue, no side-edge glow or gradient.
- Inputs: dark surface, visible border, light-blue focus ring, and clear placeholder contrast.
- Status: use color with text and icons; never rely on color alone.

## Interaction

- Use short, direct transitions for hover and focus.
- Keep loading feedback calm and non-pulsing for static status indicators.
- Preserve keyboard focus, semantic controls, readable contrast, and responsive layouts.
