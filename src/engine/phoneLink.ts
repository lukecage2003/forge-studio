/**
 * WATCH ON THE PHONE — what the address behind the code says, shared by Forge (lib/phone) and by the page the phone
 * opens (tel.html, src/tel). The two find each other through public relays (Trystero, MIT), which see neither the film
 * nor who is talking: the meeting place and its key are drawn at random and stand after the « # », a part of an address
 * that no server ever receives. The film then goes straight from the computer to the phone.
 */
export const PHONE_APP = 'forge-studio-telephone';
export interface PhoneLink { room: string; key: string; /** tests only: a relay on this computer */ port?: number }
/** the card sent ahead of the film */
export interface Film { name: string; who: string; format: string; seconds: number; size: number }
/** what the computer is doing, told to the phone while it waits */
export interface PhoneNews { step: 'prepare' | 'envoie' | 'erreur'; /** 0..1 */ x: number; note?: string }

const random = (bytes: number) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/\+/g, '-').replace(/\//g, '_');
export const newLink = (): PhoneLink => ({ room: random(12), key: random(24) });
const here = (host: string) => host === 'localhost' || host === '127.0.0.1';
/** the page for the phone: next to Forge when Forge is on the web, else (PC application) on its site */
export const addressOf = (l: PhoneLink, base: string, site: string) => new URL(`tel.html#${l.room}.${l.key}${l.port ? `.${l.port}` : ''}`, /^https:/.test(base) || here(new URL(base).hostname) ? base : site).href;
export function readAddress(hash: string, host: string): PhoneLink | null {
  const m = /^#([\w-]{16})\.([\w-]{32})(?:\.(\d{2,5}))?$/.exec(hash);
  return m ? { room: m[1], key: m[2], ...(m[3] && here(host) ? { port: +m[3] } : {}) } : null;
}
/** the settings of the meeting, the same on both sides */
export const meeting = (l: PhoneLink) => ({ appId: PHONE_APP, password: l.key, identity: 'none' as const, maxReceiveBytes: 700 * 1024 ** 2, ...(l.port ? { relayConfig: { urls: [`ws://127.0.0.1:${l.port}`] } } : {}) });
