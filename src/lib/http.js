import { encoder } from './crypto.js';

export const SECURITY_HEADERS = { 'x-content-type-options': 'nosniff' };
export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY_HEADERS, ...headers },
  });
}
export function fail(message, status = 400, headers = {}) { return json({ ok: false, error: message }, status, headers); }
export function redirectWithCookies(location, cookies) {
  const headers = new Headers({ location, 'cache-control': 'no-store' });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(null, { status: 302, headers });
}
export function textWithCookies(message, status, cookies) {
  const headers = new Headers({ 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...SECURITY_HEADERS });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(message, { status, headers });
}
export function getCookie(request, name) {
  const cookies = request.headers.get('Cookie') || '';
  const match = cookies.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  if (!match) return '';
  try { return decodeURIComponent(match[1]); } catch { return ''; }
}
export async function readJson(request, maxBytes = 2_000_000) {
  const length = Number(request.headers.get('content-length') || 0);
  if (length > maxBytes) throw new Error('Requête trop volumineuse.');
  const text = await request.text();
  if (encoder.encode(text).length > maxBytes) throw new Error('Requête trop volumineuse.');
  const data = JSON.parse(text || '{}');
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Corps JSON invalide.');
  return data;
}
// APP_ORIGIN sans slash final (évite « // » dans l'URL Google et un contrôle d'origine qui échoue)
export function appOrigin(env) { return String((env && env.APP_ORIGIN) || '').trim().replace(/\/+$/, ''); }
// Protection CSRF : une requête qui modifie des données doit venir du site lui-même.
export function isSameOrigin(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase());
  if (!origin) return !unsafe || request.headers.get('Sec-Fetch-Site') === 'same-origin';
  return origin === url.origin || (!!appOrigin(env) && origin === appOrigin(env));
}
export function clientIp(request) { return request.headers.get('CF-Connecting-IP') || ''; }
// Réseau d'une adresse (IPv4 /24, IPv6 /48) : seule cette forme est enregistrée pour les visites.
export function maskIp(ip) {
  if (!ip) return '';
  if (!ip.includes(':')) return ip.split('.').slice(0, 3).join('.') + '.0';
  const [head, tail] = ip.split('::');
  const a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return full.slice(0, 3).join(':') + '::';
}
