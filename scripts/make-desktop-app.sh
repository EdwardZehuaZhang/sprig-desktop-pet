#!/bin/sh
# Builds ~/Desktop/Sprig.app: a tiny double-clickable launcher that starts this
# folder's copy of the pet (no Terminal window, no second copy if he is running;
# main.cjs takes care of that with a single instance lock). Run it again if the
# folder moves.
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
APP="${1:-$HOME/Desktop/Sprig.app}"
rm -rf "$APP"
# Start Electron directly (not through node_modules/.bin, which needs node on
# the PATH) and detach it, so the launcher can finish straight away.
osacompile -o "$APP" -e "do shell script \"nohup '$REPO/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron' '$REPO' >/dev/null 2>&1 &\""
cp "$REPO/assets/Sprig.icns" "$APP/Contents/Resources/applet.icns"
# The launcher only runs for a moment, so keep it out of the Dock.
/usr/libexec/PlistBuddy -c "Add :LSUIElement bool true" "$APP/Contents/Info.plist" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Set :CFBundleName Sprig" "$APP/Contents/Info.plist"
xattr -cr "$APP"
codesign --force --sign - "$APP" >/dev/null 2>&1 || true
touch "$APP"
echo "Built $APP"
