package com.viratunnel.pro;

import android.app.Activity;
import android.content.Intent;
import android.net.VpnService;
import android.os.Build;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.net.InetSocketAddress;
import java.net.Socket;

@CapacitorPlugin(name = "ViraVpn")
public class ViraVpnPlugin extends Plugin {

    private String pendingConfigJson = "{}";
    private String pendingSettingsJson = "{}";

    @Override
    public void load() {
        ViraVpnService.logListener = (level, message) -> {
            JSObject data = new JSObject();
            data.put("level", level);
            data.put("message", message);
            notifyListeners("vpnLog", data);
        };
        ViraVpnService.statsListener = (tx, rx) -> {
            JSObject data = new JSObject();
            data.put("txBytes", tx);
            data.put("rxBytes", rx);
            notifyListeners("vpnStats", data);
        };
    }

    @PluginMethod
    public void startVpn(PluginCall call) {
        String configJson = call.getString("configJson", "{}");
        String settingsJson = call.getString("settingsJson", "{}");

        Intent prepareIntent = VpnService.prepare(getContext());
        if (prepareIntent != null) {
            pendingConfigJson = configJson;
            pendingSettingsJson = settingsJson;
            startActivityForResult(call, prepareIntent, "onVpnPermissionResult");
            return;
        }

        launchVpnService(configJson, settingsJson);
        JSObject res = new JSObject();
        res.put("started", true);
        call.resolve(res);
    }

    @ActivityCallback
    private void onVpnPermissionResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_OK) {
            launchVpnService(pendingConfigJson, pendingSettingsJson);
            JSObject res = new JSObject();
            res.put("started", true);
            call.resolve(res);
        } else {
            call.reject("VPN permission denied by user");
        }
    }

    private void launchVpnService(String configJson, String settingsJson) {
        Intent intent = new Intent(getContext(), ViraVpnService.class);
        intent.setAction(ViraVpnService.ACTION_START);
        intent.putExtra(ViraVpnService.EXTRA_CONFIG_JSON, configJson);
        intent.putExtra(ViraVpnService.EXTRA_SETTINGS_JSON, settingsJson);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getContext().startForegroundService(intent);
        } else {
            getContext().startService(intent);
        }
    }

    @PluginMethod
    public void stopVpn(PluginCall call) {
        Intent intent = new Intent(getContext(), ViraVpnService.class);
        intent.setAction(ViraVpnService.ACTION_STOP);
        getContext().startService(intent);
        JSObject res = new JSObject();
        res.put("stopped", true);
        call.resolve(res);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject res = new JSObject();
        res.put("connected", ViraVpnService.isRunning.get());
        call.resolve(res);
    }

    @PluginMethod
    public void pingHost(PluginCall call) {
        final String host = call.getString("host", "www.google.com");
        final int port = call.getInt("port", 443);
        new Thread(() -> {
            long start = System.currentTimeMillis();
            try (Socket socket = new Socket()) {
                socket.connect(new InetSocketAddress(host, port), 3000);
                int rtt = (int) (System.currentTimeMillis() - start);
                JSObject res = new JSObject();
                res.put("reachable", true);
                res.put("latencyMs", rtt);
                call.resolve(res);
            } catch (Exception e) {
                JSObject res = new JSObject();
                res.put("reachable", false);
                res.put("latencyMs", -1);
                res.put("error", e.getMessage());
                call.resolve(res);
            }
        }).start();
    }
}
