%global nautilus 47.6
%global prefix_dir /opt/symbiote-files
%global debug_package %{nil}
# The library sits in the program's own folder, on purpose.
%global __brp_check_rpaths %{nil}
%global __requires_exclude ^libnautilus-extension\\.so
%global __provides_exclude ^libnautilus-extension\\.so

Name:           symbiote-rhizome
Version:        2.0.1
Release:        1
Summary:        File manager based on GNOME Files, with a wall between the three vaults
License:        GPL-3.0-or-later AND LGPL-2.1-or-later AND CC0-1.0
URL:            https://github.com/SudoAptTeamPurple/SymbioteOS
# GNOME Files with the changes that RHEL 10 makes, as build.sh fetches them.
Source0:        nautilus-%{nautilus}-rhel.tar.gz
Source1:        rename.sh
Source2:        symbiote.patch

BuildRequires:  desktop-file-utils gcc gettext git-core meson
BuildRequires:  pkgconfig(glib-2.0) pkgconfig(gnome-autoar-0) pkgconfig(gnome-desktop-4)
BuildRequires:  pkgconfig(gsettings-desktop-schemas) pkgconfig(gtk4) pkgconfig(json-glib-1.0)
BuildRequires:  pkgconfig(libadwaita-1) pkgconfig(libportal) pkgconfig(libportal-gtk4)
BuildRequires:  pkgconfig(libselinux) pkgconfig(tracker-sparql-3.0) pkgconfig(x11)
BuildRequires:  pkgconfig(wayland-client)

# The name until 2.0.0. The program, its folders and its settings still use it, so an update finds them.
Provides:       symbiote-files = %{version}-%{release}
Obsoletes:      symbiote-files < %{version}-%{release}

Requires:       gvfs%{_isa}
Requires:       gsettings-desktop-schemas
Requires:       hicolor-icon-theme
# For the settings of the system's search index.
Requires:       tracker-miners

%description
Symbiote Rhizome browses, copies, moves, compresses and extracts files. It is GNOME Files
(Nautilus), changed for SymbioteOS: the three vaults have their own place and color, and
taking files from one vault to another needs approval every time. It installs beside GNOME
Files and keeps its own settings. It is not made or endorsed by the GNOME Project.

%prep
%setup -q -n nautilus-%{nautilus}
git init -q .
git add -A
bash %{SOURCE1}
git apply %{SOURCE2}

%build
%global _prefix %{prefix_dir}
export LDFLAGS="-Wl,-rpath,%{prefix_dir}/lib"
meson setup build --prefix=%{prefix_dir} --libdir=lib --bindir=bin --datadir=share --buildtype=plain \
  -Dextensions=false -Dintrospection=false -Dtests=none -Dcloudproviders=false -Dselinux=true
ninja -C build

%install
DESTDIR=%{buildroot} meson install -C build --no-rebuild --quiet
cd %{buildroot}%{prefix_dir}
mv bin/nautilus bin/symbiote-files
rm -rf bin/nautilus-autorun-software include lib/pkgconfig share/dbus-1 share/gnome-shell share/localsearch3 share/man
rm -f share/applications/nautilus-autorun-software.desktop share/applications/mimeinfo.cache
rm -f share/icons/hicolor/icon-theme.cache share/glib-2.0/schemas/gschemas.compiled
mkdir -p %{buildroot}/usr/share/glib-2.0 %{buildroot}/usr/share/licenses/%{name} %{buildroot}/usr/bin
sed -i 's#/bin/nautilus #/bin/symbiote-files #' share/applications/*.desktop
mv share/applications share/icons share/metainfo %{buildroot}/usr/share/
mv share/glib-2.0/schemas %{buildroot}/usr/share/glib-2.0/
rmdir share/glib-2.0
cp %{_builddir}/nautilus-%{nautilus}/LICENSE %{buildroot}/usr/share/licenses/%{name}/
ln -s %{prefix_dir}/bin/symbiote-files %{buildroot}/usr/bin/symbiote-files
ln -s symbiote-files %{buildroot}/usr/bin/symbiote-rhizome

%check
desktop-file-validate %{buildroot}/usr/share/applications/os.symbiote.Files.desktop

%files
%license /usr/share/licenses/%{name}/LICENSE
%{prefix_dir}
/usr/bin/symbiote-files
/usr/bin/symbiote-rhizome
/usr/share/applications/os.symbiote.Files.desktop
/usr/share/glib-2.0/schemas/os.symbiote.files.gschema.xml
/usr/share/icons/hicolor/scalable/apps/os.symbiote.Files.svg
/usr/share/icons/hicolor/symbolic/apps/os.symbiote.Files-symbolic.svg
/usr/share/metainfo/os.symbiote.Files.metainfo.xml
