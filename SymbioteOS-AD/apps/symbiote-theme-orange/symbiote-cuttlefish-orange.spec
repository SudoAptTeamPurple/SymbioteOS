Name:           symbiote-cuttlefish-orange
Version:        1.0.0
Release:        1
Summary:        The SymbioteOS look for the whole GNOME desktop, in orange
# Shell stylesheet: GPL-2.0-or-later. GTK 3 theme: LGPL-2.1. Fonts: OFL-1.1.
License:        GPL-2.0-or-later AND LGPL-2.1-only AND OFL-1.1
URL:            https://github.com/SudoAptTeamPurple/SymbioteOS
Source0:        %{name}-%{version}.tar.gz
BuildArch:      noarch

Requires:       /usr/bin/bash bash dconf python3
Requires:       gnome-shell >= 49
Requires:       gnome-shell-extension-user-theme
Requires:       gnome-shell-extension-dash-to-dock
Requires:       gnome-extensions-app
Requires:       adwaita-icon-theme hicolor-icon-theme

%description
The orange version of the SymbioteOS desktop look: GNOME Shell, the dock, GTK 3 and GTK 4 apps, icons,
the terminal, fonts and wallpaper. It shares no file with the purple theme, so one account can be purple
while another is orange. Nothing changes until a user runs "symbiote-cuttlefish-orange apply", only that
user's account changes, and "symbiote-cuttlefish-orange undo" puts back what they had.

%prep
%autosetup

%install
d=%{buildroot}%{_datadir}
mkdir -p $d/{backgrounds/symbiote-orange,gnome-background-properties,fonts} %{buildroot}%{_bindir}
cp -r themes icons gtksourceview-5 %{name} $d/
cp -r fonts $d/fonts/%{name}
cp backgrounds/*.png $d/backgrounds/symbiote-orange/
cp symbiote-orange-backgrounds.xml $d/gnome-background-properties/symbiote-orange.xml
install -m755 command.sh %{buildroot}%{_bindir}/%{name}

%files
%license licenses/*
%{_bindir}/%{name}
%{_datadir}/themes/Symbiote-Orange
%{_datadir}/icons/Symbiote-Orange
%{_datadir}/%{name}
%{_datadir}/backgrounds/symbiote-orange
%{_datadir}/gnome-background-properties/symbiote-orange.xml
%{_datadir}/fonts/%{name}
%{_datadir}/gtksourceview-5/styles/symbiote-orange.xml

%changelog
* Fri Dec 25 2026 SymbioteOS <noreply@users.noreply.github.com> - 1.0.0-1
- First version, made from symbiote-theme 1.0.0
