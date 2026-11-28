#!/usr/bin/env bash
set -euo pipefail

echo "=== Vira Tunnel Pro — APK Packager ==="

# 1. Clean & build web bundle (< 1 MB)
npm install
npm run build
rm -rf dist/assets/aistudio

# 2. Install Capacitor if missing & init android project
if ! node -e "require.resolve('@capacitor/android')" >/dev/null 2>&1; then
  npm install @capacitor/core @capacitor/cli @capacitor/android
fi

if [ ! -d "android" ]; then
  npx cap add android
fi

# 3. Copy native VpnService & Capacitor plugin files (Java)
PKG_DIR="android/app/src/main/java/com/viratunnel/pro"
mkdir -p "$PKG_DIR"
mkdir -p "android/app/src/main/jniLibs/arm64-v8a"

cp android-native/AndroidManifest.xml android/app/src/main/AndroidManifest.xml
cp android-native/MainActivity.java "$PKG_DIR/MainActivity.java"
cp android-native/ViraVpnPlugin.java "$PKG_DIR/ViraVpnPlugin.java"
cp android-native/ViraVpnService.java "$PKG_DIR/ViraVpnService.java"

# 4. Sync web assets into Android project
npx cap sync android

# 5. Build Debug APK ready to install
cd android
chmod +x gradlew
./gradlew assembleDebug

echo ""
echo "APK berhasil dibuat:"
echo "  android/app/build/outputs/apk/debug/app-debug.apk"
