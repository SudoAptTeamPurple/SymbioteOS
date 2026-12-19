# SymbioteOS Brand Kit

> One host. One bonded phone. Tendrils reaching everywhere. One cloud dashboard. A gold membrane protecting three vaults.

This is the canonical public-facing visual identity reference. It preserves the original brand architecture while avoiding personal identifiers and private-only labels in public materials.

## Ecosystem

| Part | Name | Role |
|---|---|---|
| Central host | **Hostcore** | The computer where the system, services, vaults, and backups live. |
| Bonded phone | **Graft** | The mobile device. It bonds to Hostcore and reaches only approved services, never the admin side. |
| Private network | **Tendrils** | Private links connecting Hostcore to approved devices. |
| Dashboard | **Symbiote Cloud** | The face of Hostcore: one dashboard for services and the state of each vault, reached over Tendrils. |
| Security boundary | **Membrane** | The gold guardrail separating the three vaults and controlling authorized crossings. |

## Three vault identities

Each vault has one bright color plus three darker steps, ending in a black variant for backgrounds. The public brand kit uses a descriptive label for the green vault rather than exposing its private internal name.

### Symbiote
The main vault: system, code, apps, and infrastructure.

- Bright: `#9D5CFF`
- Soft: `#CDAEFF`
- Deep: `#3F1E73`
- Black: `#130A22`

### Personal//Work
The creative and personal workspace: private projects, publishing, and brand work.

- Bright: `#FF4FA0`
- Soft: `#FFA8CF`
- Deep: `#6E1243`
- Black: `#1C0812`

### Mobile vault
The green vault identity for the phone-facing workspace. **Graft is the phone/device name, not the name of this vault.**

- Bright: `#5FE36B`
- Soft: `#B4F5B8`
- Deep: `#1C5E25`
- Black: `#08170A`

## Shared palette

### Membrane gold and Hostcore
Gold belongs only to the membrane, the host core, and warnings about crossing between vaults. It is never decorative.

- Bright: `#F2C230`
- Soft: `#FFE08A`
- Deep: `#6B4F00`
- Black: `#1A1404`

### Void
The shared dark base under every vault.

- Void: `#070709`
- Surface: `#101014`
- Raised: `#1A1A21`
- Line: `#2A2A33`

## Typography and spacing

- **Syne 800** — names, titles, and headlines.
- **Inter 400** — body text and reading.
- **JetBrains Mono** — code and status lines.
- **8px spacing grid** — use multiples of 8px for layout rhythm, with smaller 4px optical adjustments only when needed.

All three typefaces are available through Google Fonts.

## Logo system

The primary mark is one biological cell split into three lobes, one per vault. Gold walls meet at the central Hostcore node; one tendril reaches outward from each lobe to the network.

Required variants:
- Full color: all three lobes illuminated.
- Gold monochrome: Hostcore, security, or restrained single-color use.
- Vault badge: one lobe illuminated while the other two use their black variants.
- Wordmarks: **SymbioteOS** and **Symbiote Cloud**.

Use the full-color mark on dark backgrounds when all three vault identities need to be visible. Do not imitate third-party comic-book character designs, emblems, eye shapes, or lettering.

## Interface rules

1. Every screen starts on Void black; each vault uses its own black variant as its workspace background.
2. Use a vault's bright color for its active identity, selected navigation, and key actions.
3. Use gold only for Hostcore, Membrane boundaries, and cross-vault warnings.
4. Show the Membrane between vaults. Agents and services must not appear to cross boundaries without explicit authorization.
5. Symbiote Cloud may show the state of all vaults, but dashboard visibility does not imply cross-vault access.
6. Graft is represented as a bonded device with approved-only reach, not as a fourth vault.
7. Maintain readable contrast, visible focus states, and status labels that do not rely on color alone.
8. Keep component geometry, spacing, and icon stroke weights consistent across desktop, mobile, and cloud interfaces.

## Privacy and naming

- **Personal//Work** is the canonical public-facing name for the pink vault. Do not use the previous name in public brand assets or documentation.
- **Graft** is the public-facing name for the bonded phone/device.
- Use **Mobile vault** as the public-facing label for the green vault.
- Do not put personal names, handles, email addresses, account identifiers, or identifying sample data in public assets, screenshots, or docs.
- Use synthetic names and clearly fictional status values in examples.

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

  --mobile-bright: #5FE36B;
  --mobile-soft: #B4F5B8;
  --mobile-deep: #1C5E25;
  --mobile-black: #08170A;

  --membrane-bright: #F2C230;
  --membrane-soft: #FFE08A;
  --membrane-deep: #6B4F00;
  --membrane-black: #1A1404;

  --void: #070709;
  --void-surface: #101014;
  --void-raised: #1A1A21;
  --void-line: #2A2A33;
  --ink: #F3EFF8;
  --muted: #A9A3B5;
}
```

SymbioteOS brand kit · public reference · dark mode.


## Refreshed emblem direction

The primary mark is now a tri-vault Hostcore emblem: three organic-mechanical chambers surround one central gold Hostcore node inside a gold Membrane ring. Purple is Symbiote, pink is Personal//Work, and green is the Mobile vault. Gold represents Hostcore and the security boundary, never a fourth vault.

Use restrained gradients and internal vein details to create depth while keeping the outer silhouette clear. The standalone emblem is the preferred compact mark; use the wordmark lockup when the full product name is needed. Small-size assets intentionally simplify detail. Avoid busy backgrounds and excessive glow in interface contexts.

The refreshed primary mark, logo variants, app icon, favicon, ecosystem map, and desktop/mobile wallpapers are maintained as editable SVG assets in this repository.
