---
type: reference
source: "HybridCloudConsole repo (github.com/[account-redacted]/HybridCloudConsole)"
created: 2026-11-28
tags: [symbioteos, hybridcloudconsole]
---

# HybridCloudConsole Resource Index

## System environment

- Surface Pro 4
- 8.0 GiB memory
- Intel Core i5-6300U, 4 logical CPUs
- Intel HD Graphics 520
- Debian GNU/Linux 13 (trixie)
- GNOME 48
- Wayland
- Linux 7.3.6-1-surface (linux-surface kernel; verified 2026-11-30)
- Disk: 238.5 GB NVMe (`nvme0n1`); root `/` 225G, 57G free (74% used) on 2026-11-30

## Knowledge and dashboard

- [Obsidian documentation](https://docs.obsidian.md/Home)
- [Obsidian backend overview](https://www.geeky-gadgets.com/obsidian-backend-system/)
- [GNOME developer documentation](https://developer.gnome.org/documentation/)
- [Debian documentation](https://www.debian.org/doc/)
- [Mozilla Firefox / MDN](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox)

## Development and automation

- [OpenCode documentation](https://opencode.ai/docs/)
- [VS Code documentation](https://code.visualstudio.com/Docs)
- [GitHub documentation](https://docs.github.com/en)
- [Ollama documentation](https://docs.ollama.com/index)
- [Hermes Agent documentation](https://hermes-agent.nousresearch.com/docs)
- [Open WebUI documentation](https://docs.openwebui.com/)

## Mail and private communication

- [Proton guide library](https://proton.me/blog/guides)
- [Thunderbird source documentation](https://source-docs.thunderbird.net/en/latest/)
- [AgentMail knowledge base](https://docs.agentmail.to/knowledge-base)

## Private networking

- [Tailscale documentation](https://tailscale.com/docs)
- [WireGuard installation](https://www.wireguard.com/install/)
- [WireGuard quick start](https://www.wireguard.com/quickstart/)
- [Proton VPN WireGuard configuration files](https://protonvpn.com/support/wireguard-configurations) — outbound Proton VPN profiles, not the private server tunnel.
- [Firefox DNS-over-HTTPS settings](https://support.mozilla.org/en-US/kb/firefox-dns-over-https)
- [Red Hat Hybrid Cloud Console](https://docs.redhat.com/en/documentation/red_hat_hybrid_cloud_console/1-latest/get_started-get_started_intro)

## Media and photos

- [Jellyfin documentation](https://jellyfin.org/docs/)
- [Immich quick start](https://docs.immich.app/overview/quick-start/)
- [Open Notebook getting started](https://www.open-notebook.ai/get-started)

## Resource review rules

- separate project-specific knowledge from upstream documentation;
- record why a resource is useful, not only its URL;
- verify current upstream support before adding a dependency;
- add the product version and review date for volatile setup documentation;
- keep secrets and account details in the password manager, never in this list.

## References requiring architectural verification

- Proton Mail Bridge plan, operating-system, and certificate requirements.
- Proton Calendar CalDAV support and Thunderbird interoperability.
- Proton Drive Linux synchronization and server-storage support.
- Immich database and original-media backup procedures.
- Jellyfin container permissions and restore procedure.
- Ollama model memory requirements on the Surface and server hardware.
- OpenCode permissions, providers, plugins, and MCP use.
- Radicale or another DAV server if private calendar synchronization is selected.
