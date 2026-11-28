import {PayloadConfig, ProtocolTab, TunnelProfile} from '../types/tunnel';

export function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes.toFixed(0)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function getTimestamp(): string {
  const now = new Date();
  return [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

export function buildShareUri(profile: TunnelProfile): string {
  const tag = encodeURIComponent(profile.name || 'vira-node');
  const host = profile.host || '127.0.0.1';
  const port = profile.port || 443;

  if (profile.coreProtocol === 'TROJAN') {
    const params = new URLSearchParams();
    params.set('type', profile.transport.includes('GRPC') ? 'grpc' : 'ws');
    params.set('security', profile.transport.includes('TLS') ? 'tls' : 'none');
    if (profile.wsPath) params.set('path', profile.wsPath);
    if (profile.sni) params.set('sni', profile.sni);
    if (profile.wsHost) params.set('host', profile.wsHost);
    if (profile.allowInsecure) params.set('allowInsecure', '1');
    return `trojan://${encodeURIComponent(profile.passwordOrUuid || 'pass')}@${host}:${port}?${params.toString()}#${tag}`;
  }

  if (profile.coreProtocol === 'VLESS') {
    const params = new URLSearchParams();
    params.set('encryption', 'none');
    params.set('type', profile.transport.includes('GRPC') ? 'grpc' : 'ws');
    params.set('security', profile.transport.includes('TLS') ? 'tls' : 'none');
    if (profile.wsPath) params.set('path', profile.wsPath);
    if (profile.sni) params.set('sni', profile.sni);
    if (profile.wsHost) params.set('host', profile.wsHost);
    return `vless://${profile.passwordOrUuid || crypto.randomUUID()}@${host}:${port}?${params.toString()}#${tag}`;
  }

  if (profile.coreProtocol === 'VMESS') {
    const vmessObj = {
      v: '2',
      ps: profile.name,
      add: host,
      port: String(port),
      id: profile.passwordOrUuid,
      aid: '0',
      scy: 'auto',
      net: profile.transport.includes('GRPC') ? 'grpc' : 'ws',
      type: 'none',
      host: profile.wsHost || profile.sni || host,
      path: profile.wsPath || '/',
      tls: profile.transport.includes('TLS') ? 'tls' : '',
      sni: profile.sni || host,
    };
    const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(vmessObj))));
    return `vmess://${encoded}`;
  }

  if (profile.coreProtocol === 'SSH') {
    const user = encodeURIComponent(profile.sshUser || 'root');
    const pass = encodeURIComponent(profile.passwordOrUuid || '');
    return `ssh://${user}:${pass}@${host}:${port}#${tag}`;
  }

  return `viratunnel://${profile.protocolTab.toLowerCase().replace(/\s+/g, '')}/${host}:${port}?name=${tag}`;
}

export function buildRawConfigJson(profile: TunnelProfile): string {
  if (profile.protocolTab === 'Xray' || profile.protocolTab === 'XrayDNS') {
    const proto = profile.coreProtocol.toLowerCase();
    return JSON.stringify(
      {
        tag: profile.name,
        protocol: proto === 'ss' ? 'shadowsocks' : proto,
        settings: {
          servers: [
            {
              address: profile.host,
              port: profile.port,
              password: profile.passwordOrUuid,
            },
          ],
        },
        streamSettings: {
          network: profile.transport.includes('GRPC') ? 'grpc' : 'ws',
          security: profile.transport.includes('TLS') ? 'tls' : 'none',
          tlsSettings: {
            serverName: profile.sni || profile.host,
            allowInsecure: profile.allowInsecure,
          },
          wsSettings: {
            path: profile.wsPath || '/',
            headers: {
              Host: profile.wsHost || profile.sni || profile.host,
            },
          },
        },
      },
      null,
      2
    );
  }

  return JSON.stringify(profile, null, 2);
}

