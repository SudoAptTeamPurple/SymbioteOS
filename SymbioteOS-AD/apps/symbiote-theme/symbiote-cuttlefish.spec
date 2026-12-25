Name:           symbiote-cuttlefish
Version:        1.0.1
Release:        1
Summary:        The SymbioteOS look for the whole GNOME desktop
# Shell stylesheet: GPL-2.0-or-later. GTK 3 theme: LGPL-2.1. Fonts: OFL-1.1.
License:        GPL-2.0-or-later AND LGPL-2.1-only AND OFL-1.1
URL:            https://github.com/SudoAptTeamPurple/SymbioteOS
Source0:        %{name}-%{version}.tar.gz
BuildArch:      noarch
# The name until 1.0.0. Its folders and the saved look keep it, so an update finds them.
Provides:       symbiote-theme = %{version}-%{release}
Obsoletes:      symbiote-theme < %{version}-%{release}

Requires:       bash dconf python3
Requires:       gnome-shell >= 49
Requires:       gnome-shell-extension-user-theme
Requires:       gnome-shell-extension-dash-to-dock
Requires:       gnome-extensions-app
Requires:       adwaita-icon-theme hicolor-icon-theme
# Lets Firefox install extensions from extensions.gnome.org
Recommends:     gnome-browser-connector

%description
One look for GNOME Shell, the dock, GTK 3 and GTK 4 apps, icons, the terminal, fonts and wallpaper,
in the SymbioteOS brand colors. Nothing changes until a user runs "symbiote-cuttlefish apply", and
"symbiote-cuttlefish undo" puts back what they had. It brings the two GNOME extensions it needs and
GNOME's Extensions app to manage them.

%prep
%autosetup

%install
mkdir -p %{buildroot}%{_datadir}/{themes,icons,backgrounds/symbiote,gnome-background-properties,fonts/symbiote-theme} %{buildroot}%{_bindir}
cp -r themes/Symbiote %{buildroot}%{_datadir}/themes/
cp -r icons/Symbiote %{buildroot}%{_datadir}/icons/
cp -r symbiote-theme %{buildroot}%{_datadir}/
cp backgrounds/*.png %{buildroot}%{_datadir}/backgrounds/symbiote/
cp symbiote-backgrounds.xml %{buildroot}%{_datadir}/gnome-background-properties/symbiote.xml
mkdir -p %{buildroot}%{_datadir}/gtksourceview-5/styles
cp symbiote-scheme.xml %{buildroot}%{_datadir}/gtksourceview-5/styles/symbiote.xml
cp fonts/*.ttf %{buildroot}%{_datadir}/fonts/symbiote-theme/
install -m755 symbiote-theme.sh %{buildroot}%{_bindir}/symbiote-cuttlefish
ln -s symbiote-cuttlefish %{buildroot}%{_bindir}/symbiote-theme

%files
%license licenses/*
%{_bindir}/symbiote-cuttlefish
%{_bindir}/symbiote-theme
%{_datadir}/themes/Symbiote
%{_datadir}/icons/Symbiote
%{_datadir}/symbiote-theme
%{_datadir}/backgrounds/symbiote
%{_datadir}/gnome-background-properties/symbiote.xml
%{_datadir}/fonts/symbiote-theme
%{_datadir}/gtksourceview-5/styles/symbiote.xml

%changelog
* Thu Dec 24 2026 SymbioteOS <noreply@users.noreply.github.com> - 1.0.1-1
- Renamed from symbiote-theme

* Thu Dec 24 2026 SymbioteOS <noreply@users.noreply.github.com> - 1.0.0-1
- First version
