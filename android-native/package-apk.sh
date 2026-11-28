#!/usr/bin/env bash
set -euo pipefail

echo "=== Vira Tunnel Pro — APK Packager ==="

# 1. Clean & build web bundle (< 1 MB)
npm install --legacy-peer-deps
npm run build
rm -rf dist/assets/aistudio

# 2. Install Capacitor if missing & init android project
if ! node -e "require.resolve('@capacitor/android')" >/dev/null 2>&1; then
  npm install --legacy-peer-deps @capacitor/core @capacitor/cli @capacitor/android
fi

if [ ! -d "android" ]; then
  npx cap add android
fi

# 3. Copy native VpnService & Capacitor plugin files (Java)
PKG_DIR="android/app/src/main/java/com/viratunnel/pro"
mkdir -p "$PKG_DIR"
mkdir -p "android/app/src/main/jniLibs/arm64-v8a"

cp android-native/MainActivity.java "$PKG_DIR/MainActivity.java"
cp android-native/ViraVpnPlugin.java "$PKG_DIR/ViraVpnPlugin.java"
cp android-native/ViraVpnService.java "$PKG_DIR/ViraVpnService.java"

for dir in android/app/src/main/res/mipmap-*; do
  [ -d "$dir" ] || continue
  cp public/app-icon-192.png "$dir/ic_launcher.png" 2>/dev/null || true
  cp public/app-icon-192.png "$dir/ic_launcher_round.png" 2>/dev/null || true
  cp public/app-icon-512.png "$dir/ic_launcher_foreground.png" 2>/dev/null || true
done

# 4. Safely patch generated AndroidManifest.xml with VPN permissions & service
node -e '
  const fs = require("fs");
  const p = "android/app/src/main/AndroidManifest.xml";
  let xml = fs.readFileSync(p, "utf8");
  const perms = [
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.ACCESS_WIFI_STATE",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_SPECIAL_USE",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.WAKE_LOCK"
  ];
  for (const perm of perms) {
    if (!xml.includes(perm)) {
      xml = xml.replace("<application", `<uses-permission android:name="${perm}" />\n    <application`);
    }
  }
  if (!xml.includes("ViraVpnService")) {
    const svc = `
        <service
            android:name=".ViraVpnService"
            android:exported="false"
            android:foregroundServiceType="specialUse"
            android:permission="android.permission.BIND_VPN_SERVICE">
            <intent-filter>
                <action android:name="android.net.VpnService" />
            </intent-filter>
            <property
                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="vpn_tunnel" />
        </service>`;
    xml = xml.replace("</application>", `${svc}\n    </application>`);
  }
  fs.writeFileSync(p, xml);
'

# 5. Sync web assets into Android project
npx cap sync android

# 6. Build Debug APK ready to install
cd android
chmod +x gradlew
./gradlew assembleDebug --no-daemon

echo ""
echo "APK berhasil dibuat:"
echo "  android/app/build/outputs/apk/debug/app-debug.apk"
