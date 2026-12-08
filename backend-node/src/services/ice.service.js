import { env } from "../config/env.js";

const FALLBACK = [{ urls: "stun:stun.l.google.com:19302" }];
const CACHE_MS = 60 * 60 * 1000;

let cache = { servers: null, expires: 0 };

export async function fetchIceServers() {
  if (cache.servers && Date.now() < cache.expires) return cache.servers;

  if (!env.meteredDomain || !env.meteredApiKey) return FALLBACK;

  try {
    const url =
      `https://${env.meteredDomain}/api/v1/turn/credentials` +
      `?apiKey=${encodeURIComponent(env.meteredApiKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`Metered responded ${res.status}`);

    const servers = await res.json();
    cache = { servers, expires: Date.now() + CACHE_MS };
    return servers;
  } catch (err) {
    console.warn("ICE fetch failed, using STUN only:", err.message);
    return FALLBACK;
  }
}