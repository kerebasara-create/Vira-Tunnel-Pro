import React, {useEffect, useState} from 'react';
import {
  PayloadConfig,
  ProtocolTab,
  ProxyConfig,
  TunnelProfile,
  TunnelSettings,
} from '../types/tunnel';
import {
  buildRawConfigJson,
  buildShareUri,
  generatePayloadString,
  parseTunnelUri,
} from '../utils/uriParser';
import {CheckIcon, CloseIcon, CopyIcon, DownloadIcon, UploadIcon} from './Icons';
import {QrCodeSvg} from './QrCodeSvg';

const ModalShell: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({title, onClose, children}) => (
  <div
    className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    onClick={onClose}
  >
    <div
      className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-[#2A2C38] bg-[#181920] p-5 text-[#F1F2F6] shadow-2xl sm:rounded-2xl"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-4 flex items-center justify-between border-b border-[#262834] pb-3">
        <h2 className="text-base font-semibold text-[#F1F2F6]">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#9CA0B0] transition-colors hover:bg-[#252733] hover:text-white"
          aria-label="Close modal"
        >
          <CloseIcon size={18} />
        </button>
      </div>
      {children}
    </div>
  </div>
);

const inputCls =
  'w-full rounded-lg border border-[#2D303E] bg-[#121318] px-3 py-2.5 text-sm text-[#F1F2F6] placeholder-[#616578] outline-none transition-colors focus:border-[#9BA3F8]';
const labelCls = 'mb-1.5 block text-xs font-medium text-[#9CA0B0]';

/* 1. Add / Edit Profile Modal */
export const ProfileFormModal: React.FC<{
  activeTab: ProtocolTab;
  editingProfile: TunnelProfile | null;
  onSave: (profile: TunnelProfile) => void;
  onClose: () => void;
}> = ({activeTab, editingProfile, onSave, onClose}) => {
  const [name, setName] = useState(editingProfile?.name ?? '');
  const [coreProtocol, setCoreProtocol] = useState(
    editingProfile?.coreProtocol ??
      (activeTab === 'Xray'
        ? 'TROJAN'
        : activeTab === 'XrayDNS'
        ? 'XRAYDNS'
        : activeTab === 'SlowDNS'
        ? 'SLOWDNS'
        : activeTab === 'UDP Custom'
        ? 'UDP'
        : activeTab.toUpperCase())
  );
  const [transport, setTransport] = useState(
    editingProfile?.transport ??
      (activeTab === 'Xray'
        ? 'WS+TLS'
        : activeTab === 'SSH'
        ? 'SSH+WS'
        : activeTab === 'SlowDNS'
        ? 'DNS'
        : activeTab === 'UDP Custom'
        ? 'UDP'
        : activeTab === 'OVPN'
        ? 'TCP+TLS'
        : 'DOH+TLS')
  );
  const [host, setHost] = useState(editingProfile?.host ?? '');
  const [port, setPort] = useState(String(editingProfile?.port ?? (activeTab === 'SlowDNS' ? 53 : 443)));
  const [passwordOrUuid, setPasswordOrUuid] = useState(editingProfile?.passwordOrUuid ?? '');
  const [sni, setSni] = useState(editingProfile?.sni ?? '');
  const [wsPath, setWsPath] = useState(editingProfile?.wsPath ?? '/');
  const [wsHost, setWsHost] = useState(editingProfile?.wsHost ?? '');
  const [sshUser, setSshUser] = useState(editingProfile?.sshUser ?? 'root');
  const [slowDnsNs, setSlowDnsNs] = useState(editingProfile?.slowDnsNs ?? 'ns1.viratunnel.net');
  const [slowDnsPubKey, setSlowDnsPubKey] = useState(editingProfile?.slowDnsPubKey ?? '');
  const [udpRange, setUdpRange] = useState(editingProfile?.udpPortRange ?? '1-65535');
  const [ovpnConfig, setOvpnConfig] = useState(editingProfile?.ovpnConfig ?? '');
  const [lbEnabled, setLbEnabled] = useState(editingProfile?.lbEnabled ?? true);
  const [allowInsecure, setAllowInsecure] = useState(editingProfile?.allowInsecure ?? false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanHost = host.trim() || 'wpassets.kuncie.com';
    const profile: TunnelProfile = {
      id: editingProfile?.id ?? `node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || cleanHost.split('.')[0] || 'node',
      protocolTab: editingProfile?.protocolTab ?? activeTab,
      coreProtocol,
      transport,
      host: cleanHost,
      port: Math.max(1, Math.min(65535, Number(port) || 443)),
      passwordOrUuid: passwordOrUuid.trim() || 'vira-key',
      sni: sni.trim() || cleanHost,
      wsPath: wsPath.trim() || '/',
      wsHost: wsHost.trim() || undefined,
      sshUser: sshUser.trim() || undefined,
      slowDnsNs: slowDnsNs.trim() || undefined,
      slowDnsPubKey: slowDnsPubKey.trim() || undefined,
      udpPortRange: udpRange.trim() || undefined,
      ovpnConfig: ovpnConfig.trim() || undefined,
      allowInsecure,
      lbEnabled,
      latencyMs: editingProfile?.latencyMs ?? null,
      createdAt: editingProfile?.createdAt ?? Date.now(),
    };
    onSave(profile);
  };

  return (
    <ModalShell
      title={editingProfile ? `Edit ${editingProfile.name}` : `Add ${activeTab} Config`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Profile Name</label>
            <input
              className={inputCls}
              placeholder="e.g. fira"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          {activeTab === 'Xray' ? (
            <div>
              <label className={labelCls}>Core Protocol</label>
              <select
                className={inputCls}
                value={coreProtocol}
                onChange={(e) => setCoreProtocol(e.target.value)}
              >
                <option value="TROJAN">TROJAN</option>
                <option value="VLESS">VLESS</option>
                <option value="VMESS">VMESS</option>
                <option value="SS">SHADOWSOCKS</option>
              </select>
            </div>
          ) : (
            <div>
              <label className={labelCls}>Transport</label>
              <input
                className={inputCls}
                value={transport}
                onChange={(e) => setTransport(e.target.value)}
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className={labelCls}>Server Host / IP</label>
            <input
              className={`${inputCls} font-mono-tabular`}
              placeholder="wpassets.kuncie.com"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              required
            />
          </div>
          <div>
            <label className={labelCls}>Port</label>
            <input
              type="number"
              min={1}
              max={65535}
              className={`${inputCls} font-mono-tabular`}
              value={port}
              onChange={(e) => setPort(e.target.value)}
              required
            />
          </div>
        </div>

        {activeTab === 'Xray' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Transport</label>
              <select
                className={inputCls}
                value={transport}
                onChange={(e) => setTransport(e.target.value)}
              >
                <option value="WS+TLS">WS+TLS</option>
                <option value="WS">WS (Non-TLS)</option>
                <option value="GRPC+TLS">GRPC+TLS</option>
                <option value="TCP+TLS">TCP+TLS</option>
                <option value="TCP">TCP</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Path / ServiceName</label>
              <input
                className={`${inputCls} font-mono-tabular`}
                placeholder="/trojan-ws"
                value={wsPath}
                onChange={(e) => setWsPath(e.target.value)}
              />
            </div>
          </div>
        )}

        {(activeTab === 'SSH' || activeTab === 'OVPN') && (
          <div>
            <label className={labelCls}>Username</label>
            <input
              className={inputCls}
              value={sshUser}
              onChange={(e) => setSshUser(e.target.value)}
            />
          </div>
        )}

        <div>
          <label className={labelCls}>
            {coreProtocol === 'VLESS' || coreProtocol === 'VMESS' ? 'UUID' : 'Password / Key'}
          </label>
          <input
            className={`${inputCls} font-mono-tabular`}
            placeholder="Password or UUID"
            value={passwordOrUuid}
            onChange={(e) => setPasswordOrUuid(e.target.value)}
          />
        </div>

        {(activeTab === 'Xray' || activeTab === 'XrayDNS' || activeTab === 'SSH') && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>SNI / Bug Host</label>
              <input
                className={`${inputCls} font-mono-tabular`}
                placeholder="wpassets.kuncie.com"
                value={sni}
                onChange={(e) => setSni(e.target.value)}
              />
            </div>
            <div>
              <label className={labelCls}>WS Host Header</label>
              <input
                className={`${inputCls} font-mono-tabular`}
                placeholder="Optional"
                value={wsHost}
                onChange={(e) => setWsHost(e.target.value)}
              />
            </div>
          </div>
        )}

        {activeTab === 'SlowDNS' && (
          <div className="space-y-3">
            <div>
              <label className={labelCls}>Nameserver (NS)</label>
              <input
                className={`${inputCls} font-mono-tabular`}
                value={slowDnsNs}
                onChange={(e) => setSlowDnsNs(e.target.value)}
              />
            </div>
            <div>
              <label className={labelCls}>Public Key (Hex)</label>
              <input
                className={`${inputCls} font-mono-tabular`}
                value={slowDnsPubKey}
                onChange={(e) => setSlowDnsPubKey(e.target.value)}
              />
            </div>
          </div>
        )}

        {activeTab === 'UDP Custom' && (
          <div>
            <label className={labelCls}>Exclude / Port Range</label>
            <input
              className={`${inputCls} font-mono-tabular`}
              value={udpRange}
              onChange={(e) => setUdpRange(e.target.value)}
            />
          </div>
        )}

        {activeTab === 'OVPN' && (
          <div>
            <label className={labelCls}>Raw .ovpn Profile</label>
            <textarea
              rows={4}
              className={`${inputCls} font-mono-tabular text-xs`}
              value={ovpnConfig}
              onChange={(e) => setOvpnConfig(e.target.value)}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-5 pt-1">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#D0D3DF]">
            <input
              type="checkbox"
              checked={lbEnabled}
              onChange={(e) => setLbEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#66BB6A]"
            />
            Include in Load Balance (LB)
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#D0D3DF]">
            <input
              type="checkbox"
              checked={allowInsecure}
              onChange={(e) => setAllowInsecure(e.target.checked)}
              className="h-4 w-4 accent-[#9BA3F8]"
            />
            Allow Insecure TLS
          </label>
        </div>

        <div className="flex justify-end gap-2.5 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-[#252734] px-4 text-sm font-medium text-[#B8BCCB] hover:bg-[#2E3040]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[40px] rounded-lg bg-[#3E4899] px-5 text-sm font-semibold text-white hover:bg-[#4B56B2]"
          >
            Save Config
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

/* 2. Import URI / QR Text / File Modal */
export const ImportUriModal: React.FC<{
  activeTab: ProtocolTab;
  initialText?: string;
  onImportProfiles: (profiles: TunnelProfile[]) => void;
  onClose: () => void;
}> = ({activeTab, initialText = '', onImportProfiles, onClose}) => {
  const [rawText, setRawText] = useState(initialText);
  const [errorMsg, setErrorMsg] = useState('');

  const handleImport = () => {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed: TunnelProfile[] = [];
    for (const line of lines) {
      const p = parseTunnelUri(line, activeTab);
      if (p) parsed.push(p);
    }
    if (parsed.length === 0) {
      setErrorMsg(
        'Format URI tidak dikenali. Gunakan trojan://, vless://, vmess://, ss://, atau ssh://'
      );
      return;
    }
    onImportProfiles(parsed);
    onClose();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawText(reader.result);
        setErrorMsg('');
      }
    };
    reader.readAsText(file);
  };

  return (
    <ModalShell title="Import URI / QR Config" onClose={onClose}>
      <div className="space-y-3.5">
        <p className="text-xs leading-relaxed text-[#9CA0B0]">
          Tempel satu atau beberapa link konfigurasi (<code className="text-[#C5CAFF]">trojan://</code>,{' '}
          <code className="text-[#C5CAFF]">vless://</code>, <code className="text-[#C5CAFF]">vmess://</code>,{' '}
          <code className="text-[#C5CAFF]">ss://</code>, <code className="text-[#C5CAFF]">ssh://</code>) atau muat dari file.
        </p>

        <textarea
          rows={5}
          className={`${inputCls} font-mono-tabular text-xs`}
          placeholder="trojan://password@wpassets.kuncie.com:443?type=ws&security=tls&path=/ws&sni=wpassets.kuncie.com#sg-node"
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            setErrorMsg('');
          }}
        />

        {errorMsg && <p className="text-xs text-[#EF5350]">{errorMsg}</p>}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#252734] px-3 text-xs font-medium text-[#D0D3DF] hover:bg-[#2E3040]">
              <UploadIcon size={14} />
              Load File
              <input type="file" accept=".txt,.conf,.ovpn,.json" onChange={handleFileUpload} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() =>
                setRawText(
                  'vless://a92c11d4-8810-4b7b-910e-5a8b7c6d4e11@sg-vless.viratunnel.net:443?type=ws&security=tls&path=/vless&sni=wpassets.kuncie.com#sg-vless-01'
                )
              }
              className="min-h-[36px] rounded-lg bg-[#252734] px-3 text-xs font-medium text-[#9BA3F8] hover:bg-[#2E3040]"
            >
              Sample VLESS
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg bg-[#252734] px-4 text-sm font-medium text-[#B8BCCB]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImport}
              className="min-h-[40px] rounded-lg bg-[#3E4899] px-5 text-sm font-semibold text-white hover:bg-[#4B56B2]"
            >
              Import
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* 3. Payload Editor & Generator Modal */
export const PayloadModal: React.FC<{
  payload: PayloadConfig;
  onSave: (next: PayloadConfig) => void;
  onClose: () => void;
}> = ({payload, onSave, onClose}) => {
  const [draft, setDraft] = useState<PayloadConfig>(payload);

  const handleGenerate = () => {
    const generated = generatePayloadString(draft);
    setDraft((prev) => ({...prev, enabled: true, template: generated}));
  };

  return (
    <ModalShell title="Payload Configuration" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl bg-[#1E1F27] px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-[#F1F2F6]">Enable Custom Payload</p>
            <p className="text-xs text-[#8E92A4]">Inject HTTP header / WebSocket upgrade</p>
          </div>
          <button
            type="button"
            onClick={() => setDraft((d) => ({...d, enabled: !d.enabled}))}
            className={`min-h-[34px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
              draft.enabled
                ? 'border border-[#3E8E41] bg-[#1C2E20] text-[#66BB6A]'
                : 'bg-[#282A36] text-[#9CA0B0]'
            }`}
          >
            {draft.enabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="col-span-2">
            <label className={labelCls}>Bug Host / URL</label>
            <input
              className={`${inputCls} font-mono-tabular`}
              value={draft.bugHost}
              onChange={(e) => setDraft({...draft, bugHost: e.target.value})}
            />
          </div>
          <div>
            <label className={labelCls}>Method</label>
            <select
              className={inputCls}
              value={draft.method}
              onChange={(e) =>
                setDraft({...draft, method: e.target.value as PayloadConfig['method']})
              }
            >
              <option value="GET">GET</option>
              <option value="CONNECT">CONNECT</option>
              <option value="POST">POST</option>
              <option value="HEAD">HEAD</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className={labelCls}>Injection Mode</label>
            <select
              className={inputCls}
              value={draft.injection}
              onChange={(e) =>
                setDraft({...draft, injection: e.target.value as PayloadConfig['injection']})
              }
            >
              <option value="Normal">Normal</option>
              <option value="Front">Front Inject</option>
              <option value="Back">Back Inject</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Packet Mode</label>
            <select
              className={inputCls}
              value={draft.mode}
              onChange={(e) =>
                setDraft({...draft, mode: e.target.value as PayloadConfig['mode']})
              }
            >
              <option value="CUSTOM">CUSTOM</option>
              <option value="SPLIT">SPLIT</option>
              <option value="DIRECT">DIRECT</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-4">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#D0D3DF]">
            <input
              type="checkbox"
              checked={draft.keepAlive}
              onChange={(e) => setDraft({...draft, keepAlive: e.target.checked})}
              className="h-4 w-4 accent-[#9BA3F8]"
            />
            Keep-Alive
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#D0D3DF]">
            <input
              type="checkbox"
              checked={draft.onlineHost}
              onChange={(e) => setDraft({...draft, onlineHost: e.target.checked})}
              className="h-4 w-4 accent-[#9BA3F8]"
            />
            Online-Host
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#D0D3DF]">
            <input
              type="checkbox"
              checked={draft.forwardHost}
              onChange={(e) => setDraft({...draft, forwardHost: e.target.checked})}
              className="h-4 w-4 accent-[#9BA3F8]"
            />
            Forward-Host
          </label>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-medium text-[#9CA0B0]">Payload String</label>
            <button
              type="button"
              onClick={handleGenerate}
              className="text-xs font-semibold text-[#9BA3F8] hover:underline"
            >
              Generate Payload
            </button>
          </div>
          <textarea
            rows={4}
            className={`${inputCls} font-mono-tabular text-xs`}
            value={draft.template}
            onChange={(e) => setDraft({...draft, template: e.target.value})}
          />
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-[#252734] px-4 text-sm font-medium text-[#B8BCCB]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="min-h-[40px] rounded-lg bg-[#3E4899] px-5 text-sm font-semibold text-white hover:bg-[#4B56B2]"
          >
            Apply
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* 4. Proxy Editor Modal */
export const ProxyModal: React.FC<{
  proxy: ProxyConfig;
  onSave: (next: ProxyConfig) => void;
  onClose: () => void;
}> = ({proxy, onSave, onClose}) => {
  const [draft, setDraft] = useState<ProxyConfig>(proxy);

  return (
    <ModalShell title="Proxy Configuration" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl bg-[#1E1F27] px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-[#F1F2F6]">Enable Remote Proxy</p>
            <p className="text-xs text-[#8E92A4]">Route tunnel handshake through proxy</p>
          </div>
          <button
            type="button"
            onClick={() => setDraft((d) => ({...d, enabled: !d.enabled}))}
            className={`min-h-[34px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
              draft.enabled
                ? 'border border-[#3E8E41] bg-[#1C2E20] text-[#66BB6A]'
                : 'bg-[#282A36] text-[#9CA0B0]'
            }`}
          >
            {draft.enabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className={labelCls}>Type</label>
            <select
              className={inputCls}
              value={draft.type}
              onChange={(e) =>
                setDraft({...draft, type: e.target.value as ProxyConfig['type']})
              }
            >
              <option value="HTTP">HTTP</option>
              <option value="HTTPS">HTTPS</option>
              <option value="SOCKS5">SOCKS5</option>
              <option value="SOCKS4">SOCKS4</option>
            </select>
          </div>
          <div className="col-span-2">
            <label className={labelCls}>Proxy Host / IP</label>
            <input
              className={`${inputCls} font-mono-tabular`}
              value={draft.host}
              onChange={(e) => setDraft({...draft, host: e.target.value})}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className={labelCls}>Port</label>
            <input
              type="number"
              className={`${inputCls} font-mono-tabular`}
              value={draft.port}
              onChange={(e) => setDraft({...draft, port: Number(e.target.value) || 8080})}
            />
          </div>
          <div>
            <label className={labelCls}>Username</label>
            <input
              className={inputCls}
              placeholder="Optional"
              value={draft.username}
              onChange={(e) => setDraft({...draft, username: e.target.value})}
            />
          </div>
          <div>
            <label className={labelCls}>Password</label>
            <input
              type="password"
              className={inputCls}
              placeholder="Optional"
              value={draft.password}
              onChange={(e) => setDraft({...draft, password: e.target.value})}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-[#252734] px-4 text-sm font-medium text-[#B8BCCB]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="min-h-[40px] rounded-lg bg-[#3E4899] px-5 text-sm font-semibold text-white hover:bg-[#4B56B2]"
          >
            Apply
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* 5. Share / Inspect Profile Modal */
export const ShareProfileModal: React.FC<{
  profile: TunnelProfile;
  initialView?: 'qr' | 'json';
  onClose: () => void;
}> = ({profile, initialView = 'qr', onClose}) => {
  const [viewMode, setViewMode] = useState<'qr' | 'json'>(initialView);
  const [copied, setCopied] = useState(false);
  const shareUri = buildShareUri(profile);
  const rawJson = buildRawConfigJson(profile);

  useEffect(() => {
    setViewMode(initialView);
  }, [initialView]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <ModalShell title={`Share · ${profile.name}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex gap-1 rounded-lg bg-[#121318] p-1">
          <button
            type="button"
            onClick={() => setViewMode('qr')}
            className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors ${
              viewMode === 'qr' ? 'bg-[#313552] text-white' : 'text-[#8E92A4]'
            }`}
          >
            QR & URI Link
          </button>
          <button
            type="button"
            onClick={() => setViewMode('json')}
            className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors ${
              viewMode === 'json' ? 'bg-[#313552] text-white' : 'text-[#8E92A4]'
            }`}
          >
            Raw Outbound JSON
          </button>
        </div>

        {viewMode === 'qr' ? (
          <div className="flex flex-col items-center space-y-3">
            <QrCodeSvg value={shareUri} size={168} />
            <div className="w-full rounded-xl border border-[#2A2C38] bg-[#121318] p-3">
              <p className="font-mono-tabular break-all text-xs text-[#C5CAFF]">{shareUri}</p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(shareUri)}
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-[#3E4899] text-sm font-semibold text-white hover:bg-[#4B56B2]"
            >
              {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
              {copied ? 'URI Copied' : 'Copy Config URI'}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <pre className="font-mono-tabular max-h-64 overflow-auto rounded-xl border border-[#2A2C38] bg-[#121318] p-3 text-xs text-[#D0D3DF]">
              {rawJson}
            </pre>
            <button
              type="button"
              onClick={() => handleCopy(rawJson)}
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-[#3E4899] text-sm font-semibold text-white hover:bg-[#4B56B2]"
            >
              {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
              {copied ? 'JSON Copied' : 'Copy JSON'}
            </button>
          </div>
        )}
      </div>
    </ModalShell>
  );
};

/* 6. Navigation Drawer (Matches screenshot + full sub-menus) */
export const SettingsDrawer: React.FC<{
  activeProtocol: ProtocolTab;
  lbGlobalEnabled: boolean;
  lbPoolCount: number;
  settings: TunnelSettings;
  onUpdateSettings: (next: TunnelSettings) => void;
  onOpenPayloadGen: () => void;
  onOpenAutoPing: () => void;
  onOpenPerAppProxy: () => void;
  onOpenShareNet: () => void;
  onOpenLoadBalance: () => void;
  onOpenTimeout: () => void;
  onOpenTheme: () => void;
  onResetProtocol: () => void;
  onBackupConfig: () => void;
  onRestoreConfig: (jsonText: string) => void;
  onResetDefaults: () => void;
  onClose: () => void;
}> = ({
  activeProtocol,
  lbGlobalEnabled,
  lbPoolCount,
  settings,
  onUpdateSettings,
  onOpenPayloadGen,
  onOpenAutoPing,
  onOpenPerAppProxy,
  onOpenShareNet,
  onOpenLoadBalance,
  onOpenTimeout,
  onOpenTheme,
  onResetProtocol,
  onBackupConfig,
  onRestoreConfig,
  onResetDefaults,
  onClose,
}) => {
  const [showAdvancedRouting, setShowAdvancedRouting] = useState(false);

  const toggle = (key: 'dnsForwarding' | 'wakeLock' | 'bypassLan' | 'autoReconnect' | 'muxSniffing') => {
    onUpdateSettings({
      ...settings,
      [key]: !settings[key],
    });
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onRestoreConfig(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const perAppSubtitle = settings.perAppProxyEnabled
    ? `${settings.perAppProxyMode} • ${settings.perAppProxyApps.length} apps`
    : 'Disabled';

  const shareNetSubtitle = settings.shareNetEnabled
    ? `${settings.shareNetMode} (${settings.shareNetAddress})`
    : 'Disabled';

  const lbSubtitle = `${lbGlobalEnabled ? 'ON' : 'OFF'} • ${settings.lbStrategy} • ${lbPoolCount} nodes ready`;

  const timeoutSubtitle =
    settings.timeoutSec === settings.autoPingIntervalSec && settings.autoPingEnabled
      ? `Default (Auto Ping ${settings.autoPingIntervalSec}s)`
      : `${settings.timeoutSec}s socket timeout`;

  return (
    <div className="fixed inset-0 z-50 flex bg-black/65 backdrop-blur-[2px]" onClick={onClose}>
      <aside
        className="flex h-full w-[82%] max-w-[300px] flex-col border-r border-[#272936] bg-[#16171E] text-[#F1F2F6] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between border-b border-[#252734] px-5 py-4">
          <div className="flex items-center gap-1.5 text-[18px] font-bold tracking-tight">
            <span className="text-[#4D94FF] underline decoration-[#4D94FF] decoration-2 underline-offset-4">
              VIRA
            </span>
            <span className="text-[#F1F2F6]">Tunnel Pro</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-[#9CA0B0] hover:bg-[#242632]"
            aria-label="Close drawer"
          >
            <CloseIcon size={17} />
          </button>
        </div>

        {/* Scrollable Menu List */}
        <div className="flex-1 overflow-y-auto">
          {/* Settings Expandable Header */}
          <button
            type="button"
            onClick={() => setShowAdvancedRouting((v) => !v)}
            className="flex w-full items-center justify-between border-b border-[#252734] px-5 py-3.5 text-left transition-colors hover:bg-[#1C1D26]"
          >
            <span className="flex items-center gap-2 text-[15px] font-semibold text-[#F1F2F6]">
              Settings
              <span
                className={`text-[11px] text-[#9CA0B0] transition-transform ${
                  showAdvancedRouting ? 'rotate-90' : ''
                }`}
              >
                ▸
              </span>
            </span>
            <span className="text-[11px] text-[#7D8296]">
              {showAdvancedRouting ? 'Hide Core' : 'Core & Backup'}
            </span>
          </button>

          {/* Expandable Core Routing & Backup Panel */}
          {showAdvancedRouting && (
            <div className="space-y-4 border-b border-[#252734] bg-[#13141A] px-5 py-4">
              <div className="space-y-2.5">
                {(
                  [
                    ['dnsForwarding', 'DNS Forwarding', 'Route UDP/53 via DoH'],
                    ['wakeLock', 'CPU WakeLock', 'Keep tunnel active'],
                    ['bypassLan', 'Bypass LAN & Local IP', 'Exclude 192.168.0.0/16'],
                    ['autoReconnect', 'Auto Reconnect', 'Recover dropped sockets'],
                    ['muxSniffing', 'Traffic Sniffing & Mux', 'Multiplex streams'],
                  ] as const
                ).map(([key, label, sub]) => (
                  <div key={key} className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-[#ECEEF4]">{label}</p>
                      <p className="text-[10.5px] text-[#787C90]">{sub}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggle(key)}
                      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                        settings[key] ? 'bg-[#4CAF50]' : 'bg-[#2B2D3A]'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                          settings[key] ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10.5px] text-[#8E92A4]">Custom DNS</label>
                  <input
                    className={`${inputCls} font-mono-tabular py-1.5 text-xs`}
                    value={settings.customDns}
                    onChange={(e) => onUpdateSettings({...settings, customDns: e.target.value})}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10.5px] text-[#8E92A4]">UDPGW Port</label>
                  <input
                    type="number"
                    className={`${inputCls} font-mono-tabular py-1.5 text-xs`}
                    value={settings.udpGwPort}
                    onChange={(e) =>
                      onUpdateSettings({...settings, udpGwPort: Number(e.target.value) || 7300})
                    }
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <button
                  type="button"
                  onClick={onBackupConfig}
                  className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#232532] text-xs font-semibold text-[#E2E4EC] hover:bg-[#2C2F3F]"
                >
                  <DownloadIcon size={14} />
                  Export Backup (.vtpro)
                </button>
                <label className="flex min-h-[34px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#232532] text-xs font-semibold text-[#E2E4EC] hover:bg-[#2C2F3F]">
                  <UploadIcon size={14} />
                  Restore Backup (.vtpro)
                  <input
                    type="file"
                    accept=".vtpro,.json"
                    onChange={handleRestoreFile}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={onResetDefaults}
                  className="min-h-[32px] w-full rounded-lg border border-[#3E2427] bg-[#24181B] text-[11px] font-medium text-[#EF7A7A] hover:bg-[#311E22]"
                >
                  Reset All App Defaults
                </button>
              </div>
            </div>
          )}

          {/* Drawer Feature Items Matching Screenshot */}
          <div className="divide-y divide-[#252734]">
            {/* 1. Payload Gen */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPayloadGen();
              }}
              className="flex w-full flex-col items-start px-5 py-3.5 text-left transition-colors hover:bg-[#1C1D26]"
            >
              <span className="text-[14.5px] font-semibold text-[#A0A4B5]">Payload Gen</span>
              <span className="mt-0.5 text-[12px] text-[#686C7E]">
                All-in-one HTTP &amp; WS builder
              </span>
            </button>

            {/* 2. Auto Ping with Checkbox */}
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[#1C1D26]">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAutoPing();
                }}
                className="min-w-0 flex-1 text-left"
              >
                <div className="text-[14.5px] font-semibold text-[#F1F2F6]">Auto Ping</div>
                <div className="mt-0.5 text-[12px] leading-snug text-[#8A8E9E]">
                  {settings.autoPingEnabled
                    ? `Enabled • ${settings.autoPingIntervalSec}s (Dest: ${settings.autoPingHost})`
                    : 'Disabled'}
                </div>
              </button>
              <button
                type="button"
                role="checkbox"
                aria-checked={settings.autoPingEnabled}
                aria-label="Toggle Auto Ping"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    autoPingEnabled: !settings.autoPingEnabled,
                  })
                }
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                  settings.autoPingEnabled
                    ? 'border-[#B4BBFF] bg-[#B4BBFF] text-[#16171E]'
                    : 'border-[#5D6173] bg-transparent text-transparent'
                }`}
              >
                <CheckIcon size={14} />
              </button>
            </div>

            {/* 3. Per-app proxy */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPerAppProxy();
              }}
              className="flex w-full flex-col items-start px-5 py-3.5 text-left transition-colors hover:bg-[#1C1D26]"
            >
              <span className="text-[14.5px] font-semibold text-[#F1F2F6]">Per-app proxy</span>
              <span className="mt-0.5 text-[12px] text-[#8A8E9E]">{perAppSubtitle}</span>
            </button>

            {/* 4. ShareNet */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenShareNet();
              }}
              className="flex w-full flex-col items-start px-5 py-3.5 text-left transition-colors hover:bg-[#1C1D26]"
            >
              <span className="text-[14.5px] font-semibold text-[#F1F2F6]">ShareNet</span>
              <span className="font-mono-tabular mt-0.5 text-[12px] text-[#8A8E9E]">
                {shareNetSubtitle}
              </span>
            </button>

            {/* 5. Load Balance */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLoadBalance();
              }}
              className="flex w-full flex-col items-start px-5 py-3.5 text-left transition-colors hover:bg-[#1C1D26]"
            >
              <span className="text-[14.5px] font-semibold text-[#F1F2F6]">Load Balance</span>
              <span className="mt-0.5 text-[12px] text-[#8A8E9E]">{lbSubtitle}</span>
            </button>

            {/* 6. Timeout */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTimeout();
              }}
              className="flex w-full flex-col items-start px-5 py-3.5 text-left transition-colors hover:bg-[#1C1D26]"
            >
              <span className="text-[14.5px] font-semibold text-[#F1F2F6]">Timeout</span>
              <span className="mt-0.5 text-[12px] text-[#8A8E9E]">{timeoutSubtitle}</span>
            </button>

            {/* 7. Theme */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTheme();
              }}
              className="flex w-full flex-col items-start px-5 py-3.5 text-left transition-colors hover:bg-[#1C1D26]"
            >
              <span className="text-[14.5px] font-semibold text-[#F1F2F6]">Theme</span>
              <span className="mt-0.5 text-[12px] text-[#8A8E9E]">{settings.theme}</span>
            </button>

            {/* 8. Reset (Protocol) */}
            <button
              type="button"
              onClick={() => {
                onResetProtocol();
                onClose();
              }}
              className="flex w-full flex-col items-start px-5 py-3.5 text-left transition-colors hover:bg-[#23191D]"
            >
              <span className="text-[14.5px] font-semibold text-[#C95252]">
                Reset ({activeProtocol})
              </span>
              <span className="mt-0.5 truncate text-[12px] text-[#8A8E9E] max-w-full">
                Tap to clear all {activeProtocol} settings back to default
              </span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};

/* 7. Auto Ping Modal */
export const AutoPingModal: React.FC<{
  settings: TunnelSettings;
  onSave: (next: TunnelSettings) => void;
  onClose: () => void;
}> = ({settings, onSave, onClose}) => {
  const [enabled, setEnabled] = useState(settings.autoPingEnabled);
  const [intervalSec, setIntervalSec] = useState(settings.autoPingIntervalSec);
  const [host, setHost] = useState(settings.autoPingHost);

  return (
    <ModalShell title="Auto Ping Settings" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl bg-[#1E1F27] px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-[#F1F2F6]">Enable Auto Ping</p>
            <p className="text-xs text-[#8E92A4]">Keep connection alive via periodic probe</p>
          </div>
          <button
            type="button"
            onClick={() => setEnabled((v) => !v)}
            className={`min-h-[34px] rounded-lg px-3.5 text-xs font-semibold ${
              enabled
                ? 'border border-[#3E8E41] bg-[#1C2E20] text-[#66BB6A]'
                : 'bg-[#282A36] text-[#9CA0B0]'
            }`}
          >
            {enabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div>
          <label className={labelCls}>Destination Host / URL</label>
          <input
            className={`${inputCls} font-mono-tabular`}
            value={host}
            onChange={(e) => setHost(e.target.value)}
            placeholder="www.google.com"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {['www.google.com', '1.1.1.1', 'connectivitycheck.gstatic.com'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setHost(preset)}
                className="rounded-md bg-[#232532] px-2.5 py-1 text-[11px] text-[#B4B8C9] hover:bg-[#2E3142]"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className={labelCls}>Ping Interval (seconds)</label>
          <div className="grid grid-cols-5 gap-2">
            {[5, 10, 15, 30, 60].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setIntervalSec(sec)}
                className={`min-h-[38px] rounded-lg text-xs font-semibold ${
                  intervalSec === sec
                    ? 'bg-[#3E4899] text-white'
                    : 'bg-[#232532] text-[#9CA0B0] hover:bg-[#2C2F3F]'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-[#252734] px-4 text-sm font-medium text-[#B8BCCB]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({
                ...settings,
                autoPingEnabled: enabled,
                autoPingIntervalSec: intervalSec,
                autoPingHost: host.trim() || 'www.google.com',
              });
              onClose();
            }}
            className="min-h-[40px] rounded-lg bg-[#3E4899] px-5 text-sm font-semibold text-white hover:bg-[#4B56B2]"
          >
            Save
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* 8. Per-app Proxy Modal */
const SAMPLE_APPS = [
  {pkg: 'com.whatsapp', name: 'WhatsApp'},
  {pkg: 'org.telegram.messenger', name: 'Telegram'},
  {pkg: 'com.google.android.youtube', name: 'YouTube'},
  {pkg: 'com.android.chrome', name: 'Chrome'},
  {pkg: 'com.zhiliaoapp.musically', name: 'TikTok'},
  {pkg: 'com.instagram.android', name: 'Instagram'},
  {pkg: 'com.mobile.legends', name: 'Mobile Legends'},
  {pkg: 'com.dts.freefireth', name: 'Free Fire'},
];

export const PerAppProxyModal: React.FC<{
  settings: TunnelSettings;
  onSave: (next: TunnelSettings) => void;
  onClose: () => void;
}> = ({settings, onSave, onClose}) => {
  const [enabled, setEnabled] = useState(settings.perAppProxyEnabled);
  const [mode, setMode] = useState<'Whitelist' | 'Bypass'>(settings.perAppProxyMode);
  const [apps, setApps] = useState<string[]>(settings.perAppProxyApps);
  const [customPkg, setCustomPkg] = useState('');

  const toggleApp = (pkg: string) => {
    setApps((prev) =>
      prev.includes(pkg) ? prev.filter((item) => item !== pkg) : [...prev, pkg]
    );
  };

  const handleAddCustom = () => {
    const val = customPkg.trim();
    if (!val) return;
    if (!apps.includes(val)) setApps((prev) => [...prev, val]);
    setCustomPkg('');
  };

  return (
    <ModalShell title="Per-app Proxy" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl bg-[#1E1F27] px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-[#F1F2F6]">Enable Per-app Proxy</p>
            <p className="text-xs text-[#8E92A4]">Filter which apps route through VPN</p>
          </div>
          <button
            type="button"
            onClick={() => setEnabled((v) => !v)}
            className={`min-h-[34px] rounded-lg px-3.5 text-xs font-semibold ${
              enabled
                ? 'border border-[#3E8E41] bg-[#1C2E20] text-[#66BB6A]'
                : 'bg-[#282A36] text-[#9CA0B0]'
            }`}
          >
            {enabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#121318] p-1">
          {(['Bypass', 'Whitelist'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                mode === m ? 'bg-[#313552] text-white' : 'text-[#8E92A4]'
              }`}
            >
              {m === 'Bypass' ? 'Bypass Selected' : 'Only Selected (Whitelist)'}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            className={`${inputCls} font-mono-tabular py-2 text-xs`}
            placeholder="Add package e.g. com.netflix.mediaclient"
            value={customPkg}
            onChange={(e) => setCustomPkg(e.target.value)}
          />
          <button
            type="button"
            onClick={handleAddCustom}
            className="shrink-0 rounded-lg bg-[#313552] px-3.5 text-xs font-semibold text-[#C5CAFF]"
          >
            Add
          </button>
        </div>

        <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
          {SAMPLE_APPS.map((app) => {
            const checked = apps.includes(app.pkg);
            return (
              <button
                key={app.pkg}
                type="button"
                onClick={() => toggleApp(app.pkg)}
                className="flex w-full items-center justify-between rounded-lg border border-[#252734] bg-[#14151B] px-3 py-2 text-left hover:border-[#34374A]"
              >
                <div>
                  <p className="text-xs font-semibold text-[#ECEEF4]">{app.name}</p>
                  <p className="font-mono-tabular text-[11px] text-[#7D8296]">{app.pkg}</p>
                </div>
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded border ${
                    checked
                      ? 'border-[#B4BBFF] bg-[#B4BBFF] text-[#16171E]'
                      : 'border-[#5D6173] text-transparent'
                  }`}
                >
                  <CheckIcon size={13} />
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-[#252734] px-4 text-sm font-medium text-[#B8BCCB]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({
                ...settings,
                perAppProxyEnabled: enabled,
                perAppProxyMode: mode,
                perAppProxyApps: apps,
              });
              onClose();
            }}
            className="min-h-[40px] rounded-lg bg-[#3E4899] px-5 text-sm font-semibold text-white hover:bg-[#4B56B2]"
          >
            Apply ({apps.length})
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* 9. ShareNet (Hotspot / Tethering Proxy) Modal */
export const ShareNetModal: React.FC<{
  settings: TunnelSettings;
  onSave: (next: TunnelSettings) => void;
  onClose: () => void;
}> = ({settings, onSave, onClose}) => {
  const [enabled, setEnabled] = useState(settings.shareNetEnabled);
  const [mode, setMode] = useState<'Non-Root' | 'Root'>(settings.shareNetMode);
  const [address, setAddress] = useState(settings.shareNetAddress);
  const [copied, setCopied] = useState(false);

  const handleCopyAddr = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <ModalShell title="ShareNet (Hotspot Tunnel)" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl bg-[#1E1F27] px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-[#F1F2F6]">Enable ShareNet</p>
            <p className="text-xs text-[#8E92A4]">Share VPN via Wi-Fi Hotspot / Tethering</p>
          </div>
          <button
            type="button"
            onClick={() => setEnabled((v) => !v)}
            className={`min-h-[34px] rounded-lg px-3.5 text-xs font-semibold ${
              enabled
                ? 'border border-[#3E8E41] bg-[#1C2E20] text-[#66BB6A]'
                : 'bg-[#282A36] text-[#9CA0B0]'
            }`}
          >
            {enabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#121318] p-1">
          {(['Non-Root', 'Root'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-md py-2 text-xs font-semibold ${
                mode === m ? 'bg-[#313552] text-white' : 'text-[#8E92A4]'
              }`}
            >
              {m === 'Non-Root' ? 'Non-Root (HTTP Proxy)' : 'Root (NAT Hotspot)'}
            </button>
          ))}
        </div>

        <div>
          <label className={labelCls}>Bind Address &amp; Port</label>
          <div className="flex gap-2">
            <input
              className={`${inputCls} font-mono-tabular`}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
            <button
              type="button"
              onClick={handleCopyAddr}
              className="flex shrink-0 items-center gap-1.5 rounded-lg bg-[#252734] px-3 text-xs font-semibold text-[#C5CAFF]"
            >
              {copied ? <CheckIcon size={14} className="text-[#66BB6A]" /> : <CopyIcon size={14} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-[#252734] px-4 text-sm font-medium text-[#B8BCCB]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({
                ...settings,
                shareNetEnabled: enabled,
                shareNetMode: mode,
                shareNetAddress: address.trim() || '192.168.43.1:8080',
              });
              onClose();
            }}
            className="min-h-[40px] rounded-lg bg-[#3E4899] px-5 text-sm font-semibold text-white hover:bg-[#4B56B2]"
          >
            Save
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* 10. Load Balance Modal */
export const LoadBalanceModal: React.FC<{
  lbGlobalEnabled: boolean;
  settings: TunnelSettings;
  tabProfiles: TunnelProfile[];
  onToggleGlobal: () => void;
  onToggleNodeLb: (id: string) => void;
  onUpdateStrategy: (strategy: TunnelSettings['lbStrategy']) => void;
  onClose: () => void;
}> = ({
  lbGlobalEnabled,
  settings,
  tabProfiles,
  onToggleGlobal,
  onToggleNodeLb,
  onUpdateStrategy,
  onClose,
}) => (
  <ModalShell title="Load Balance Pool" onClose={onClose}>
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl bg-[#1E1F27] px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-[#F1F2F6]">Enable Load Balancing</p>
          <p className="text-xs text-[#8E92A4]">Distribute &amp; failover traffic across nodes</p>
        </div>
        <button
          type="button"
          onClick={onToggleGlobal}
          className={`min-h-[34px] rounded-lg px-3.5 text-xs font-semibold ${
            lbGlobalEnabled
              ? 'border border-[#3E8E41] bg-[#1C2E20] text-[#66BB6A]'
              : 'bg-[#282A36] text-[#9CA0B0]'
          }`}
        >
          {lbGlobalEnabled ? 'ON' : 'OFF'}
        </button>
      </div>

      <div>
        <label className={labelCls}>Balancer Strategy</label>
        <div className="grid grid-cols-3 gap-2">
          {(['Round Robin', 'Least Ping', 'Failover'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onUpdateStrategy(s)}
              className={`min-h-[38px] rounded-lg px-2 text-xs font-semibold ${
                settings.lbStrategy === s
                  ? 'bg-[#3E4899] text-white'
                  : 'bg-[#232532] text-[#9CA0B0] hover:bg-[#2C2F3F]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className={labelCls}>Nodes in Pool</label>
        <div className="max-h-48 space-y-2 overflow-y-auto">
          {tabProfiles.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onToggleNodeLb(p.id)}
              className="flex w-full items-center justify-between rounded-lg border border-[#252734] bg-[#14151B] px-3.5 py-2.5 text-left hover:border-[#34374A]"
            >
              <div>
                <p className="text-xs font-semibold text-[#F1F2F6]">{p.name}</p>
                <p className="font-mono-tabular text-[11px] text-[#8A8E9E]">
                  {p.coreProtocol} • {p.host}:{p.port}
                </p>
              </div>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                  p.lbEnabled
                    ? 'border border-[#3E8E41] bg-[#1C2E20] text-[#66BB6A]'
                    : 'bg-[#232532] text-[#7D8296]'
                }`}
              >
                {p.lbEnabled ? 'READY' : 'OFF'}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex justify-end pt-1">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[40px] rounded-lg bg-[#3E4899] px-5 text-sm font-semibold text-white hover:bg-[#4B56B2]"
        >
          Done
        </button>
      </div>
    </div>
  </ModalShell>
);

/* 11. Timeout Modal */
export const TimeoutModal: React.FC<{
  settings: TunnelSettings;
  onSave: (next: TunnelSettings) => void;
  onClose: () => void;
}> = ({settings, onSave, onClose}) => {
  const [sec, setSec] = useState(settings.timeoutSec);

  return (
    <ModalShell title="Connection Timeout" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-xs text-[#9CA0B0]">
          Atur batas waktu respons soket sebelum tunnel melakukan reconnect otomatis.
        </p>

        <div className="grid grid-cols-3 gap-2">
          {[10, 15, 30, 45, 60, 120].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setSec(v)}
              className={`min-h-[40px] rounded-lg text-xs font-semibold ${
                sec === v
                  ? 'bg-[#3E4899] text-white'
                  : 'bg-[#232532] text-[#B4B8C9] hover:bg-[#2C2F3F]'
              }`}
            >
              {v === settings.autoPingIntervalSec && settings.autoPingEnabled
                ? `Default (${v}s)`
                : `${v} Seconds`}
            </button>
          ))}
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-[#252734] px-4 text-sm font-medium text-[#B8BCCB]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({...settings, timeoutSec: sec});
              onClose();
            }}
            className="min-h-[40px] rounded-lg bg-[#3E4899] px-5 text-sm font-semibold text-white hover:bg-[#4B56B2]"
          >
            Apply
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* 12. Theme Modal */
export const ThemeModal: React.FC<{
  settings: TunnelSettings;
  onSave: (next: TunnelSettings) => void;
  onClose: () => void;
}> = ({settings, onSave, onClose}) => {
  const themes: Array<{id: TunnelSettings['theme']; desc: string; swatch: string}> = [
    {id: 'Night', desc: 'Default obsidian dark (#121318)', swatch: '#121318'},
    {id: 'AMOLED', desc: 'Pure OLED black battery saver (#050507)', swatch: '#050507'},
    {id: 'Midnight', desc: 'Deep navy slate (#0B101D)', swatch: '#0B101D'},
  ];

  return (
    <ModalShell title="Appearance Theme" onClose={onClose}>
      <div className="space-y-2.5">
        {themes.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              onSave({...settings, theme: t.id});
              onClose();
            }}
            className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
              settings.theme === t.id
                ? 'border-[#9BA3F8] bg-[#222432]'
                : 'border-[#252734] bg-[#14151B] hover:border-[#34374A]'
            }`}
          >
            <div className="flex items-center gap-3">
              <span
                className="h-6 w-6 rounded-md border border-[#3A3D4D]"
                style={{backgroundColor: t.swatch}}
              />
              <div>
                <p className="text-sm font-semibold text-[#F1F2F6]">{t.id}</p>
                <p className="text-xs text-[#8A8E9E]">{t.desc}</p>
              </div>
            </div>
            {settings.theme === t.id && <CheckIcon size={17} className="text-[#9BA3F8]" />}
          </button>
        ))}
      </div>
    </ModalShell>
  );
};

