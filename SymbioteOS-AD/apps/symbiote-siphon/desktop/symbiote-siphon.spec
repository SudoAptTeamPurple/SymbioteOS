%global debug_package %{nil}
%global __os_install_post %{nil}
# The player's libraries sit in the program's own folder, and nothing else may use them.
%global __provides_exclude_from ^/opt/symbiote-siphon/.*$
%global __requires_exclude ^(lib(av|sw)[a-z]+|libmpv|libplacebo|libdav1d|libflutter_linux_gtk|libapp|libsqlite3|.*_plugin|.*_library)\\.so

Name:           symbiote-siphon
Version:        %{ver}
Release:        1
Summary:        Movies, shows and music from your Jellyfin server
License:        GPL-3.0-only AND GPL-2.0-or-later AND LGPL-2.1-or-later AND BSD-2-Clause AND ISC AND OFL-1.1
URL:            https://github.com/SudoAptTeamPurple/SymbioteOS
Requires:       hicolor-icon-theme
# Flutter opens these by name, so rpm cannot see that it needs them.
Requires:       libglvnd-gles%{_isa} libglvnd-egl%{_isa} libglvnd-glx%{_isa}

%description
Symbiote Siphon plays movies, shows and music from your own Jellyfin server, and can keep
copies for offline use. It is Fladder by DonutWare with changes, and brings its own video
player (mpv and FFmpeg). It is not made or supported by DonutWare or the Jellyfin project.

%install
mkdir -p %{buildroot}/opt %{buildroot}/usr/bin %{buildroot}/usr/share/{applications,licenses} %{buildroot}/usr/share/icons/hicolor/512x512/apps
cp -r %{stage}/symbiote-siphon %{buildroot}/opt/
ln -s /opt/symbiote-siphon/symbiote-siphon %{buildroot}/usr/bin/symbiote-siphon
cp %{stage}/os.symbiote.siphon.desktop %{buildroot}/usr/share/applications/
cp %{stage}/os.symbiote.siphon.png %{buildroot}/usr/share/icons/hicolor/512x512/apps/
cp -r %{stage}/licenses %{buildroot}/usr/share/licenses/%{name}

%check
desktop-file-validate %{buildroot}/usr/share/applications/os.symbiote.siphon.desktop

%files
%license /usr/share/licenses/%{name}
/opt/symbiote-siphon
/usr/bin/symbiote-siphon
/usr/share/applications/os.symbiote.siphon.desktop
/usr/share/icons/hicolor/512x512/apps/os.symbiote.siphon.png