export function parseTunnelUri(rawLine: string, fallbackTab: ProtocolTab = 'Xray'): TunnelProfile | null {
  const line = rawLine.trim();
  if (!line) return null;

  try {
    if (line.startsWith('vmess://')) {
      const b64 = line.slice('vmess://'.length).trim();
      const decoded = decodeURIComponent(escape(atob(b64)));
      const data = JSON.parse(decoded);
      const isTls = data.tls === 'tls' || String(data.port) === '443';
      const net = String(data.net || 'ws').toUpperCase();
      return {
        id: `node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: data.ps || data.add || 'vmess-node',
        protocolTab: fallbackTab === 'XrayDNS' ? 'XrayDNS' : 'Xray',
        coreProtocol: 'VMESS',
        transport: `${net}${isTls ? '+TLS' : ''}`,
        host: data.add || 'example.com',
        port: Number(data.port) || 443,
        passwordOrUuid: data.id || '',
        sni: data.sni || data.host || data.add || '',
        wsPath: data.path || '/',
        wsHost: data.host || '',
        allowInsecure: false,
        lbEnabled: true,
        latencyMs: null,
        createdAt: Date.now(),
      };
    }

    if (line.startsWith('trojan://') || line.startsWith('vless://')) {
      const isTrojan = line.startsWith('trojan://');
      const url = new URL(line);
      const params = url.searchParams;
      const type = (params.get('type') || 'ws').toUpperCase();
      const security = (params.get('security') || (url.port === '443' ? 'tls' : 'none')).toUpperCase();
      const transport = security === 'TLS' || security === 'REALITY' ? `${type}+TLS` : type;
      const name = decodeURIComponent(url.hash.replace(/^#/, '')) || url.hostname;
      return {
        id: `node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        protocolTab: fallbackTab === 'XrayDNS' ? 'XrayDNS' : 'Xray',
        coreProtocol: isTrojan ? 'TROJAN' : 'VLESS',
        transport,
        host: url.hostname,
        port: Number(url.port) || 443,
        passwordOrUuid: decodeURIComponent(url.username || ''),
        sni: params.get('sni') || params.get('host') || url.hostname,
        wsPath: params.get('path') || '/',
        wsHost: params.get('host') || '',
        allowInsecure: params.get('allowInsecure') === '1',
        lbEnabled: true,
        latencyMs: null,
        createdAt: Date.now(),
      };
    }

    if (line.startsWith('ss://')) {
      const hashIdx = line.indexOf('#');
      const name = hashIdx !== -1 ? decodeURIComponent(line.slice(hashIdx + 1)) : 'ss-node';
      const body = (hashIdx !== -1 ? line.slice(5, hashIdx) : line.slice(5)).split('?')[0];
      let host = 'ss.server.com';
      let port = 8388;
      let secret = '';
      if (body.includes('@')) {
        const [cred, addr] = body.split('@');
        const [h, p] = addr.split(':');
        host = h || host;
        port = Number(p) || port;
        secret = cred;
      } else {
        const decoded = atob(body);
        const [cred, addr] = decoded.split('@');
        const [h, p] = (addr || '').split(':');
        host = h || host;
        port = Number(p) || port;
        secret = cred || '';
      }
      return {
        id: `node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        protocolTab: 'Xray',
        coreProtocol: 'SS',
        transport: 'TCP',
        host,
        port,
        passwordOrUuid: secret,
        sni: '',
        wsPath: '',
        allowInsecure: false,
        lbEnabled: true,
        latencyMs: null,
        createdAt: Date.now(),
      };
    }

    if (line.startsWith('ssh://')) {
      const url = new URL(line);
      const name = decodeURIComponent(url.hash.replace(/^#/, '')) || url.hostname;
      return {
        id: `node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        protocolTab: 'SSH',
        coreProtocol: 'SSH',
        transport: Number(url.port) === 443 ? 'SSH+WS' : 'SSH',
        host: url.hostname,
        port: Number(url.port) || 22,
        sshUser: decodeURIComponent(url.username || 'root'),
        passwordOrUuid: decodeURIComponent(url.password || ''),
        sni: url.hostname,
        wsPath: '/',
        allowInsecure: false,
        lbEnabled: false,
        latencyMs: null,
        createdAt: Date.now(),
      };
    }
  } catch {
    return null;
  }

  return null;
}

export function generatePayloadString(cfg: PayloadConfig): string {
  const host = cfg.bugHost.trim() || 'bug.host.com';
  const lines: string[] = [];

  if (cfg.injection === 'Front') {
    lines.push(`${cfg.method} http://${host}/ HTTP/1.1[crlf]Host: ${host}[crlf]`);
  } else if (cfg.injection === 'Back') {
    lines.push(`${cfg.method} [host_port] [protocol][crlf]Host: ${host}[crlf]`);
  } else {
    lines.push(`${cfg.method} / HTTP/1.1[crlf]Host: ${host}[crlf]Upgrade: websocket[crlf]`);
  }

  if (cfg.onlineHost) lines.push('X-Online-Host: ' + host + '[crlf]');
  if (cfg.forwardHost) lines.push('X-Forwarded-For: ' + host + '[crlf]');
  if (cfg.keepAlive) lines.push('Connection: Keep-Alive[crlf]');

  if (cfg.mode === 'SPLIT') {
    return `${lines.join('')}[split]CONNECT [host_port] HTTP/1.1[crlf][crlf]`;
  }
  return `${lines.join('')}[crlf]`;
}
