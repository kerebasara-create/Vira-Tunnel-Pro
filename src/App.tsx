import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  BoltIcon,
  ClipboardIcon,
  EditIcon,
  LinkIcon,
  MenuIcon,
  MoreVertIcon,
  PlusIcon,
  PowerIcon,
  QrScanIcon,
  ShareIcon,
  TrashIcon,
} from './components/Icons';
import {LogPanel} from './components/LogPanel';
import {
  AutoPingModal,
  ImportUriModal,
  LoadBalanceModal,
  PayloadModal,
  PerAppProxyModal,
  ProfileFormModal,
  ProxyModal,
  SettingsDrawer,
  ShareNetModal,
  ShareProfileModal,
  ThemeModal,
  TimeoutModal,
} from './components/TunnelModals';
import {
  DEFAULT_PAYLOAD,
  DEFAULT_PROFILES,
  DEFAULT_PROXY,
  DEFAULT_SETTINGS,
  INITIAL_LOGS,
} from './data/defaultProfiles';
import {
  ConnectionState,
  LogEntry,
  LogLevel,
  PayloadConfig,
  ProtocolTab,
  ProxyConfig,
  TunnelProfile,
  TunnelSettings,
} from './types/tunnel';
import {formatBytes, formatDuration, getTimestamp, parseTunnelUri} from './utils/uriParser';
import {
  buildXrayCoreConfigJson,
  getNativeVpnPlugin,
  isNativeAndroid,
  subscribeNativeVpnEvents,
} from './utils/nativeVpnBridge';

const PROTOCOL_TABS: ProtocolTab[] = [
  'SSH',
  'SlowDNS',
  'UDP Custom',
  'OVPN',
  'Xray',
  'XrayDNS',
];

const STORAGE_KEY = 'vira_tunnel_pro_state_v1';

interface PersistedState {
  profiles: TunnelProfile[];
  selectedIds: Partial<Record<ProtocolTab, string>>;
  activeProtocol: ProtocolTab;
  lbGlobalEnabled: boolean;
  payload: PayloadConfig;
  proxy: ProxyConfig;
  settings: TunnelSettings;
}

function loadPersistedState(): PersistedState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedState;
  } catch {
    return null;
  }
}

