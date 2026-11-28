export type ProtocolTab =
  | 'SSH'
  | 'SlowDNS'
  | 'UDP Custom'
  | 'OVPN'
  | 'Xray'
  | 'XrayDNS';

export type XrayCoreProtocol = 'TROJAN' | 'VLESS' | 'VMESS' | 'SS';

export type ConnectionState = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED';

export interface TunnelProfile {
  id: string;
  name: string;
  protocolTab: ProtocolTab;
  coreProtocol: string; // e.g. 'TROJAN', 'VLESS', 'VMESS', 'SSH', 'SLOWDNS', 'UDP', 'OVPN', 'XRAYDNS'
  transport: string; // e.g. 'WS+TLS', 'GRPC+TLS', 'SSH+WS', 'UDP', 'DNS'
  host: string;
  port: number;
  passwordOrUuid: string;
  sni: string;
  wsPath: string;
  wsHost?: string;
  allowInsecure: boolean;
  lbEnabled: boolean;
  latencyMs: number | null;
  sshUser?: string;
  slowDnsNs?: string;
  slowDnsPubKey?: string;
  slowDnsResolver?: string;
  ovpnConfig?: string;
  udpPortRange?: string;
  createdAt: number;
}

export interface PayloadConfig {
  enabled: boolean;
  mode: 'CUSTOM' | 'SPLIT' | 'DIRECT';
  template: string;
  bugHost: string;
  method: 'GET' | 'CONNECT' | 'POST' | 'HEAD';
  injection: 'Normal' | 'Front' | 'Back';
  keepAlive: boolean;
  onlineHost: boolean;
  forwardHost: boolean;
}

export interface ProxyConfig {
  enabled: boolean;
  type: 'HTTP' | 'HTTPS' | 'SOCKS5' | 'SOCKS4';
  host: string;
  port: number;
  username: string;
  password: string;
}

export interface TunnelSettings {
  dnsForwarding: boolean;
  customDns: string;
  udpGwPort: number;
  wakeLock: boolean;
  bypassLan: boolean;
  autoReconnect: boolean;
  muxSniffing: boolean;
  lbStrategy: 'Round Robin' | 'Least Ping' | 'Failover';
  autoPingEnabled: boolean;
  autoPingIntervalSec: number;
  autoPingHost: string;
  perAppProxyEnabled: boolean;
  perAppProxyMode: 'Whitelist' | 'Bypass';
  perAppProxyApps: string[];
  shareNetEnabled: boolean;
  shareNetMode: 'Non-Root' | 'Root';
  shareNetAddress: string;
  timeoutSec: number;
  theme: 'Night' | 'AMOLED' | 'Midnight';
}

export type LogLevel = 'INFO' | 'CORE' | 'TLS' | 'LB' | 'DNS' | 'WARN' | 'ERR';

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  message: string;
}
