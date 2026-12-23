---
type: reference
created: 2026-12-23
tags: [brand]
---

# SymbioteOS brand kit

One host, one bonded phone, tendrils reaching everywhere, a colony you can see it all from, a spore that carries a portable boot, and a gold membrane that keeps three vaults apart.

An original look for your home server and phone system, made for dark screens. Tap any color to copy its code.

[The six parts](#parts) [Vault colors](#palette) [Colony](#colony) [Logo](#logo) [Type](#type) [Naming rules](#rules) [Color tokens](#tokens)

## The six parts

Each part of the system has its own name, its own job and its own color.

### Hostcore

The computer

The host the whole system lives in. Every vault, service and backup has its home here.

### Remora

The phone

Bonds to Hostcore and travels with you. It reaches only the services you approve, never the admin side.

### Tendrils

The tailnet (Tailscale)

The private links that reach from the host to every device. Nothing travels outside them.

### Colony

The cloud vault and dashboard (Symbiote Colony)

The face of Hostcore: one dashboard for photos, media, local AI and the state of each vault, reached only over Tendrils. It is also the Symbiote Colony vault for server, network, service, and backup work.

### Membrane

The guardrails

The gold wall that keeps Symbiote OS, Symbiote Colony, and Work/Personal apart, so one vault’s agents never touch another’s.

### Spore

The recovery flash drive

A portable boot drive for recovery or isolated experimentation. It stays separate from Hostcore credentials and normal vault access.

## Vault colors

Every vault gets one bright color plus three darker steps, ending in a black variant for backgrounds. Gold belongs only to the membrane and the host, so it always means a wall or the core.

### Symbiote OS

The system vault: your OS, code, tools, docs, and apps.

### Symbiote Colony

The cloud vault (Colony): server, network, services, backups, and client access.

### Work/Personal

The human vault: work and personal planning. Private/local by default.

### Membrane gold

Walls, the host core and crossing warnings.

### Void

The shared dark base under every vault.

## Colony

The dashboard keeps the Symbiote Colony name. It sits on Void black with the gold membrane running between the vaults, and each vault panel uses its own black variant, so you always know whose space you're looking at.

**symbiotecolony** *Membrane sealed*

**Photos** Running

**Media** Running

**Local AI** Running

**Backups** Last run Sunday

### Symbiote OS

notes synced · agents: 2 inside

### Symbiote Colony

services: 4 · agents: 1 inside

### Work/Personal

tasks: 3 · private vault

Sample layout with made-up status lines.

## Logo

A single cell split into three lobes, one per vault. Gold walls meet at the host core in the middle, and a tendril reaches out from each lobe to the network. Each vault has its own badge, with its lobe lit and the others in their black variants.

Full color

Gold, one color

Symbiote OS vault

Symbiote Colony vault

Work/Personal vault

symbioteOS

symbiotecolony

## Type

Syne for names and titles, Inter for reading, JetBrains Mono for code and status. All three are free Google Fonts.

Hostcore

Syne 800 for titles and names

Remora bonds to Hostcore and reaches the three vaults over Tendrils.

Inter 400 for body text

membrane: sealed · tendrils: 3 linked

JetBrains Mono for code and status lines

## Naming rules

- **Original only.** The SymbioteOS repo is public, so the kit uses no Marvel character names, emblems, white eye shapes or comic lettering. The idea of a host and a symbiote is general biology, and that's what the look draws on.
- **The Hive stays.** The Hive is the name for the whole 3-vault system.
- **Vault names are the system map.** Symbiote OS, Symbiote Colony, and Work/Personal are the three vaults. Symbiote Colony is also called Colony.
- **Phone name.** The phone is **Remora** (public). It bonds to Hostcore and travels with you.
- **Network and boundary names.** Tendrils = Tailscale tailnet. Membrane = guardrails/boundaries.
- **Portable boot media.** Spore = the portable flash drive (recovery/isolated experimentation). Keep it separate from Hostcore credentials and normal vault access.
- **Gold means a wall.** Use gold for the membrane, the host core and warnings about crossing between vaults. Don't use it as decoration.
- **Dark first.** Every screen starts on Void black. A vault's black variant is its own background, so you can tell which vault you're in at a glance.
- **Work/Personal is private.** Do not publish real Work/Personal content, tasks, journals, or logs in the public repo. Public examples must be templates only.

## Color tokens

See also: `4.Knowledge/Brand/tokens.css`.


Ready to paste into CSS, a Hyprland theme or the launcher.

```
:root{
  /* Symbiote OS (purple) */
  --os-bright: #9D5CFF;
  --os-soft: #CDAEFF;
  --os-deep: #3F1E73;
  --os-black: #130A22;

  /* Symbiote Colony (red) */
  --cloud-bright: #E24A4A;
  --cloud-soft: #F2A6A6;
  --cloud-deep: #6E1A1A;
  --cloud-black: #1A0909;

  /* Work/Personal (orange, private vault) */
  --work-bright: #F08A24;
  --work-soft: #F7C98A;
  --work-deep: #6A3A0A;
  --work-black: #1A1006;

  /* Membrane / Host */
  --gold-bright: #F2C230;
  --gold-soft: #FFE08A;
  --gold-deep: #6B4F00;
  --gold-black: #1A1404;

  /* Shared base */
  --void-void: #070709;
  --void-surface: #101014;
  --void-raised: #1A1A21;
  --void-line: #2A2A33;
  --ink: #F3EFF8;
  --muted: #A9A3B5;
}
```

SymbioteOS brand kit, version 2. Dark mode only.
