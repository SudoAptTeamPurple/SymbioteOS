# SymbioteOS Brand Kit

> One host. One bonded phone. Tendrils reaching everywhere. One cloud dashboard. A gold membrane protecting three vaults.

This is the visual identity and asset reference. Names and colors match `4.Knowledge/Brand/Brand-Kit.md`; if the two disagree, that file wins. It preserves the original brand architecture while avoiding personal identifiers and private-only labels in public materials.

## Ecosystem

| Part | Name | Role |
|---|---|---|
| Central host | **Hostcore** | The computer where the system, services, vaults, and backups live. |
| Bonded phone | **Remora** | The mobile device. It bonds to Hostcore and reaches only approved services, never the admin side. |
| Private network | **Tendrils** | Private links connecting Hostcore to approved devices. |
| Dashboard | **Colony** | The face of Hostcore: one dashboard for services and the state of each vault, reached over Tendrils. |
| Security boundary | **Membrane** | The gold guardrail separating the three vaults and controlling authorized crossings. |
| Recovery drive | **Spore** | A portable flash drive for recovery or isolated experiments, kept separate from Hostcore credentials and vault access. |

## Three vault identities

Each vault has one bright color plus three darker steps, ending in a black variant for backgrounds.

### Symbiote OS
The main vault: system, code, apps, and infrastructure.

- Bright: `#9D5CFF`
- Soft: `#CDAEFF`
- Deep: `#3F1E73`
- Black: `#130A22`

### Work/Personal
The human vault: work and personal planning. Private and local only; real content is never published.

- Bright: `#F08A24`
- Soft: `#F7C98A`
- Deep: `#6A3A0A`
- Black: `#1A1006`

### Symbiote Colony
The cloud vault, also called Colony: server, network, services, backups, and client access. **Remora is the phone, not the name of this vault.**

- Bright: `#E24A4A`
- Soft: `#F2A6A6`
- Deep: `#6E1A1A`
- Black: `#1A0909`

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
- Wordmarks: **SymbioteOS** and **Symbiote Colony**.

Use the full-color mark on dark backgrounds when all three vault identities need to be visible. Do not imitate third-party comic-book character designs, emblems, eye shapes, or lettering.

## Interface rules

1. Every screen starts on Void black; each vault uses its own black variant as its workspace background.
2. Use a vault's bright color for its active identity, selected navigation, and key actions.
3. Use gold only for Hostcore, Membrane boundaries, and cross-vault warnings.
4. Show the Membrane between vaults. Agents and services must not appear to cross boundaries without explicit authorization.
5. Symbiote Colony may show the state of all vaults, but dashboard visibility does not imply cross-vault access.
6. Remora is represented as a bonded device with approved-only reach, not as a fourth vault.
7. Maintain readable contrast, visible focus states, and status labels that do not rely on color alone.
8. Keep component geometry, spacing, and icon stroke weights consistent across desktop, mobile, and cloud interfaces.

## Privacy and naming

- **Work/Personal** is the public-facing name for the orange vault. Do not use earlier names in public brand assets or documentation.
- **Remora** is the public-facing name for the bonded phone/device.
- **Symbiote Colony** (Colony for short) is the public-facing name for the red vault and its dashboard.
- Do not put personal names, handles, email addresses, account identifiers, or identifying sample data in public assets, screenshots, or docs.
- Use synthetic names and clearly fictional status values in examples.

## CSS tokens

```css
:root {
  --os-bright: #9D5CFF;
  --os-soft: #CDAEFF;
  --os-deep: #3F1E73;
  --os-black: #130A22;

  --work-bright: #F08A24;
  --work-soft: #F7C98A;
  --work-deep: #6A3A0A;
  --work-black: #1A1006;

  --cloud-bright: #E24A4A;
  --cloud-soft: #F2A6A6;
  --cloud-deep: #6E1A1A;
  --cloud-black: #1A0909;

  --gold-bright: #F2C230;
  --gold-soft: #FFE08A;
  --gold-deep: #6B4F00;
  --gold-black: #1A1404;

  --void-void: #070709;
  --void-surface: #101014;
  --void-raised: #1A1A21;
  --void-line: #2A2A33;
  --status-online: #B4F5B8;
  --ink: #F3EFF8;
  --muted: #A9A3B5;
}
```

SymbioteOS brand kit · public reference · dark mode.


## Refreshed emblem direction

The primary mark is now a tri-vault Hostcore emblem: three organic-mechanical chambers surround one central gold Hostcore node inside a gold Membrane ring. Purple is Symbiote OS, orange is Work/Personal, and red is Symbiote Colony. Gold represents Hostcore and the security boundary, never a fourth vault.

Use restrained gradients and internal vein details to create depth while keeping the outer silhouette clear. The standalone emblem is the preferred compact mark; use the wordmark lockup when the full product name is needed. Small-size assets intentionally simplify detail. Avoid busy backgrounds and excessive glow in interface contexts.

The refreshed primary mark, logo variants, app icon, favicon, ecosystem map, and desktop/mobile wallpapers are maintained as editable SVG assets in this repository.
