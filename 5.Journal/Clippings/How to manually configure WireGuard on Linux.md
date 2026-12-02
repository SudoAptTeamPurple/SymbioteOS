---
title: "How to manually configure WireGuard on Linux"
source: "https://protonvpn.com/support/wireguard-linux"
author:
published:
created: 2026-11-30
description: "In this guide, we show you how to use WireGuard on the Proton VPN Linux CLI."
tags:
  - "clippings"
---
WireGuard® is a fast, lightweight, and secure VPN protocol.

[**Learn more about WireGuard**](https://protonvpn.com/blog/what-is-wireguard/)

You can manually configure WireGuard on Linux using third-party clients. In this article, we’ll show you how to do this using:

- [NetworkManager](#NetworkManager)
- [wg-quick](#wg-quick)

However, **we strongly recommend using our official Linux GUI app or Linux CLI.** These provide the easiest way to connect to our servers and allow you to benefit from many advanced features.

On our Linux GUI app, you can [choose between the OpenVPN and WireGuard VPN protocols](https://protonvpn.com/support/how-to-change-vpn-protocols#linux). Our [Linux CLI](https://protonvpn.com/support/linux-cli) always uses WireGuard.

[**Get Proton VPN for Linux**](https://protonvpn.com/support/linux-vpn-setup/)

### Before you get started

Before you start, you’ll need to **download a Proton VPN WireGuard configuration file**.

- Sign in to [account.protonvpn.com](https://account.protonvpn.com/login), go to **Downloads** → **WireGuard configuration**, and download a WireGuard configuration file.
- WireGuard can be picky about the length of.conf names, so **please ensure the the downloaded.conf file name is under 15 characters.** You may need to rename the default suggested name to achieve this.
- All our current WireGuard configurations support IPv6 connections. If you’re using an older config file, please download a new one.

[**Learn how to download a WireGuard configuration file from Proton VPN**](https://protonvpn.com/support/wireguard-configurations/)

## NetworkManager

NetworkManager is installed by default on most Linux distributions and desktop environments, and is a more convenient way to manage your WireGuard connections than **wg-quick**.

There are two ways use NetworkManager with WireGuard:

- [Using a GUI](#gui)
- [Using the command-line (CLI)](#cli)

### Using a GUI

1\. Open a terminal and run **nm-connection-editor**. If the command doesn’t exist, install the **nm-connection-editor** package using your system’s package manager and try again.

2\. Click the **plus** button (**+**).

![NetworkManager GUI 1](https://res.cloudinary.com/dbulfrlrz/image/upload/v1772213771/wp-vpn/image-6_1722052ba3.png)

NetworkManager GUI 1

3\. Select **Import a saved VPN configuration** from the dropdown menu and click **Create** …

![NetworkManager GUI 2](https://res.cloudinary.com/dbulfrlrz/image/upload/v1772221007/wp-vpn/choose-connection-type.png)

NetworkManager GUI 2

4\. Locate the WireGuard.conf file you downloaded and click **Open**.

5\. Click **Save**.

![NetworkManager GUI 3 ](https://res.cloudinary.com/dbulfrlrz/image/upload/v1772210939/wp-vpn/image-5_17205dfa6d.png)

NetworkManager GUI 3

You can now manage your WireGuard connection directly from your desktop environment’s Network Manager GUI implementation.

![NetworkManager GUI 4](https://res.cloudinary.com/dbulfrlrz/image/upload/v1772213789/wp-vpn/image-7_172250f970.png)

NetworkManager GUI 4

To make edits to your connection in the future, run **nm-connection-editor** and click the **Edit** button.

![NetworkManager GUI 5](https://res.cloudinary.com/dbulfrlrz/images/f_auto,q_auto/v1772223151/wp-vpn/image-5-1_171432cb25/image-5-1_171432cb25.png?_i=AA)

NetworkManager GUI 5

If you’re on a desktop environment that doesn’t offer a NetworkManager GUI implementation, you can use the **nm-applet** tray GUI app for a simple way to manage your connections. Alternatively, you can use NetworkManager via the command line. Any WireGuard configs you imported via **nm-connection-editor** will be available in the terminal, and vice versa.

### Using a CLI

Open a terminal and run:

```
nmcli conn import type wireguard file [filename]
```

The filename should be the WireGuard.conf file you downloaded. For example:

```
nmcli conn import type wireguard file proton-238.conf
```

Running this command automatically connects to the Proton VPN server. To connect again, run:

```
nmcli conn up [connection]
```

For example:

```
nmcli conn up proton-UK-238
```

To disconnect, run:

```
nmcli conn down [connection]
```

For example:

```
nmcli conn down test-UK-238
```

You can list available connections using the **nmcli conn** command.

![NetworkManager CLI](https://res.cloudinary.com/dbulfrlrz/images/f_auto,q_auto/v1772213609/wp-vpn/image-8_1725412e66/image-8_1725412e66.png?_i=AA)

NetworkManager CLI

## wg-quick

**wg-quick** is the official WireGuard VPN CLI tool for Linux. It’s particularly useful if you’re running a minimal Linux distribution without NetworkManager installed.

1\. [Install](https://www.wireguard.com/install/) [wg-quick](https://www.wireguard.com/install/) for your distro.

2\. Move the configuration file you downloaded to the **/etc/wireguard/** directory.

3\. In a terminal window, enter:

```
sudo wg-quick up [the name of the configuration file, excluding the .conf suffix]
```

For example, if your configuration file is named swiss1-CH-5.conf, enter:

```
sudo wg-quick up swiss1-CH-5
```

![wg-quick 1](https://lh3.googleusercontent.com/OmTyTDyXE1wrTE-GOVjJhPcKAbGGRTs7_9pBkpO2x_x8hFNWknHP3Tuh22hloY2YVhOpFNKGQyHDQdtAlojgdzCbrDAp4xvA89PIXbqA6RQo04vOaF-7D5DFggTvM8gMrGfiOBrMREQHlWc-tb1ygIc)

wg-quick 1

Your privacy is now protected by Proton VPN! To verify that the connection is running, enter:

```
sudo wg
```

You can also visit [our free secure IP scanner](https://protonvpn.com/what-is-my-ip-address) to confirm that everything is working correctly.

![Proton VPN's IP scanner tool](https://res.cloudinary.com/dbulfrlrz/images/w_1241,h_617,c_scale/f_auto,q_auto/v1749813508/wp-vpn/image_118983532d/image_118983532d.png?_i=AA)

Proton VPN's IP scanner tool

To end the VPN session, enter:

```
sudo wg-quick down [the name of the configuration file, excluding the .conf suffix]
```

For example:

```
sudo wg-quick down swiss1-CH-5
```