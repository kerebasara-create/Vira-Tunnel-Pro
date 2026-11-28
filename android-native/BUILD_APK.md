# Panduan Build APK Native Lengkap (Vira Tunnel Pro)

Semua file bridge native Android (`ViraVpnService.java`, `ViraVpnPlugin.java`, `MainActivity.java`, `AndroidManifest.xml`) dan `capacitor.config.json` sudah tersedia di proyek ini.

## 1. Build Web App (< 1 MB)
```bash
npm install
npm run build
rm -rf dist/assets/aistudio
```

## 2. Inisialisasi Platform Android via Capacitor
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
```

## 3. Salin File Native VPN ke Proyek Android
Salin isi folder `android-native/` ke proyek Android:
- `android-native/AndroidManifest.xml` -> `android/app/src/main/AndroidManifest.xml`
- `android-native/MainActivity.java` -> `android/app/src/main/java/com/viratunnel/pro/MainActivity.java`
- `android-native/ViraVpnPlugin.java` -> `android/app/src/main/java/com/viratunnel/pro/ViraVpnPlugin.java`
- `android-native/ViraVpnService.java` -> `android/app/src/main/java/com/viratunnel/pro/ViraVpnService.java`

## 4. Tambahkan Binary Core Native (`jniLibs`) - Opsional untuk Routing VPN Sistem
Letakkan binary ARM64 berikut di `android/app/src/main/jniLibs/arm64-v8a/`:
- `libxray.so`
- `libtun2socks.so`

## 5. Sync & Build APK Siap Pakai
```bash
npx cap sync android
cd android
./gradlew assembleDebug
```
Atau jalankan `npx cap open android` lalu pilih **Build → Build APK(s)** di Android Studio.
