# SymbioteOS Brand Kit

> One host. One bonded phone. Tendrils reaching everywhere. One cloud dashboard. A gold membrane protecting the vaults.

This document is the canonical text reference for the SymbioteOS visual identity. It is designed for dark interfaces and privacy-conscious public documentation.

## Ecosystem

| Part | Name | Role |
|---|---|---|
| Central host | **Hostcore** | The computer where the system, services, vaults, and backups live. |
| Bonded phone | **Graft** | The mobile device; it reaches only approved services and never the administration surface. |
| Private network | **Tendrils** | Private links connecting Hostcore and approved devices. |
| Dashboard | **Symbiote Cloud** | The unified view of the ecosystem and its services. |
| Security boundary | **Membrane** | The gold boundary separating vaults and signaling controlled crossings. |

## Three vault identities

Each vault has a distinct bright color and three darker supporting tones. The color identifies the workspace, not the sensitivity of its contents.

### Symbiote
Primary system, code, applications, and infrastructure.

- Bright: `#9D5CFF`
- Soft: `#CDAEFF`
- Deep: `#3F1E73`
- Black: `#130A22`

### Personal//Work
Private personal, creative, and professional workspace.

- Bright: `#FF4FA0`
- Soft: `#FFA8CF`
- Deep: `#6E1243`
- Black: `#1C0812`

### Graft
The phone and mobile-facing workspace.

- Bright: `#5FE36B`
- Soft: `#B4F5B8`
- Deep: `#1C5E25`
- Black: `#08170A`

## Shared palette

### Membrane and Hostcore
Gold is reserved for security boundaries, Hostcore, and warnings about crossing vault boundaries. It is not a decorative accent.

- Bright: `#F2C230`
- Soft: `#FFE08A`
- Deep: `#6B4F00`
- Black: `#1A1404`

### Void
The shared dark foundation.

- Base: `#070709`
- Raised: `#101014`
- Surface: `#1A1A21`
- Elevated: `#2A2A33`

## Typography

- **Syne 800** — titles, names, and high-level labels.
- **Inter 400** — body text, descriptions, and reading.
- **JetBrains Mono** — code, technical values, status lines, and system output.

## Logo direction

The core mark is a biological cell divided into three lobes, one for each vault. Gold membranes meet at a central Hostcore node. Tendrils extend outward to represent private connectivity. Each vault can be emphasized independently while the other lobes remain in their dark variants.

Use the full-color mark on dark backgrounds where all three identities need to be visible. Use a single-color gold mark for restrained security or Hostcore contexts. Do not imitate or reference third-party comic-book character designs, emblems, eye shapes, or lettering.

## Interface rules

1. Start screens on Void black; use a vault's own black variant for its workspace background.
2. Use each vault's bright color for its active identity, selected navigation, and key actions.
3. Use gold only for Hostcore, Membrane boundaries, and cross-vault warnings.
4. Keep vault boundaries visually explicit. Do not imply that an agent or service can cross a boundary without authorization.
5. Maintain readable contrast, visible focus states, and non-color status labels.
6. Use consistent spacing, component geometry, and icon stroke weights across desktop, mobile, and cloud interfaces.

## Privacy and naming

- **Personal//Work** is the canonical public-facing name for the pink vault.
- Do not place personal names, handles, email addresses, or other identifying details in public brand assets, screenshots, sample data, or documentation.
- Use synthetic names and clearly fictional status values in examples.
- Keep private account identifiers and internal labels out of public-facing screenshots and marketing materials.

## CSS tokens

```css
:root {
  --sym-bright: #9D5CFF;
  --sym-soft: #CDAEFF;
  --sym-deep: #3F1E73;
  --sym-black: #130A22;

  --personal-work-bright: #FF4FA0;
  --personal-work-soft: #FFA8CF;
  --personal-work-deep: #6E1243;
  --personal-work-black: #1C0812;

  --graft-bright: #5FE36B;
  --graft-soft: #B4F5B8;
  --graft-deep: #1C5E25;
  --graft-black: #08170A;

  --membrane-bright: #F2C230;
  --membrane-soft: #FFE08A;
  --membrane-deep: #6B4F00;
  --membrane-black: #1A1404;

  --void: #070709;
  --void-raised: #101014;
  --void-surface: #1A1A21;
  --void-elevated: #2A2A33;
}
```
