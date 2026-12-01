# NEXUS security model

NEXUS is a **single-user personal app** meant to run on your own machine or a private network. This document states what is protected, how, and what is not. A login screen alone does not make a system secure. **Get an independent security review before you store real sensitive credentials.**

## Threat model

| In scope | Out of scope |
|---|---|
| Someone using your unlocked browser after you walk away (auto-lock, vault lock) | Malware or a keylogger on your device |
| Other websites attacking your NEXUS session (CSRF, CORS, clickjacking, XSS) | An attacker with root on the host while NEXUS is unlocked |
| Online password guessing (rate limit and lockout) | Nation-state or targeted forensic attacks |
| Theft of the database file: vault and backups stay encrypted | Theft of the database file: **other module data is readable** |
| Theft of a backup file (encrypted) | Weak passphrases chosen by the user |

## Controls implemented

- **Authentication.** One account, created only from the CLI (`npm run init`). There is no registration endpoint. Passwords are hashed with **scrypt** (N=2¹⁷, r=8, p=1, 16-byte salt, Node `crypto`), and parameters are stored per hash. The minimum length is 12 characters. Unknown usernames get the same error and timing path.
- **Brute force.** 10 attempts per IP per 15 minutes, plus an account lockout of 15 minutes after 8 consecutive failures.
- **Sessions.** A 256-bit random token in an `HttpOnly`, `SameSite=Strict` cookie (`Secure` and `__Host-` with `NEXUS_SECURE_COOKIES=true`). Only the SHA-256 of the token is stored. The token rotates on login. Sessions **lock after 30 minutes idle** on the server, plus a client-side auto-lock timer, and expire after 12 hours. Changing the password revokes other sessions.
- **Lock.** A locked session returns `423` for every data endpoint until the password is entered again.
- **CSRF.** A per-session synchronizer token in the `X-CSRF-Token` header. Origin checks reject cross-origin writes, and non-JSON writes are refused, so form posts can't be used.
- **XSS.** React escaping, and no `dangerouslySetInnerHTML`. Rich text is stored as ProseMirror JSON and rendered by TipTap, never as raw HTML. Links are limited to http(s).
- **CSP.** `default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`, plus no-referrer, nosniff and a Permissions-Policy. `style-src` allows `'unsafe-inline'` because the animation libraries set style attributes; scripts remain strictly self-hosted.
- **Validation.** Every write is validated with zod schemas shared with the client. SQL uses bound parameters, and column names come only from static metadata.
- **Uploads.** Images are accepted by magic bytes only: PNG, JPEG, GIF, WebP, up to 10 MB. SVG is rejected. Files are served with `Content-Security-Policy: sandbox`.
- **Secure Vault.** Encryption happens **in the browser**: PBKDF2-HMAC-SHA256 with 600,000 iterations derives a key from a passphrase separate from the login password, and AES-256-GCM encrypts each item with a fresh IV. The item id is bound as associated data. The key is non-extractable, kept only in memory, and wiped on lock, inactivity, tab hide or navigation. The server stores only ciphertext and never sees the passphrase or plaintext. Clipboard copies are cleared after a timeout.
- **Backups.** Encrypted backups use scrypt to derive the key and AES-256-GCM to encrypt, with authenticated tamper detection. Export, backup, restore, wipe and vault destruction all require re-entering the password. Security events go to an audit log.
- **Deletion.** SQLite runs with `PRAGMA secure_delete=ON`, and a wipe runs `VACUUM`.
- **Privacy.** No third-party requests, CDNs, fonts, analytics or tracking. Fonts are bundled. The assistant runs locally. Voice recognition is opt-in, and the disclosure explains that Chromium sends audio to its vendor.
- **Secrets.** No credentials in source. Configuration comes from `.env` (git-ignored). The database directory is created `0700` and the file `0600`.

## Limitations

1. **Journal, tasks, finance, memories and other modules are not encrypted at rest.** Anyone who can read `data/nexus.db` can read them. Use full-disk encryption (FileVault, BitLocker, LUKS) and protect the host account.
2. **The vault design is standard but has not been audited.** PBKDF2 was chosen because it is the only password KDF available in Web Crypto; Argon2id would be stronger. The server cannot rate-limit vault unlocks, because only the client can verify the passphrase, so offline guessing is limited only by PBKDF2 cost and passphrase strength. **For real passwords, use an established manager** (Bitwarden, 1Password, KeePassXC) and store only references in NEXUS.
3. A compromised browser, extension or host defeats all of these protections.
4. `secure_delete` cannot guarantee erasure on SSDs, journaling filesystems or existing backups.
5. Rate limiting is in memory and resets when the server restarts.
6. The in-browser lock is a convenience control. Closing the tab doesn't end the server session until it idles out; use **Lock** or **Sign out**.
7. There is no 2FA or WebAuthn yet.
8. Losing the vault passphrase means losing the vault contents. Losing a backup passphrase makes that backup unrecoverable.

## Reporting

This is a personal project. Review changes to `server/auth.ts`, `server/app.ts` and `web/src/lib/vaultCrypto.ts` with particular care.
