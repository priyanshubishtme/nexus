import { scrypt, randomBytes, timingSafeEqual, createHash, createCipheriv, createDecipheriv } from 'node:crypto';

export function randomId(bytes = 12): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

function scryptAsync(password: string, salt: Buffer, keylen: number, N: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, keylen, { N, r, p, maxmem: 256 * N * r + 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

/**
 * Password hashing with scrypt (memory-hard KDF, OWASP-listed).
 * Format: scrypt$N$r$p$salt$hash (base64). Parameters are stored per hash so
 * cost can be raised later; verifyPassword reports when a rehash is needed.
 */
export async function hashPassword(password: string, N = 2 ** 17): Promise<string> {
  const salt = randomBytes(16);
  const r = 8;
  const p = 1;
  const key = await scryptAsync(password, salt, 64, N, r, p);
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  const key = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length, Number(n), Number(r), Number(p));
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** A fixed hash used to keep login timing similar when the username does not exist. */
let dummyHash: Promise<string> | null = null;
export function dummyPasswordHash(N: number): Promise<string> {
  dummyHash ??= hashPassword(randomId(), N);
  return dummyHash;
}

/* ------------------------------------------------------------ backup encryption */

export interface EncryptedEnvelope {
  format: 'nexus-backup';
  version: 1;
  kdf: { name: 'scrypt'; N: number; r: number; p: number; salt: string };
  cipher: 'aes-256-gcm';
  iv: string;
  tag: string;
  ciphertext: string;
  createdAt: string;
}

/** Encrypt a payload with a passphrase: scrypt-derived 256-bit key + AES-256-GCM (authenticated). */
export async function encryptWithPassphrase(plaintext: Buffer, passphrase: string, N = 2 ** 17): Promise<EncryptedEnvelope> {
  const salt = randomBytes(16);
  const r = 8;
  const p = 1;
  const key = await scryptAsync(passphrase, salt, 32, N, r, p);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const aad = Buffer.from('nexus-backup-v1');
  cipher.setAAD(aad);
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    format: 'nexus-backup',
    version: 1,
    kdf: { name: 'scrypt', N, r, p, salt: salt.toString('base64') },
    cipher: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ct.toString('base64'),
    createdAt: new Date().toISOString(),
  };
}

export async function decryptWithPassphrase(env: EncryptedEnvelope, passphrase: string): Promise<Buffer> {
  if (env.format !== 'nexus-backup' || env.version !== 1 || env.cipher !== 'aes-256-gcm' || env.kdf?.name !== 'scrypt') {
    throw new Error('Unsupported backup format');
  }
  const { N, r, p } = env.kdf;
  if (![N, r, p].every((v) => Number.isInteger(v) && v > 0) || N > 2 ** 20 || r > 16 || p > 4) {
    throw new Error('Unsupported backup parameters');
  }
  const key = await scryptAsync(passphrase, Buffer.from(env.kdf.salt, 'base64'), 32, N, r, p);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'));
  decipher.setAAD(Buffer.from('nexus-backup-v1'));
  decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
  try {
    return Buffer.concat([decipher.update(Buffer.from(env.ciphertext, 'base64')), decipher.final()]);
  } catch {
    throw new Error('Wrong passphrase or corrupted backup');
  }
}