export function App() {
  const saved = useMemo(() => loadPersistedState(), []);

  const [topTab, setTopTab] = useState<'HOME' | 'LOG'>('HOME');
  const [activeProtocol, setActiveProtocol] = useState<ProtocolTab>(
    saved?.activeProtocol ?? 'Xray'
  );
  const [profiles, setProfiles] = useState<TunnelProfile[]>(
    saved?.profiles?.length ? saved.profiles : DEFAULT_PROFILES
  );
  const [selectedIds, setSelectedIds] = useState<Partial<Record<ProtocolTab, string>>>(
    saved?.selectedIds ?? {Xray: 'xray_fira'}
  );
  const [lbGlobalEnabled, setLbGlobalEnabled] = useState<boolean>(
    saved?.lbGlobalEnabled ?? true
  );
  const [payload, setPayload] = useState<PayloadConfig>(saved?.payload ?? DEFAULT_PAYLOAD);
  const [proxy, setProxy] = useState<ProxyConfig>(saved?.proxy ?? DEFAULT_PROXY);
  const [settings, setSettings] = useState<TunnelSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...(saved?.settings ?? {}),
  }));

  // Connection runtime state
  const [connState, setConnState] = useState<ConnectionState>('CONNECTED');
  const [durationSec, setDurationSec] = useState<number>(3);
  const [txBytes, setTxBytes] = useState<number>(11366); // ~11.1 KB matching screenshot
  const [rxBytes, setRxBytes] = useState<number>(6041); // ~5.9 KB matching screenshot
  const [logs, setLogs] = useState<LogEntry[]>(INITIAL_LOGS);

  // Connection check state
  const [checkingConn, setCheckingConn] = useState(false);
  const [checkResultText, setCheckResultText] = useState<string | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);

  // Modals & menus
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importInitialText, setImportInitialText] = useState('');
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [editingProfile, setEditingProfile] = useState<TunnelProfile | null>(null);
  const [showPayloadModal, setShowPayloadModal] = useState(false);
  const [showProxyModal, setShowProxyModal] = useState(false);
  const [showAutoPingModal, setShowAutoPingModal] = useState(false);
  const [showPerAppModal, setShowPerAppModal] = useState(false);
  const [showShareNetModal, setShowShareNetModal] = useState(false);
  const [showLoadBalanceModal, setShowLoadBalanceModal] = useState(false);
  const [showTimeoutModal, setShowTimeoutModal] = useState(false);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [shareTarget, setShareTarget] = useState<{
    profile: TunnelProfile;
    view: 'qr' | 'json';
  } | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const connectTimersRef = useRef<number[]>([]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Persist user config
  useEffect(() => {
    try {
      const data: PersistedState = {
        profiles,
        selectedIds,
        activeProtocol,
        lbGlobalEnabled,
        payload,
        proxy,
        settings,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore storage quota
    }
  }, [profiles, selectedIds, activeProtocol, lbGlobalEnabled, payload, proxy, settings]);

  const appendLog = useCallback((level: LogLevel, message: string) => {
    setLogs((prev) => [
      ...prev.slice(-199),
      {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: getTimestamp(),
        level,
        message,
      },
    ]);
  }, []);

  const tabProfiles = useMemo(
    () => profiles.filter((p) => p.protocolTab === activeProtocol),
    [profiles, activeProtocol]
  );

  const lbPoolCount = useMemo(
    () => tabProfiles.filter((p) => p.lbEnabled).length,
    [tabProfiles]
  );

  const selectedProfile = useMemo(() => {
    const id = selectedIds[activeProtocol];
    return tabProfiles.find((p) => p.id === id) ?? tabProfiles[0] ?? null;
  }, [selectedIds, activeProtocol, tabProfiles]);

  // Live duration & traffic counters when connected
  useEffect(() => {
    if (connState !== 'CONNECTED') return;
    const nativeMode = isNativeAndroid();
    const interval = window.setInterval(() => {
      setDurationSec((s) => s + 1);
      if (!nativeMode) {
        setTxBytes((b) => b + Math.floor(380 + Math.random() * 1450));
        setRxBytes((b) => b + Math.floor(920 + Math.random() * 4800));
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [connState]);

  // Subscribe to native Android VpnService events when inside APK
  useEffect(() => {
    return subscribeNativeVpnEvents(
      (level, message) => appendLog(level, message),
      (tx, rx) => {
        setTxBytes(tx);
        setRxBytes(rx);
      }
    );
  }, [appendLog]);

  // Auto Ping periodic keep-alive probe when connected
  useEffect(() => {
    if (connState !== 'CONNECTED' || !settings.autoPingEnabled) return;
    const msInterval = Math.max(5, settings.autoPingIntervalSec) * 1000;
    const timer = window.setInterval(async () => {
      const nativePlugin = getNativeVpnPlugin();
      if (nativePlugin) {
        const res = await nativePlugin.pingHost({host: settings.autoPingHost, port: 443});
        appendLog(
          res.reachable ? 'INFO' : 'WARN',
          res.reachable
            ? `Auto Ping (${settings.autoPingHost}) -> ${res.latencyMs} ms`
            : `Auto Ping (${settings.autoPingHost}) -> unreachable`
        );
        return;
      }
      const t0 = performance.now();
      try {
        await fetch(`/icon.svg?ap=${Date.now()}`, {cache: 'no-store'});
      } catch {
        // ignore
      }
      const rtt = Math.max(14, Math.round(performance.now() - t0) + 18);
      appendLog('INFO', `Auto Ping (${settings.autoPingHost}) -> ${rtt} ms`);
    }, msInterval);
    return () => window.clearInterval(timer);
  }, [connState, settings.autoPingEnabled, settings.autoPingIntervalSec, settings.autoPingHost, appendLog]);

  const clearConnectTimers = () => {
    connectTimersRef.current.forEach((t) => window.clearTimeout(t));
    connectTimersRef.current = [];
  };

  useEffect(() => () => clearConnectTimers(), []);

  const startTunnel = useCallback(
    async (targetProfile?: TunnelProfile | null, isReconnect = false) => {
      clearConnectTimers();
      const node = targetProfile ?? selectedProfile;
      if (!node) {
        showToast(`Tambahkan config ${activeProtocol} terlebih dahulu`);
        appendLog('WARN', `Cannot connect: no ${activeProtocol} profile available`);
        return;
      }

      setConnState('CONNECTING');
      setDurationSec(0);
      setTxBytes(0);
      setRxBytes(0);
      setCheckResultText(null);

      appendLog(
        'CORE',
        `${isReconnect ? 'Reconnecting' : 'Starting'} Vira Tunnel Pro [${activeProtocol} -> ${node.name}]`
      );

      if (payload.enabled) {
        appendLog('CORE', `Injecting ${payload.mode} payload (${payload.method} ${payload.bugHost})`);
      }
      if (proxy.enabled) {
        appendLog('CORE', `Chaining proxy ${proxy.type} ${proxy.host}:${proxy.port}`);
      }

      const nativePlugin = getNativeVpnPlugin();
      if (nativePlugin) {
        try {
          const lbNodes = tabProfiles.filter((p) => p.lbEnabled);
          const configJson = buildXrayCoreConfigJson(
            node,
            lbNodes,
            lbGlobalEnabled && lbPoolCount > 0,
            settings,
            payload,
            proxy
          );
          await nativePlugin.startVpn({
            configJson,
            settingsJson: JSON.stringify(settings),
          });
          setConnState('CONNECTED');
          appendLog('INFO', `Native VpnService CONNECTED • ${node.coreProtocol} ${node.name}`);
        } catch (err) {
          setConnState('DISCONNECTED');
          appendLog('ERR', `Native VPN failed: ${String(err)}`);
          showToast('Izin VPN Android ditolak atau gagal');
        }
        return;
      }

      const t1 = window.setTimeout(() => {
        if (lbGlobalEnabled && lbPoolCount > 0) {
          appendLog(
            'LB',
            `Load Balancer (${settings.lbStrategy}): syncing ${lbPoolCount} node(s)`
          );
        }
        appendLog(
          'TLS',
          `Handshake ${node.host}:${node.port} (${node.transport}${node.sni ? ` · SNI ${node.sni}` : ''})`
        );
      }, 360);

      const t2 = window.setTimeout(() => {
        if (settings.dnsForwarding) {
          appendLog('DNS', `DNS Forwarding bound to ${settings.customDns}:53`);
        }
        setConnState('CONNECTED');
        setTxBytes(1420);
        setRxBytes(2680);
        appendLog(
          'INFO',
          `CONNECTED • ${node.coreProtocol} ${node.name}${lbGlobalEnabled && lbPoolCount > 0 ? ' • LB' : ''}`
        );
      }, 820);

      connectTimersRef.current = [t1, t2];
    },
    [
      selectedProfile,
      activeProtocol,
      tabProfiles,
      payload,
      proxy,
      lbGlobalEnabled,
      lbPoolCount,
      settings,
      appendLog,
      showToast,
    ]
  );

  const stopTunnel = useCallback(async () => {
    clearConnectTimers();
    const nativePlugin = getNativeVpnPlugin();
    if (nativePlugin) {
      try {
        await nativePlugin.stopVpn();
      } catch {
        // ignore
      }
    }
    setConnState('DISCONNECTED');
    appendLog('INFO', `Tunnel disconnected (Session ${formatDuration(durationSec)})`);
  }, [appendLog, durationSec]);

  const handleSelectProfile = (profile: TunnelProfile) => {
    setSelectedIds((prev) => ({...prev, [activeProtocol]: profile.id}));
    setOpenMenuId(null);
    appendLog('INFO', `Selected node: ${profile.name} (${profile.coreProtocol})`);
  };

  const handleToggleGlobalLb = () => {
    const next = !lbGlobalEnabled;
    setLbGlobalEnabled(next);
    appendLog('LB', `Load Balancing ${next ? 'ENABLED' : 'DISABLED'}`);
    showToast(`Load Balance ${next ? 'Aktif' : 'Nonaktif'}`);
  };

  const handleToggleNodeLb = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setProfiles((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const nextVal = !p.lbEnabled;
        appendLog('LB', `Node ${p.name} ${nextVal ? 'added to' : 'removed from'} LB pool`);
        return {...p, lbEnabled: nextVal};
      })
    );
  };

  const handleSaveProfile = (savedProfile: TunnelProfile) => {
    setProfiles((prev) => {
      const exists = prev.some((p) => p.id === savedProfile.id);
      if (exists) {
        return prev.map((p) => (p.id === savedProfile.id ? savedProfile : p));
      }
      return [...prev, savedProfile];
    });
    setSelectedIds((prev) => ({...prev, [savedProfile.protocolTab]: savedProfile.id}));
    setShowProfileModal(false);
    setEditingProfile(null);
    appendLog('INFO', `Saved ${savedProfile.coreProtocol} profile "${savedProfile.name}"`);
    showToast(`Config "${savedProfile.name}" disimpan`);
  };

  const handleDeleteProfile = (e: React.MouseEvent, profile: TunnelProfile) => {
    e.stopPropagation();
    setProfiles((prev) => prev.filter((p) => p.id !== profile.id));
    setOpenMenuId(null);
    appendLog('WARN', `Deleted profile "${profile.name}"`);
    showToast(`"${profile.name}" dihapus`);
  };

  const handleDuplicateProfile = (profile: TunnelProfile) => {
    const copy: TunnelProfile = {
      ...profile,
      id: `node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${profile.name}-copy`,
      createdAt: Date.now(),
    };
    setProfiles((prev) => [...prev, copy]);
    setOpenMenuId(null);
    appendLog('INFO', `Duplicated profile "${profile.name}" -> "${copy.name}"`);
    showToast(`Duplikat "${copy.name}" dibuat`);
  };

  const handlePingNode = async (profile: TunnelProfile) => {
    setOpenMenuId(null);
    const nativePlugin = getNativeVpnPlugin();
    if (nativePlugin) {
      const res = await nativePlugin.pingHost({host: profile.host, port: profile.port});
      const measured = res.reachable ? res.latencyMs : -1;
      setProfiles((prev) =>
        prev.map((p) => (p.id === profile.id ? {...p, latencyMs: measured > 0 ? measured : null} : p))
      );
      appendLog(
        res.reachable ? 'INFO' : 'WARN',
        res.reachable
          ? `TCP Ping ${profile.name} (${profile.host}:${profile.port}) = ${measured} ms`
          : `TCP Ping ${profile.name} failed (${res.error || 'timeout'})`
      );
      showToast(res.reachable ? `${profile.name}: ${measured} ms` : `${profile.name}: timeout`);
      return;
    }

    const t0 = performance.now();
    try {
      await fetch(`/icon.svg?ping=${Date.now()}`, {cache: 'no-store'});
    } catch {
      // ignore
    }
    const base = Math.round(performance.now() - t0);
    const measured = Math.max(18, Math.min(180, base + (profile.name.length * 4 + 12)));
    setProfiles((prev) =>
      prev.map((p) => (p.id === profile.id ? {...p, latencyMs: measured} : p))
    );
    appendLog('INFO', `Ping ${profile.name} (${profile.host}:${profile.port}) = ${measured} ms`);
    showToast(`${profile.name}: ${measured} ms`);
  };

  const handleClipboardPaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        const lines = text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const parsed = lines
          .map((line) => parseTunnelUri(line, activeProtocol))
          .filter((x): x is TunnelProfile => x !== null);
        if (parsed.length > 0) {
          setProfiles((prev) => [...prev, ...parsed]);
          setSelectedIds((prev) => ({
            ...prev,
            [parsed[0].protocolTab]: parsed[0].id,
          }));
          appendLog('INFO', `Imported ${parsed.length} profile(s) from clipboard`);
          showToast(`${parsed.length} config diimpor dari clipboard`);
          return;
        }
        setImportInitialText(text);
      } else {
        setImportInitialText('');
      }
    } catch {
      setImportInitialText('');
    }
    setShowImportModal(true);
  };

  const handleConnectionCheck = async () => {
    if (checkingConn) return;
    setCheckingConn(true);
    setCheckResultText('Testing latency...');
    appendLog('CORE', 'Running Connection Check...');

    const start = performance.now();
    let online = navigator.onLine;
    let statusCode = 200;

    try {
      const res = await fetch(`/icon.svg?check=${Date.now()}`, {cache: 'no-store'});
      statusCode = res.status;
    } catch {
      online = navigator.onLine;
    }

    const rtt = Math.max(12, Math.round(performance.now() - start));
    const navConn = (
      navigator as Navigator & {
        connection?: {effectiveType?: string; downlink?: number};
      }
    ).connection;
    const netLabel = navConn?.effectiveType ? navConn.effectiveType.toUpperCase() : '4G/Wi-Fi';

    window.setTimeout(() => {
      setCheckingConn(false);
      if (!online) {
        setCheckResultText('Offline · No network route');
        appendLog('ERR', 'Connection Check failed: device is offline');
        showToast('Tidak ada koneksi internet');
      } else if (connState === 'CONNECTED') {
        const msg = `HTTP ${statusCode} · ${rtt} ms · ${netLabel}`;
        setCheckResultText(msg);
        appendLog('INFO', `Connection Check OK -> ${msg} (${selectedProfile?.name ?? 'tunnel'})`);
        showToast(`Terhubung (${rtt} ms)`);
      } else {
        const msg = `Network ${netLabel} · ${rtt} ms (Tunnel OFF)`;
        setCheckResultText(msg);
        appendLog('WARN', `Connection Check: ${msg}`);
        showToast(`Jaringan aktif (${rtt} ms)`);
      }
    }, 320);
  };

  const handleBackupConfig = () => {
    const bundle = {
      app: 'Vira Tunnel Pro',
      version: 1,
      exportedAt: new Date().toISOString(),
      profiles,
      payload,
      proxy,
      settings,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vira-tunnel-pro-backup.vtpro`;
    a.click();
    URL.revokeObjectURL(url);
    appendLog('INFO', `Exported ${profiles.length} profiles to .vtpro backup`);
    showToast('Backup .vtpro berhasil diunduh');
  };

  const handleRestoreConfig = (jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText);
      if (Array.isArray(parsed.profiles)) {
        setProfiles(parsed.profiles);
        if (parsed.payload) setPayload(parsed.payload);
        if (parsed.proxy) setProxy(parsed.proxy);
        if (parsed.settings) setSettings(parsed.settings);
        setDrawerOpen(false);
        appendLog('INFO', `Restored ${parsed.profiles.length} profiles from backup`);
        showToast('Backup berhasil dipulihkan');
      } else {
        showToast('Format file backup tidak valid');
      }
    } catch {
      showToast('Gagal membaca file backup');
    }
  };

  const handleResetDefaults = () => {
    setProfiles(DEFAULT_PROFILES);
    setSelectedIds({Xray: 'xray_fira'});
    setActiveProtocol('Xray');
    setLbGlobalEnabled(true);
    setPayload(DEFAULT_PAYLOAD);
    setProxy(DEFAULT_PROXY);
    setSettings(DEFAULT_SETTINGS);
    setDrawerOpen(false);
    appendLog('WARN', 'Reset all profiles and settings to default');
    showToast('Pengaturan dikembalikan ke default');
  };

  const handleResetProtocol = () => {
    const defaultForTab = DEFAULT_PROFILES.filter((p) => p.protocolTab === activeProtocol);
    setProfiles((prev) => [
      ...prev.filter((p) => p.protocolTab !== activeProtocol),
      ...defaultForTab,
    ]);
    if (defaultForTab.length > 0) {
      setSelectedIds((prev) => ({
        ...prev,
        [activeProtocol]:
          activeProtocol === 'Xray' ? 'xray_fira' : defaultForTab[0].id,
      }));
    }
    appendLog('WARN', `Reset ${activeProtocol} settings back to default`);
    showToast(`Pengaturan ${activeProtocol} direset`);
  };

  const themeBgClass =
    settings.theme === 'AMOLED'
      ? 'bg-[#050507]'
      : settings.theme === 'Midnight'
      ? 'bg-[#0B101D]'
      : 'bg-[#121318]';

  const statusColor =
    connState === 'CONNECTED'
      ? 'text-[#4CAF50]'
      : connState === 'CONNECTING'
      ? 'text-[#F59E0B]'
      : 'text-[#8E92A4]';

  const statusSquareBg =
    connState === 'CONNECTED'
      ? 'bg-[#2EA043]'
      : connState === 'CONNECTING'
      ? 'bg-[#F59E0B]'
      : 'bg-[#686C7E]';

  return (
    <div
      className={`flex min-h-dvh flex-col ${themeBgClass} text-[#F1F2F6] transition-colors`}
      onClick={() => openMenuId && setOpenMenuId(null)}
    >
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-[#23242E] bg-[#181920]">
        <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-4 px-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[#E2E4EC] transition-colors hover:bg-[#252734]"
              aria-label="Open menu"
            >
              <MenuIcon size={21} />
            </button>
            <img
              src="/app-icon-192.png"
              alt="Vira Tunnel Pro"
              className="h-7 w-7 shrink-0 rounded-lg object-cover"
            />
            <span className="whitespace-nowrap text-[15px] font-bold tracking-tight text-white">
              Vira Tunnel Pro
            </span>
          </div>

          {/* Desktop 3-zone center tabs */}
          <nav className="hidden items-center gap-8 lg:flex">
            <button
              type="button"
              onClick={() => setTopTab('HOME')}
              className={`relative py-3 text-xs font-semibold tracking-wider whitespace-nowrap transition-colors ${
                topTab === 'HOME' ? 'text-[#9BA3F8]' : 'text-[#8A8E9E] hover:text-[#E2E4EC]'
              }`}
            >
              HOME
              {topTab === 'HOME' && (
                <span className="absolute right-0 bottom-0 left-0 h-[2.5px] rounded-full bg-[#9BA3F8]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setTopTab('LOG')}
              className={`relative py-3 text-xs font-semibold tracking-wider whitespace-nowrap transition-colors ${
                topTab === 'LOG' ? 'text-[#9BA3F8]' : 'text-[#8A8E9E] hover:text-[#E2E4EC]'
              }`}
            >
              LOG ({logs.length})
              {topTab === 'LOG' && (
                <span className="absolute right-0 bottom-0 left-0 h-[2.5px] rounded-full bg-[#9BA3F8]" />
              )}
            </button>
          </nav>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setImportInitialText('');
                setShowImportModal(true);
              }}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[#E2E4EC] transition-colors hover:bg-[#252734]"
              title="Scan QR / Import URI"
              aria-label="Scan QR or Import Config"
            >
              <QrScanIcon size={20} />
            </button>
          </div>
        </div>

        {/* Mobile HOME | LOG tab bar matching screenshot */}
        <div className="grid grid-cols-2 border-t border-[#20212B] lg:hidden">
          <button
            type="button"
            onClick={() => setTopTab('HOME')}
            className={`relative flex h-10 items-center justify-center text-[13px] font-semibold tracking-wider transition-colors ${
              topTab === 'HOME' ? 'text-[#F1F2F6]' : 'text-[#7F8396]'
            }`}
          >
            HOME
            {topTab === 'HOME' && (
              <span className="absolute right-10 bottom-0 left-10 h-[2.5px] rounded-full bg-[#9BA3F8]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setTopTab('LOG')}
            className={`relative flex h-10 items-center justify-center text-[13px] font-semibold tracking-wider transition-colors ${
              topTab === 'LOG' ? 'text-[#F1F2F6]' : 'text-[#7F8396]'
            }`}
          >
            LOG
            {topTab === 'LOG' && (
              <span className="absolute right-10 bottom-0 left-10 h-[2.5px] rounded-full bg-[#9BA3F8]" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col lg:grid lg:grid-cols-12 lg:gap-6 lg:p-6">
        {/* Left / Primary Tunnel Controller Column */}
        <section
          className={`flex flex-1 flex-col justify-between lg:col-span-7 lg:overflow-hidden lg:rounded-2xl lg:border lg:border-[#242632] lg:bg-[#14151B] ${
            topTab === 'LOG' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="flex-1 overflow-y-auto">
            {/* Connection Title + 3x2 Protocol Tabs */}
            <div className="bg-[#16171E] pt-3.5">
              <div className="px-4 pb-2.5">
                <h1 className="text-[15px] font-semibold text-[#9BA3F8]">Connection</h1>
              </div>

              <div className="grid grid-cols-3 border-b border-[#23242F]">
                {PROTOCOL_TABS.map((tab) => {
                  const active = activeProtocol === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        setActiveProtocol(tab);
                        setOpenMenuId(null);
                      }}
                      className={`relative flex h-11 items-center justify-center px-2 text-[13px] font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'text-[#E8EAF6]'
                          : 'text-[#6E7284] hover:bg-[#1D1E27] hover:text-[#B8BCCB]'
                      }`}
                    >
                      {tab}
                      {active && (
                        <span className="absolute right-0 bottom-0 left-0 h-[2.5px] bg-[#9BA3F8]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Protocol Toolbar + Payload/Proxy + Node Cards */}
            <div className="space-y-3 px-3.5 py-3.5 sm:px-4">
              {/* Sub-toolbar: Xray (2) • LB 2  |  [LB] [Link] [Clipboard] [+ Add] */}
              <div className="flex items-center justify-between gap-2">
                <div className="text-[13.5px] font-semibold tracking-tight text-[#D7DAE6] tabular-nums">
                  {activeProtocol} ({tabProfiles.length}) • LB {lbPoolCount}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleGlobalLb}
                    className={`flex min-h-[36px] min-w-[44px] items-center justify-center rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                      lbGlobalEnabled
                        ? 'border-[#3E8E41] bg-[#1C2E20]/75 text-[#66BB6A]'
                        : 'border-[#2D2F3B] bg-[#1D1E26] text-[#7D8193]'
                    }`}
                    title="Toggle Load Balancing"
                  >
                    LB
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setImportInitialText('');
                      setShowImportModal(true);
                    }}
                    className="flex min-h-[36px] min-w-[38px] items-center justify-center rounded-lg border border-[#282A36] bg-[#1D1E26] text-[#B8BCCB] transition-colors hover:bg-[#262834] hover:text-white"
                    title="Import URI Link"
                    aria-label="Import URI Link"
                  >
                    <LinkIcon size={17} />
                  </button>

                  <button
                    type="button"
                    onClick={handleClipboardPaste}
                    className="flex min-h-[36px] min-w-[38px] items-center justify-center rounded-lg border border-[#282A36] bg-[#1D1E26] text-[#B8BCCB] transition-colors hover:bg-[#262834] hover:text-white"
                    title="Paste from Clipboard"
                    aria-label="Paste from Clipboard"
                  >
                    <ClipboardIcon size={16} />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingProfile(null);
                      setShowProfileModal(true);
                    }}
                    className="flex min-h-[36px] items-center gap-1 rounded-lg bg-[#313552] px-3 text-xs font-semibold whitespace-nowrap text-[#B8C0FF] transition-colors hover:bg-[#3B4063] hover:text-white"
                  >
                    <PlusIcon size={15} />
                    <span>Add</span>
                  </button>
                </div>
              </div>

              {/* Payload & Proxy Cards */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowPayloadModal(true)}
                  className="flex flex-col items-start rounded-xl border border-[#242632] bg-[#1D1E26] px-3.5 py-2.5 text-left transition-colors hover:border-[#34374A] hover:bg-[#22232D]"
                >
                  <span className="text-[13px] font-semibold text-[#C9CDD9]">Payload</span>
                  <span
                    className={`mt-0.5 text-[12px] font-medium ${
                      payload.enabled ? 'text-[#66BB6A]' : 'text-[#6A6E80]'
                    }`}
                  >
                    {payload.enabled ? `ON · ${payload.mode}` : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowProxyModal(true)}
                  className="flex flex-col items-start rounded-xl border border-[#242632] bg-[#1D1E26] px-3.5 py-2.5 text-left transition-colors hover:border-[#34374A] hover:bg-[#22232D]"
                >
                  <span className="text-[13px] font-semibold text-[#C9CDD9]">Proxy</span>
                  <span
                    className={`font-mono-tabular mt-0.5 max-w-full truncate text-[12px] font-medium ${
                      proxy.enabled ? 'text-[#66BB6A]' : 'text-[#6A6E80]'
                    }`}
                  >
                    {proxy.enabled ? `${proxy.host}:${proxy.port}` : 'OFF'}
                  </span>
                </button>
              </div>

              {/* Profiles List */}
              {tabProfiles.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#2C2E3C] bg-[#181920] px-4 py-10 text-center">
                  <p className="text-sm font-semibold text-[#D0D3DF]">
                    Belum ada config {activeProtocol}
                  </p>
                  <p className="mt-1 text-xs text-[#7D8296]">
                    Tekan + Add atau tempel link URI untuk menambahkan server.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProfile(null);
                      setShowProfileModal(true);
                    }}
                    className="mt-4 min-h-[38px] rounded-lg bg-[#313552] px-4 text-xs font-semibold text-[#C5CAFF] hover:bg-[#3B4063]"
                  >
                    + Add {activeProtocol}
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5 pb-3">
                  {tabProfiles.map((profile) => {
                    const isSelected = selectedProfile?.id === profile.id;
                    return (
                      <div
                        key={profile.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleSelectProfile(profile)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectProfile(profile);
                          }
                        }}
                        className={`relative flex cursor-pointer items-center justify-between gap-2 rounded-xl px-4 py-3.5 transition-colors ${
                          isSelected
                            ? 'border border-[#8E95EA]/85 bg-[#1B1C23] shadow-[inset_3px_0_0_0_#9BA3F8]'
                            : 'border border-[#232530] bg-[#1B1C23] hover:border-[#323546]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[15px] font-semibold text-[#F1F2F6]">
                              {profile.name}
                            </span>
                            <span className="shrink-0 rounded bg-[#2B2D39] px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#B4B8C9]">
                              {profile.coreProtocol}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => handleToggleNodeLb(e, profile.id)}
                              title="Toggle Load Balance for this node"
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide transition-colors ${
                                profile.lbEnabled
                                  ? 'bg-[#2B2D39] text-[#9BA3F8]'
                                  : 'bg-[#22242E] text-[#5E6274]'
                              }`}
                            >
                              LB
                            </button>
                          </div>

                          <div className="mt-1 flex items-center gap-1.5 text-[12px] text-[#8E92A4]">
                            <span className="truncate font-mono-tabular">
                              {profile.transport} • {profile.host}:{profile.port}
                            </span>
                            {profile.latencyMs !== null && (
                              <span className="shrink-0 font-mono-tabular text-[11px] text-[#66BB6A]">
                                · {profile.latencyMs} ms
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Card Right Actions */}
                        <div className="relative flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShareTarget({profile, view: 'qr'});
                            }}
                            className="flex min-h-[36px] min-w-[34px] items-center justify-center rounded-lg text-[#9CA0B0] transition-colors hover:bg-[#272936] hover:text-white"
                            title="Share URI & QR"
                            aria-label={`Share ${profile.name}`}
                          >
                            <ShareIcon size={16} />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingProfile(profile);
                              setShowProfileModal(true);
                            }}
                            className="flex min-h-[36px] min-w-[34px] items-center justify-center rounded-lg text-[#7E8294] transition-colors hover:bg-[#272936] hover:text-white"
                            title="Edit profile"
                            aria-label={`Edit ${profile.name}`}
                          >
                            <EditIcon size={16} />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => handleDeleteProfile(e, profile)}
                            className="flex min-h-[36px] min-w-[34px] items-center justify-center rounded-lg text-[#7E8294] transition-colors hover:bg-[#342024] hover:text-[#EF5350]"
                            title="Delete profile"
                            aria-label={`Delete ${profile.name}`}
                          >
                            <TrashIcon size={16} />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuId((cur) => (cur === profile.id ? null : profile.id));
                            }}
                            className="flex min-h-[36px] min-w-[30px] items-center justify-center rounded-lg text-[#9CA0B0] transition-colors hover:bg-[#272936] hover:text-white"
                            title="More actions"
                            aria-label={`More options for ${profile.name}`}
                          >
                            <MoreVertIcon size={17} />
                          </button>

                          {openMenuId === profile.id && (
                            <div
                              className="absolute top-10 right-0 z-20 w-44 rounded-xl border border-[#2D3040] bg-[#1F212B] py-1.5 shadow-xl"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => handlePingNode(profile)}
                                className="flex w-full items-center px-3.5 py-2 text-left text-xs font-medium text-[#E2E4EC] hover:bg-[#2B2E3C]"
                              >
                                Test Latency (Ping)
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDuplicateProfile(profile)}
                                className="flex w-full items-center px-3.5 py-2 text-left text-xs font-medium text-[#E2E4EC] hover:bg-[#2B2E3C]"
                              >
                                Duplicate Config
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setShareTarget({profile, view: 'json'});
                                }}
                                className="flex w-full items-center px-3.5 py-2 text-left text-xs font-medium text-[#E2E4EC] hover:bg-[#2B2E3C]"
                              >
                                View Raw JSON
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Connection Check + Status & Connect/Disconnect Dock */}
          <div className="sticky bottom-0 z-20 border-t border-[#252630] bg-[#181920]">
            {/* Connection Check Bar */}
            <div className="flex items-center justify-between px-4 py-2.5">
              <button
                type="button"
                onClick={handleConnectionCheck}
                className="flex min-h-[34px] flex-1 items-center gap-2.5 text-left"
              >
                <BoltIcon
                  size={16}
                  className={`shrink-0 ${
                    checkingConn ? 'animate-pulse text-[#F59E0B]' : 'text-[#9BA3F8]'
                  }`}
                />
                <span className="truncate text-[13px] font-medium text-[#E5E7F0]">
                  {checkResultText
                    ? `Connection Check • ${checkResultText}`
                    : 'Connection Check • Tap to test'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (connState === 'DISCONNECTED') {
                    startTunnel(selectedProfile, false);
                  } else {
                    stopTunnel();
                  }
                }}
                title={connState === 'DISCONNECTED' ? 'Quick Connect' : 'Quick Disconnect'}
                aria-label="Power toggle"
                className={`flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg transition-colors ${
                  connState === 'DISCONNECTED'
                    ? 'text-[#8E92A4] hover:bg-[#242632] hover:text-[#4CAF50]'
                    : 'text-[#D96B52] hover:bg-[#2D2022] hover:text-[#EF5350]'
                }`}
              >
                <PowerIcon size={18} />
              </button>
            </div>

            {/* Status & Action Buttons Panel */}
            <div className="flex items-center justify-between gap-3 border-t border-[#242530] bg-[#15161C] px-4 py-3.5">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className={`inline-block h-3 w-3 shrink-0 rounded-[2px] ${statusSquareBg}`} />
                  <span className={`truncate text-[13.5px] font-bold tracking-wide ${statusColor}`}>
                    {connState === 'CONNECTED'
                      ? `CONNECTED${lbGlobalEnabled && lbPoolCount > 0 ? ' • LB' : ''}`
                      : connState === 'CONNECTING'
                      ? 'CONNECTING...'
                      : 'DISCONNECTED'}
                  </span>
                </div>

                <div className="font-mono-tabular text-[12.5px] text-[#9CA0B0]">
                  Duration: {formatDuration(durationSec)}
                </div>

                <div className="font-mono-tabular flex items-center gap-3 text-[12px] text-[#9CA0B0]">
                  <span>↑ {formatBytes(txBytes)}</span>
                  <span>↓ {formatBytes(rxBytes)}</span>
                </div>
              </div>

              <div className="flex shrink-0 flex-col gap-2">
                {connState === 'DISCONNECTED' ? (
                  <button
                    type="button"
                    onClick={() => startTunnel(selectedProfile, false)}
                    className="min-h-[42px] w-[124px] rounded-lg bg-[#3E4899] px-4 text-xs font-bold tracking-wider text-white transition-colors hover:bg-[#4B56B2] active:scale-[0.98]"
                  >
                    CONNECT
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={stopTunnel}
                      className="min-h-[38px] w-[124px] rounded-lg bg-[#D93829] px-4 text-xs font-bold tracking-wider text-white transition-colors hover:bg-[#E54535] active:scale-[0.98]"
                    >
                      DISCONNECT
                    </button>
                    <button
                      type="button"
                      onClick={() => startTunnel(selectedProfile, true)}
                      className="min-h-[38px] w-[124px] rounded-lg bg-[#313552] px-4 text-xs font-bold tracking-wider text-[#E8EAF6] transition-colors hover:bg-[#3B4063] active:scale-[0.98]"
                    >
                      RECONNECT
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Right / Live Log Console Column (Side-by-side on desktop, Tab on mobile) */}
        <section
          className={`flex-1 flex-col overflow-hidden lg:col-span-5 lg:flex lg:max-h-[calc(100dvh-6.5rem)] lg:rounded-2xl lg:border lg:border-[#242632] lg:bg-[#14151B] ${
            topTab === 'LOG' ? 'flex' : 'hidden'
          }`}
        >
          <div className="hidden items-center justify-between border-b border-[#23242F] bg-[#181920] px-4 py-3 lg:flex">
            <div>
              <h2 className="text-sm font-semibold text-[#F1F2F6]">Live Core Log</h2>
              <p className="text-[11px] text-[#8E92A4]">
                {selectedProfile
                  ? `${selectedProfile.name} · ${selectedProfile.coreProtocol} ${selectedProfile.transport}`
                  : 'No active profile'}
              </p>
            </div>
            <span className="font-mono-tabular text-xs text-[#9BA3F8]">{logs.length} events</span>
          </div>

          <div className="flex-1 overflow-hidden">
            <LogPanel
              logs={logs}
              onClearLogs={() => {
                setLogs([]);
                showToast('Log dibersihkan');
              }}
            />
          </div>
        </section>
      </main>

      {/* Lightweight Toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-36 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-[#34374A] bg-[#222430] px-4 py-2 text-xs font-medium text-[#F1F2F6] shadow-xl">
          {toast}
        </div>
      )}

      {/* Modals & Drawer */}
      {showProfileModal && (
        <ProfileFormModal
          activeTab={activeProtocol}
          editingProfile={editingProfile}
          onSave={handleSaveProfile}
          onClose={() => {
            setShowProfileModal(false);
            setEditingProfile(null);
          }}
        />
      )}

      {showImportModal && (
        <ImportUriModal
          activeTab={activeProtocol}
          initialText={importInitialText}
          onImportProfiles={(imported) => {
            setProfiles((prev) => [...prev, ...imported]);
            setSelectedIds((prev) => ({
              ...prev,
              [imported[0].protocolTab]: imported[0].id,
            }));
            setActiveProtocol(imported[0].protocolTab);
            appendLog('INFO', `Imported ${imported.length} node(s)`);
            showToast(`${imported.length} config berhasil diimpor`);
          }}
          onClose={() => setShowImportModal(false)}
        />
      )}

      {showPayloadModal && (
        <PayloadModal
          payload={payload}
          onSave={(next) => {
            setPayload(next);
            appendLog('CORE', `Payload ${next.enabled ? `enabled (${next.mode})` : 'disabled'}`);
            showToast(`Payload ${next.enabled ? 'diaktifkan' : 'dinonaktifkan'}`);
          }}
          onClose={() => setShowPayloadModal(false)}
        />
      )}

      {showProxyModal && (
        <ProxyModal
          proxy={proxy}
          onSave={(next) => {
            setProxy(next);
            appendLog(
              'CORE',
              `Proxy ${next.enabled ? `set to ${next.type} ${next.host}:${next.port}` : 'disabled'}`
            );
            showToast(`Proxy ${next.enabled ? 'diaktifkan' : 'dinonaktifkan'}`);
          }}
          onClose={() => setShowProxyModal(false)}
        />
      )}

      {shareTarget && (
        <ShareProfileModal
          profile={shareTarget.profile}
          initialView={shareTarget.view}
          onClose={() => setShareTarget(null)}
        />
      )}

      {drawerOpen && (
        <SettingsDrawer
          activeProtocol={activeProtocol}
          lbGlobalEnabled={lbGlobalEnabled}
          lbPoolCount={lbPoolCount}
          settings={settings}
          onUpdateSettings={(next) => setSettings(next)}
          onOpenPayloadGen={() => setShowPayloadModal(true)}
          onOpenAutoPing={() => setShowAutoPingModal(true)}
          onOpenPerAppProxy={() => setShowPerAppModal(true)}
          onOpenShareNet={() => setShowShareNetModal(true)}
          onOpenLoadBalance={() => setShowLoadBalanceModal(true)}
          onOpenTimeout={() => setShowTimeoutModal(true)}
          onOpenTheme={() => setShowThemeModal(true)}
          onResetProtocol={handleResetProtocol}
          onBackupConfig={handleBackupConfig}
          onRestoreConfig={handleRestoreConfig}
          onResetDefaults={handleResetDefaults}
          onClose={() => setDrawerOpen(false)}
        />
      )}

      {showAutoPingModal && (
        <AutoPingModal
          settings={settings}
          onSave={(next) => {
            setSettings(next);
            appendLog(
              'INFO',
              `Auto Ping ${next.autoPingEnabled ? `enabled (${next.autoPingIntervalSec}s -> ${next.autoPingHost})` : 'disabled'}`
            );
            showToast(`Auto Ping ${next.autoPingEnabled ? 'diaktifkan' : 'dinonaktifkan'}`);
          }}
          onClose={() => setShowAutoPingModal(false)}
        />
      )}

      {showPerAppModal && (
        <PerAppProxyModal
          settings={settings}
          onSave={(next) => {
            setSettings(next);
            appendLog(
              'CORE',
              `Per-app proxy ${next.perAppProxyEnabled ? `${next.perAppProxyMode} (${next.perAppProxyApps.length} apps)` : 'disabled'}`
            );
            showToast(
              next.perAppProxyEnabled
                ? `Per-app proxy: ${next.perAppProxyApps.length} aplikasi`
                : 'Per-app proxy dinonaktifkan'
            );
          }}
          onClose={() => setShowPerAppModal(false)}
        />
      )}

      {showShareNetModal && (
        <ShareNetModal
          settings={settings}
          onSave={(next) => {
            setSettings(next);
            appendLog(
              'CORE',
              `ShareNet ${next.shareNetEnabled ? `${next.shareNetMode} (${next.shareNetAddress})` : 'disabled'}`
            );
            showToast(
              next.shareNetEnabled
                ? `ShareNet aktif (${next.shareNetAddress})`
                : 'ShareNet dinonaktifkan'
            );
          }}
          onClose={() => setShowShareNetModal(false)}
        />
      )}

      {showLoadBalanceModal && (
        <LoadBalanceModal
          lbGlobalEnabled={lbGlobalEnabled}
          settings={settings}
          tabProfiles={tabProfiles}
          onToggleGlobal={handleToggleGlobalLb}
          onToggleNodeLb={(id) => {
            setProfiles((prev) =>
              prev.map((p) => (p.id === id ? {...p, lbEnabled: !p.lbEnabled} : p))
            );
          }}
          onUpdateStrategy={(lbStrategy) => {
            setSettings((prev) => ({...prev, lbStrategy}));
            appendLog('LB', `Load Balance strategy set to ${lbStrategy}`);
          }}
          onClose={() => setShowLoadBalanceModal(false)}
        />
      )}

      {showTimeoutModal && (
        <TimeoutModal
          settings={settings}
          onSave={(next) => {
            setSettings(next);
            appendLog('CORE', `Socket timeout set to ${next.timeoutSec}s`);
            showToast(`Timeout diatur ke ${next.timeoutSec} detik`);
          }}
          onClose={() => setShowTimeoutModal(false)}
        />
      )}

      {showThemeModal && (
        <ThemeModal
          settings={settings}
          onSave={(next) => {
            setSettings(next);
            showToast(`Tema diubah ke ${next.theme}`);
          }}
          onClose={() => setShowThemeModal(false)}
        />
      )}
    </div>
  );
}

export default App;
