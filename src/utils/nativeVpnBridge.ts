import {
  LogLevel,
  PayloadConfig,
  ProxyConfig,
  TunnelProfile,
  TunnelSettings,
} from '../types/tunnel';

interface ViraVpnPluginApi {
  startVpn(opts: {configJson: string; settingsJson: string}): Promise<{started: boolean}>;
  stopVpn(): Promise<{stopped: boolean}>;
  getStatus(): Promise<{connected: boolean}>;
  pingHost(opts: {host: string; port: number}): Promise<{
    reachable: boolean;
    latencyMs: number;
    error?: string;
  }>;
  addListener?(
    event: 'vpnLog' | 'vpnStats',
    cb: (data: Record<string, unknown>) => void
  ): Promise<{remove: () => void}>;
}

declare global {
  interface Window {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: {
        ViraVpn?: ViraVpnPluginApi;
      };
    };
  }
}

export function getNativeVpnPlugin(): ViraVpnPluginApi | null {
  if (typeof window === 'undefined') return null;
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.ViraVpn) {
    return cap.Plugins.ViraVpn;
  }
  return null;
}

export function isNativeAndroid(): boolean {
  return getNativeVpnPlugin() !== null;
}

export function buildXrayCoreConfigJson(
  activeNode: TunnelProfile,
  lbNodes: TunnelProfile[],
  lbEnabled: boolean,
  settings: TunnelSettings,
  payload: PayloadConfig,
  proxy: ProxyConfig
): string {
  const nodesToBuild =
    lbEnabled && lbNodes.length > 0
      ? lbNodes
      : [activeNode];

  const outbounds = nodesToBuild.map((node, idx) => {
    const proto = node.coreProtocol.toLowerCase();
    const network = node.transport.includes('GRPC') ? 'grpc' : 'ws';
    const security = node.transport.includes('TLS') ? 'tls' : 'none';
    return {
      tag: `node-${idx}-${node.name}`,
      protocol: proto === 'ss' ? 'shadowsocks' : proto === 'xraydns' ? 'vless' : proto,
      settings:
        proto === 'trojan'
          ? {
              servers: [
                {
                  address: node.host,
                  port: node.port,
                  password: node.passwordOrUuid,
                },
              ],
            }
          : {
              vnext: [
                {
                  address: node.host,
                  port: node.port,
                  users: [
                    {
                      id: node.passwordOrUuid,
                      encryption: 'none',
                    },
                  ],
                },
              ],
            },
      streamSettings: {
        network,
        security,
        tlsSettings:
          security === 'tls'
            ? {
                serverName: node.sni || node.host,
                allowInsecure: node.allowInsecure,
              }
            : undefined,
        wsSettings:
          network === 'ws'
            ? {
                path: node.wsPath || '/',
                headers: {
                  Host: payload.enabled && payload.bugHost ? payload.bugHost : node.wsHost || node.sni || node.host,
                },
              }
            : undefined,
        sockopt: proxy.enabled
          ? {
              dialerProxy: 'remote-proxy',
            }
          : undefined,
      },
    };
  });

  if (proxy.enabled) {
    outbounds.push({
      tag: 'remote-proxy',
      protocol: proxy.type.toLowerCase().startsWith('socks') ? 'socks' : 'http',
      settings: {
        servers: [
          {
            address: proxy.host,
            port: proxy.port,
            ...(proxy.username
              ? {
                  users: [
                    {
                      user: proxy.username,
                      pass: proxy.password,
                    },
                  ],
                }
              : {}),
          },
        ],
      },
    } as never);
  }

  const inbounds: Array<Record<string, unknown>> = [
    {
      tag: 'socks-in',
      port: 10808,
      listen: '127.0.0.1',
      protocol: 'socks',
      sniffing: {
        enabled: settings.muxSniffing,
        destOverride: ['http', 'tls'],
      },
      settings: {
        auth: 'noauth',
        udp: true,
      },
    },
  ];

  if (settings.shareNetEnabled) {
    const parts = settings.shareNetAddress.split(':');
    const listenIp = parts[0] || '0.0.0.0';
    const listenPort = Number(parts[1]) || 8080;
    inbounds.push({
      tag: 'sharenet-http',
      port: listenPort,
      listen: listenIp,
      protocol: 'http',
    });
  }

  const routing: Record<string, unknown> = {
    domainStrategy: 'AsIs',
    rules: [] as Array<Record<string, unknown>>,
  };

  if (lbEnabled && nodesToBuild.length > 1) {
    routing.balancers = [
      {
        tag: 'vira-lb',
        selector: ['node-'],
        strategy: {
          type: settings.lbStrategy === 'Least Ping' ? 'leastPing' : 'random',
        },
      },
    ];
    (routing.rules as Array<Record<string, unknown>>).push({
      type: 'field',
      inboundTag: ['socks-in', 'sharenet-http'],
      balancerTag: 'vira-lb',
    });
  }

  return JSON.stringify(
    {
      log: {loglevel: 'warning'},
      dns: settings.dnsForwarding ? {servers: [settings.customDns]} : undefined,
      inbounds,
      outbounds,
      routing,
    },
    null,
    2
  );
}

export function subscribeNativeVpnEvents(
  onLog: (level: LogLevel, message: string) => void,
  onStats: (txBytes: number, rxBytes: number) => void
): () => void {
  const plugin = getNativeVpnPlugin();
  if (!plugin?.addListener) return () => {};

  const handles: Array<{remove: () => void}> = [];

  plugin
    .addListener('vpnLog', (data) => {
      const level = String(data.level || 'CORE') as LogLevel;
      const msg = String(data.message || '');
      if (msg) onLog(level, msg);
    })
    .then((h) => handles.push(h))
    .catch(() => {});

  plugin
    .addListener('vpnStats', (data) => {
      const tx = Number(data.txBytes || 0);
      const rx = Number(data.rxBytes || 0);
      onStats(tx, rx);
    })
    .then((h) => handles.push(h))
    .catch(() => {});

  return () => {
    handles.forEach((h) => {
      try {
        h.remove();
      } catch {
        // ignore
      }
    });
  };
}
