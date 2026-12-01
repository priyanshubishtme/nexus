/**
 * Secure Vault cryptography (runs only in the browser, via Web Crypto).
 *
 *  - Key derivation: PBKDF2-HMAC-SHA256, 600,000 iterations (OWASP 2023+), 16-byte random salt.
 *  - Encryption: AES-256-GCM (authenticated), fresh 96-bit random IV per write.
 *  - Associated data binds each ciphertext to its item id, so records cannot be swapped.
 *  - The derived key is non-extractable and lives only in memory until the vault locks.
 *
 * The server stores salt, iteration count, a verifier ciphertext and item ciphertexts.
 * It never receives the passphrase, the key or any plaintext.
 */
export const VAULT_ITERATIONS = 600_000;
const VERIFIER = 'NEXUS-VAULT-VERIFIER-v1';
const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s);
}
export function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

export function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n));
}

export async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations = VAULT_ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptJson(key: CryptoKey, value: unknown, aad: string): Promise<{ iv: string; ciphertext: string }> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, enc.encode(JSON.stringify(value)));
  return { iv: b64(iv), ciphertext: b64(ct) };
}

export async function decryptJson<T>(key: CryptoKey, item: { iv: string; ciphertext: string }, aad: string): Promise<T> {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(item.iv), additionalData: enc.encode(aad) }, key, unb64(item.ciphertext));
  return JSON.parse(dec.decode(pt)) as T;
}

export interface VaultMetaWire {
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  verifierIv: string;
  verifier: string;
}

/** Create vault metadata for a new passphrase. Returns the unlocked key too. */
export async function createVaultMeta(passphrase: string, iterations = VAULT_ITERATIONS): Promise<{ meta: VaultMetaWire; key: CryptoKey }> {
  const salt = randomBytes(16);
  const key = await deriveKey(passphrase, salt, iterations);
  const v = await encryptJson(key, VERIFIER, 'verifier');
  return { meta: { kdf: 'PBKDF2-SHA256', iterations, salt: b64(salt), verifierIv: v.iv, verifier: v.ciphertext }, key };
}

/** Derive and check a key against the stored verifier. Returns null for a wrong passphrase. */
export async function unlockVault(passphrase: string, meta: VaultMetaWire): Promise<CryptoKey | null> {
  const key = await deriveKey(passphrase, unb64(meta.salt), meta.iterations);
  try {
    const v = await decryptJson<string>(key, { iv: meta.verifierIv, ciphertext: meta.verifier }, 'verifier');
    return v === VERIFIER ? key : null;
  } catch {
    return null;
  }
}

/** Passphrase strength estimate (length + character classes); advisory only. */
export function passphraseStrength(p: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  let pool = 0;
  if (/[a-z]/.test(p)) pool += 26;
  if (/[A-Z]/.test(p)) pool += 26;
  if (/\d/.test(p)) pool += 10;
  if (/[^A-Za-z0-9]/.test(p)) pool += 33;
  const bits = p.length * Math.log2(Math.max(pool, 1));
  const score = (bits < 40 ? 0 : bits < 60 ? 1 : bits < 80 ? 2 : bits < 100 ? 3 : 4) as 0 | 1 | 2 | 3 | 4;
  return { score, label: ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'][score] };
}
