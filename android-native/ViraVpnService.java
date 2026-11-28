package com.viratunnel.pro;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.net.TrafficStats;
import android.net.VpnService;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.os.PowerManager;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileWriter;
import java.io.InputStreamReader;
import java.util.concurrent.atomic.AtomicBoolean;

public class ViraVpnService extends VpnService {

    public static final String ACTION_START = "com.viratunnel.pro.START_VPN";
    public static final String ACTION_STOP = "com.viratunnel.pro.STOP_VPN";
    public static final String EXTRA_CONFIG_JSON = "config_json";
    public static final String EXTRA_SETTINGS_JSON = "settings_json";
    public static final String CHANNEL_ID = "vira_tunnel_vpn";
    public static final int NOTIF_ID = 1001;

    public static final AtomicBoolean isRunning = new AtomicBoolean(false);
    public static volatile LogCallback logListener = null;
    public static volatile StatsCallback statsListener = null;

    public interface LogCallback {
        void onLog(String level, String message);
    }

    public interface StatsCallback {
        void onStats(long txBytes, long rxBytes);
    }

    private ParcelFileDescriptor tunInterface = null;
    private Process xrayProcess = null;
    private Process tun2socksProcess = null;
    private PowerManager.WakeLock wakeLock = null;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String action = intent.getAction();
            if (ACTION_STOP.equals(action)) {
                stopVpn();
                return START_NOT_STICKY;
            }
            if (ACTION_START.equals(action)) {
                String configJson = intent.getStringExtra(EXTRA_CONFIG_JSON);
                String settingsJson = intent.getStringExtra(EXTRA_SETTINGS_JSON);
                startVpn(configJson != null ? configJson : "{}", settingsJson != null ? settingsJson : "{}");
                return START_STICKY;
            }
        }
        return START_NOT_STICKY;
    }

    private void emitLog(String level, String msg) {
        Log.d("ViraVpnService", "[" + level + "] " + msg);
        LogCallback cb = logListener;
        if (cb != null) {
            cb.onLog(level, msg);
        }
    }

    private void startVpn(String configJson, String settingsJson) {
        if (isRunning.get()) {
            stopVpn();
        }

        try {
            JSONObject settings = new JSONObject(settingsJson);
            String customDns = settings.optString("customDns", "1.1.1.1");
            int udpGwPort = settings.optInt("udpGwPort", 7300);
            boolean useWakeLock = settings.optBoolean("wakeLock", true);
            boolean bypassLan = settings.optBoolean("bypassLan", true);
            boolean perAppEnabled = settings.optBoolean("perAppProxyEnabled", false);
            String perAppMode = settings.optString("perAppProxyMode", "Bypass");
            JSONArray perAppList = settings.optJSONArray("perAppProxyApps");
            if (perAppList == null) perAppList = new JSONArray();

            createNotificationChannel();
            startForeground(NOTIF_ID, buildNotification("Connected • Vira Tunnel Pro"));

            if (useWakeLock) {
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ViraTunnel::CoreWakeLock");
                    wakeLock.acquire(12L * 60L * 60L * 1000L);
                }
            }

            Builder builder = new Builder()
                    .setSession("Vira Tunnel Pro")
                    .setMtu(1500)
                    .addAddress("10.0.0.2", 30)
                    .addDnsServer(customDns);

            if (bypassLan) {
                builder.addRoute("0.0.0.0", 1);
                builder.addRoute("128.0.0.0", 1);
            } else {
                builder.addRoute("0.0.0.0", 0);
            }

            try {
                builder.addDisallowedApplication(getPackageName());
            } catch (Exception ignored) {}

            if (perAppEnabled) {
                for (int i = 0; i < perAppList.length(); i++) {
                    String pkg = perAppList.optString(i);
                    if (pkg == null || pkg.trim().isEmpty() || pkg.equals(getPackageName())) continue;
                    try {
                        if ("Whitelist".equals(perAppMode)) {
                            builder.addAllowedApplication(pkg);
                        } else {
                            builder.addDisallowedApplication(pkg);
                        }
                    } catch (Exception ignored) {}
                }
            }

            tunInterface = builder.establish();
            if (tunInterface == null) {
                emitLog("ERR", "Failed to establish TUN interface (permission denied)");
                stopSelf();
                return;
            }

            isRunning.set(true);
            int tunFd = tunInterface.getFd();
            emitLog("CORE", "TUN interface up (fd=" + tunFd + ", MTU=1500, DNS=" + customDns + ")");

            File configFile = new File(getFilesDir(), "vira_core_config.json");
            try (FileWriter fw = new FileWriter(configFile)) {
                fw.write(configJson);
            }

            String nativeDir = getApplicationInfo().nativeLibraryDir;
            File xrayBin = new File(nativeDir, "libxray.so");
            File tun2socksBin = new File(nativeDir, "libtun2socks.so");

            if (xrayBin.exists()) {
                xrayProcess = new ProcessBuilder(xrayBin.getAbsolutePath(), "run", "-c", configFile.getAbsolutePath())
                        .redirectErrorStream(true)
                        .start();
                streamProcessLogs("CORE", xrayProcess);
            } else {
                emitLog("WARN", "libxray.so not found in " + nativeDir + " (bundle native binary to enable full routing)");
            }

            if (tun2socksBin.exists()) {
                tun2socksProcess = new ProcessBuilder(
                        tun2socksBin.getAbsolutePath(),
                        "--netif-ipaddr", "10.0.0.1",
                        "--netif-netmask", "255.255.255.252",
                        "--socks-server-addr", "127.0.0.1:10808",
                        "--tunmtu", "1500",
                        "--tunfd", String.valueOf(tunFd),
                        "--udpgw-remote-server-addr", "127.0.0.1:" + udpGwPort
                ).redirectErrorStream(true).start();
                streamProcessLogs("INFO", tun2socksProcess);
            }

            final int uid = getApplicationInfo().uid;
            final long baseTx = Math.max(0, TrafficStats.getUidTxBytes(uid));
            final long baseRx = Math.max(0, TrafficStats.getUidRxBytes(uid));

            new Thread(() -> {
                while (isRunning.get()) {
                    long tx = Math.max(0, TrafficStats.getUidTxBytes(uid) - baseTx);
                    long rx = Math.max(0, TrafficStats.getUidRxBytes(uid) - baseRx);
                    StatsCallback scb = statsListener;
                    if (scb != null) {
                        scb.onStats(tx, rx);
                    }
                    try {
                        Thread.sleep(1000);
                    } catch (InterruptedException ignored) {
                        break;
                    }
                }
            }).start();

        } catch (Exception e) {
            emitLog("ERR", "VPN start failed: " + e.getMessage());
            stopVpn();
        }
    }

    private void streamProcessLogs(final String tag, final Process proc) {
        new Thread(() -> {
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(proc.getInputStream()))) {
                String line;
                while (isRunning.get() && (line = reader.readLine()) != null) {
                    if (!line.trim().isEmpty()) {
                        emitLog(tag, line);
                    }
                }
            } catch (Exception ignored) {}
        }).start();
    }

    private void stopVpn() {
        isRunning.set(false);
        try { if (xrayProcess != null) xrayProcess.destroy(); } catch (Exception ignored) {}
        try { if (tun2socksProcess != null) tun2socksProcess.destroy(); } catch (Exception ignored) {}
        try { if (tunInterface != null) tunInterface.close(); } catch (Exception ignored) {}
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {}

        xrayProcess = null;
        tun2socksProcess = null;
        tunInterface = null;
        emitLog("INFO", "Native VpnService stopped");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            @SuppressWarnings("deprecation")
            boolean remove = true;
            stopForeground(remove);
        }
        stopSelf();
    }

    @Override
    public void onRevoke() {
        stopVpn();
        super.onRevoke();
    }

    @Override
    public void onDestroy() {
        stopVpn();
        super.onDestroy();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Vira Tunnel Pro VPN",
                    NotificationManager.IMPORTANCE_LOW
            );
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification(String text) {
        PendingIntent openIntent = PendingIntent.getActivity(
                this,
                0,
                new Intent(this, MainActivity.class),
                PendingIntent.FLAG_IMMUTABLE
        );
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        return builder
                .setContentTitle("Vira Tunnel Pro")
                .setContentText(text)
                .setSmallIcon(android.R.drawable.ic_lock_lock)
                .setContentIntent(openIntent)
                .setOngoing(true)
                .build();
    }
}
