# GitHub Release Updater Architecture & Publishing Guide — My Schedule App

**Configured Release Repository:** `https://github.com/MichaelX17/My-Schedule-App`

## 1. Cross-Platform Portable Update Design (Windows `.exe` / `.zip` + Linux `.AppImage`)

My Schedule App supports **both Windows and Linux** in a single GitHub Release using a Rust-owned, cryptographically verified portable updater (`src-tauri/src/updater/mod.rs`).

Why a custom portable updater instead of standard `tauri-plugin-updater`?
- Standard `tauri-plugin-updater` targets OS installers (MSI/NSIS) and does not safely swap standalone portable `.exe` or `.AppImage` binaries living beside a `data/` directory, nor does it automatically create a SQLite `VACUUM INTO` safety backup before replacing the binary.

## 2. How Updates Work Step-by-Step

1. **Check for Updates (Read-Only):**
   - The app detects its current platform key (`windows-x86_64` on Windows, `linux-x86_64` on Linux).
   - It fetches `latest.json` and `latest.json.sig` over HTTPS from:
     - `https://github.com/MichaelX17/My-Schedule-App/releases/latest/download/latest.json`
     - `https://github.com/MichaelX17/My-Schedule-App/releases/latest/download/latest.json.sig`
2. **Ed25519 Signature Verification (First!):**
   - Verifies `latest.json.sig` against the trusted Ed25519 public key embedded via `MY_SCHEDULE_UPDATE_PUBKEY` **before** trusting any version, URL, or SHA-256 hash inside `latest.json`.
   - Rejects tampered manifests, missing signatures, non-HTTPS URLs, or non-repo URLs.
3. **Version & Platform Selection:**
   - Compares `manifest.version` against the running version using strict `semver` (rejects downgrades).
   - Selects the matching entry from `manifest.platforms["windows-x86_64"]` (`.exe` or `.zip`) or `manifest.platforms["linux-x86_64"]` (`.AppImage`).
4. **User-Consented Download, SHA-256 Check & Safety Backup:**
   - Nothing is downloaded or replaced without explicit user action in **Settings → GitHub Releases & Updates**.
   - On click of **Back Up & Stage**:
     1. Downloads the platform artifact over HTTPS.
     2. Verifies its **SHA-256** digest against the Ed25519-signed `sha256` field.
     3. Creates and validates a pre-update SQLite `VACUUM INTO` **safety backup** in `data/backups/manual/safety_*.sqlite`.
     4. Atomically stages the verified binary inside `data/updates/staged/v<version>/` and writes the OS-specific apply/rollback helper:
        - **Windows:** `apply-update.ps1` (replaces `MyScheduleApp.exe`, preserves `data\`, rolls back automatically on failure)
        - **Linux:** `apply-update.sh` (replaces `MyScheduleApp.AppImage`, `chmod +x`, preserves `data/`, rolls back automatically on failure)
5. **Migration Safety:**
   - Database migrations run only when the new binary launches; if a migration fails, SQLx rolls back the transaction and the pre-update safety backup remains intact in `data/backups/manual/`.

## 3. Multi-Platform Signed Manifest Schema (`latest.json`)

```json
{
  "version": "0.2.0",
  "pub_date": "2026-12-01T12:00:00Z",
  "notes": "Bug fixes and improvements.",
  "target_schema_version": 7,
  "platforms": {
    "windows-x86_64": {
      "artifact_filename": "MyScheduleApp-v0.2.0-windows-x64.exe",
      "download_url": "https://github.com/MichaelX17/My-Schedule-App/releases/download/v0.2.0/MyScheduleApp-v0.2.0-windows-x64.exe",
      "sha256": "<64-char-lowercase-hex-sha256>"
    },
    "linux-x86_64": {
      "artifact_filename": "MyScheduleApp-v0.2.0-linux-x86_64.AppImage",
      "download_url": "https://github.com/MichaelX17/My-Schedule-App/releases/download/v0.2.0/MyScheduleApp-v0.2.0-linux-x86_64.AppImage",
      "sha256": "<64-char-lowercase-hex-sha256>"
    }
  }
}
```

## 4. Publishing a Signed Windows + Linux Release

> **Security Rule:** Never commit the Ed25519 private signing key to Git or log it in CI output. Store it only outside the repository (default `~/.my-schedule-release/private.pem`) and in GitHub Actions Secrets (`UPDATE_SIGNING_PRIVATE_KEY`). Inject the base64 public key into builds via `MY_SCHEDULE_UPDATE_PUBKEY`.

### One-Time Key Setup

Generate your Ed25519 release signing keypair once (stored safely outside the repo in `~/.my-schedule-release/`):

```bash
npm run release:keygen
```

This creates:
- `~/.my-schedule-release/private.pem` — keep secret & backed up safely
- `~/.my-schedule-release/public.b64` — base64 32-byte public key for `MY_SCHEDULE_UPDATE_PUBKEY`

---

### Option A: Automated Release via GitHub Actions (Recommended)

In your GitHub repository **Settings → Secrets and variables → Actions**, add:
- **Secret:** `UPDATE_SIGNING_PRIVATE_KEY` = full contents of `private.pem`
- **Variable:** `MY_SCHEDULE_UPDATE_PUBKEY` = contents of `public.b64`

Then, whenever you finish a feature/fix and want to ship a new release:

```bash
npm run release:bump -- 0.2.0
git commit -am "chore: release v0.2.0"
git tag v0.2.0
git push origin main --tags
```

The workflow (`.github/workflows/release.yml`) automatically builds Linux (`.AppImage`) and Windows (portable `.zip`) in parallel, generates and signs `latest.json` + `latest.json.sig`, verifies all SHA-256 digests, and creates a **Draft GitHub Release** with all 4 files attached. Review the draft on GitHub and click **Publish release**.

---

### Option B: Manual Local Release (Linux + Windows Machines)

1. Bump the version across `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`:
   ```bash
   npm run release:bump -- 0.2.0
   ```
2. On **Linux**, build the `.AppImage` into `release-artifacts/v0.2.0/`:
   ```bash
   npm run release:linux
   ```
3. On **Windows**, build the portable `.zip` into `release-artifacts\v0.2.0\`:
   ```powershell
   pwsh -File scripts/windows/build-release.ps1
   ```
4. Copy both built binaries into the same `release-artifacts/v0.2.0/` directory, then generate, sign, and verify `latest.json` + `latest.json.sig`:
   ```bash
   npm run release:manifest -- --dir release-artifacts/v0.2.0 --notes "Your release notes here"
   npm run release:verify -- --dir release-artifacts/v0.2.0
   ```
5. Create a GitHub Release tagged `v0.2.0` on `https://github.com/MichaelX17/My-Schedule-App/releases` and upload all 4 files from `release-artifacts/v0.2.0/`:
   - `MyScheduleApp-v0.2.0-linux-x86_64.AppImage`
   - `MyScheduleApp-v0.2.0-windows-x64-portable.zip`
   - `latest.json`
   - `latest.json.sig`
