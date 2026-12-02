# Publishing a Release (GitHub Actions)

This guide documents the exact workflow for bumping the app version, committing to `production`, and creating a release tag to trigger GitHub Actions.

---

## 1. Prerequisites & Branch Rules

- **Release branch:** `production`
- **Tag format:** `v<X.Y.Z>` (e.g., `v0.1.3`) — pushing any tag matching `v*` triggers `.github/workflows/release.yml`.
- **GitHub Actions secrets/variables (already configured in repo settings):**
  - Secret: `UPDATE_SIGNING_PRIVATE_KEY` (Ed25519 private key PEM)
  - Variable: `MY_SCHEDULE_UPDATE_PUBKEY` (base64 32-byte Ed25519 public key)

---

## 2. Bump the Version

1. Check the current branch, latest tag, and working tree:
   ```bash
   git status
   git branch -vv
   git tag -l --sort=-v:refname
   ```

2. Bump the SemVer across `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`:
   ```bash
   node scripts/release/release-tool.mjs bump <X.Y.Z>
   ```
   *(Also update the `my-schedule-app` package version in `src-tauri/Cargo.lock` to `<X.Y.Z>` if needed.)*

---

## 3. Run Verification Checks

Run frontend checks:
```bash
npm run typecheck
npm run lint
npm run test
```

Run Rust tests (use `-j 2` on Windows if paging file limits occur):
```bash
cargo test --manifest-path src-tauri/Cargo.toml --offline -j 2 --lib --test updater --test audit_enhancements
```

---

## 4. Commit, Tag, and Push to `production`

1. Stage and commit all changes on `production`:
   ```bash
   git add -A
   git commit -m "chore: release v<X.Y.Z>"
   ```
   *(If git author identity is not configured globally on the machine, pass `-c user.name=MichaelX17 -c user.email=mfpersonal777@gmail.com` before `commit`.)*

2. Create the release tag:
   ```bash
   git tag v<X.Y.Z>
   ```

3. Push both `production` and the tag to `origin`:
   ```bash
   git push origin production v<X.Y.Z>
   ```
   > **Note for AI assistants:** If `git push` hangs or fails with `unable to get password from user` because Git Credential Manager requires interactive sign-in, stop and ask the user to run `git push origin production v<X.Y.Z>` in their own terminal.

---

## 5. GitHub Actions Output & Publishing

Pushing `v<X.Y.Z>` automatically runs `.github/workflows/release.yml`:
1. **`build-linux`** (`ubuntu-22.04`): Builds `MyScheduleApp-v<X.Y.Z>-linux-x86_64.AppImage`.
2. **`build-windows`** (`windows-latest`): Builds `MyScheduleApp-v<X.Y.Z>-windows-x64-portable.zip`.
3. **`publish-release`**: Generates and signs `latest.json` + `latest.json.sig`, then creates a **Draft GitHub Release** with all 4 assets attached.

To make the release live to users:
1. Open **GitHub → Releases** for `MichaelX17/My-Schedule-App`.
2. Review the **Draft** release for `v<X.Y.Z>` and click **Publish release**.
