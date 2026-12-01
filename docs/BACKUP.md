# Backup & recovery

## What to back up
Everything lives in `NEXUS_DATA_DIR` (default `./data/nexus.db`, plus `-wal` and `-shm` files while the server is running).

## Encrypted backups (recommended)
- **In the app:** System & Security → Encrypted backup. Enter your password and a backup passphrase (min 12 characters). A `.nexusbak` file downloads. It contains all module data, photos and the vault (which stays encrypted inside). It does not contain your login account.
- **CLI (includes the account):** `npm run backup -- --out /secure/place/nexus-2026-12-01.nexusbak`

The format is JSON with a scrypt KDF (N=2¹⁷, r=8, p=1) and AES-256-GCM. Any modification makes decryption fail. Keep at least one copy offline (3-2-1 rule). Store the passphrase in your password manager.

## Restore
- **In the app:** System & Security → Restore. This replaces all data but keeps your current login.
- **CLI, new machine:**
  ```bash
  npm install && npm run restore -- --in nexus.nexusbak --with-account
  ```
  `--with-account` restores the login account from a CLI backup. Without it, run `npm run init` first.

## Raw file copy
Stop the server, then copy `data/nexus.db`. With the server running, use `sqlite3 data/nexus.db ".backup copy.db"`. Raw copies are **not encrypted** apart from the vault.

## Recovery scenarios
- **Forgot your login password:** `npm run reset-password` on the host. This revokes all sessions.
- **Forgot your vault passphrase:** the vault cannot be recovered, by design. Destroy it in the Vault module and create a new one.
- **Forgot your backup passphrase:** that backup cannot be recovered.
- **Corrupted database:** restore the latest `.nexusbak` file.
- **Delete everything:** System & Security → Delete all data (password + `DELETE EVERYTHING`), or stop the server and remove the data directory.
