import type { CDPSession, Page } from 'playwright';
import type { NetworkProfile } from '../types/index.js';

export interface AppliedThrottle {
  cpuRate: number;
  network: NetworkProfile | null;
}

export async function cdpFor(page: Page): Promise<CDPSession> {
  return page.context().newCDPSession(page);
}

export async function setCpuRate(cdp: CDPSession, rate: number): Promise<void> {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Math.max(1, rate) });
}

export async function setNetwork(cdp: CDPSession, net: NetworkProfile | null): Promise<void> {
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: net?.latencyMs ?? 0,
    downloadThroughput: net ? (net.downloadKbps * 1024) / 8 : -1,
    uploadThroughput: net ? (net.uploadKbps * 1024) / 8 : -1,
  });
}

/** Apply CPU slowdown and network conditions from a profile (PLAN.md 2.7). */
export async function applyThrottle(page: Page, t: AppliedThrottle): Promise<CDPSession> {
  const cdp = await cdpFor(page);
  await setCpuRate(cdp, t.cpuRate);
  await setNetwork(cdp, t.network);
  return cdp;
}
