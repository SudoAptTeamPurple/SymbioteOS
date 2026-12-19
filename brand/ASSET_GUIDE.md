# SymbioteOS Asset Package

Canonical public brand assets for the SymbioteOS ecosystem. The current visual system is built around the tri-vault Hostcore emblem: three illuminated chambers held inside one gold Membrane.

## Files

| Asset | Path | Intended use |
|---|---|---|
| Brand rules and naming | BRAND_KIT.md | Source of truth for identity, terminology, colors, and usage |
| Design tokens | brand/tokens.css | CSS color and type tokens |
| Shared UI styles | brand/components.css | Reusable cards, buttons, statuses, and membrane boundaries |
| Primary emblem | brand/assets/symbioteos-mark.svg | Standalone tri-vault Hostcore symbol |
| Logo variants | brand/assets/logo-variants.svg | Primary wordmark, emblem, monochrome and compact concepts |
| App icon | brand/assets/app-icon.svg | Rounded-square app launcher artwork |
| Favicon | brand/assets/favicon.svg | Simplified small-format mark |
| Ecosystem map | brand/assets/ecosystem-map.svg | Architecture and onboarding |
| Cloud dashboard | brand/assets/symbiote-cloud-dashboard-concept.svg | UI direction reference |
| Desktop wallpaper | brand/wallpapers/symbioteos-desktop.svg | 16:9 and wider displays; vector master |
| Mobile wallpaper | brand/wallpapers/symbioteos-mobile.svg | Portrait phone displays; vector master |

## New visual direction

- The three lobes are always purple (Symbiote), pink (Personal//Work), and green (Mobile vault).
- The gold ring and central node represent the Membrane and Hostcore; gold is structural, not a fourth vault.
- Organic vein details suggest living connections; the overall silhouette remains geometric enough to read as a software identity.
- The emblem is designed to work without the wordmark. Use the horizontal lockup when the full name is required.
- The detailed glow treatment is not the only logo; small-size assets use simplified fills and reduced detail.

## Identity rules

- Purple #9D5CFF: Symbiote system/code/apps vault.
- Pink #FF4FA0: Personal//Work private/creative/work vault.
- Green #5FE36B: Mobile vault color identity.
- Gold #F2C230: Hostcore and Membrane security boundary only.
- Void #070709: shared dark foundation.
- Graft is the bonded phone/device, not the green vault.
- Symbiote Cloud is the unified dashboard; dashboard visibility is not vault access.

## Export guidance

SVG files are the editable vector masters. Export raster copies from the SVG at the target platform's required dimensions:
- App icon: 1024×1024 master, then platform-specific sizes and safe zones.
- Favicon: 16×16, 32×32, and 48×48 PNG/ICO as needed.
- Desktop wallpaper: 3840×2160 or the target display ratio.
- Mobile wallpaper: crop/scale to the target device aspect ratio, keeping the central mark inside the safe area.

Use SVG masters for further editing. Do not stretch a raster export. Do not put personal identifiers or real account data in public screenshots.

## Production handoff checks

- Confirm final logo geometry and legibility at 16px, 32px, 48px, and 256px.
- Verify color contrast for text and interactive controls on actual target displays.
- Validate SVG rendering in target browsers and launchers.
- Create platform-specific PNG/ICO exports and font files/licenses if deployment requires self-hosted fonts.
- Replace legacy brand labels in product UI only after product-owner approval.
