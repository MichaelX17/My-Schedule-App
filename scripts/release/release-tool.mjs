#!/usr/bin/env node
/**
 * My Schedule App — Cross-Platform Release Tool
 *
 * Zero-dependency Node.js CLI (works identically on Linux and Windows) that manages:
 *   1. `keygen`   — Generate an Ed25519 release signing keypair (private PEM + 32-byte raw base64 public key)
 *   2. `bump`     — Sync SemVer across package.json, src-tauri/Cargo.toml, and src-tauri/tauri.conf.json
 *   3. `manifest` — Compute SHA-256 digests, build `latest.json`, and sign it into `latest.json.sig`
 *   4. `verify`   — Verify `latest.json.sig` and binary SHA-256 digests against the public key
 *
 * Usage:
 *   node scripts/release/release-tool.mjs keygen [--out-dir <dir>] [--force]
 *   node scripts/release/release-tool.mjs bump <X.Y.Z>
 *   node scripts/release/release-tool.mjs manifest [--dir <dir>] [--linux <path>] [--windows <path>]
 *       [--version <X.Y.Z>] [--notes <text> | --notes-file <path>]
 *       [--private-key <pem-path>] [--repo <owner/name>]
 *   node scripts/release/release-tool.mjs verify --dir <dir> [--public-key <b64-or-path>]
 *
 * Environment variables:
 *   UPDATE_SIGNING_PRIVATE_KEY       PEM string (or base64-encoded PEM) of the Ed25519 private key
 *   UPDATE_SIGNING_PRIVATE_KEY_PATH  Path to the Ed25519 private key PEM file
 *   MY_SCHEDULE_UPDATE_PUBKEY        Base64-encoded 32-byte raw Ed25519 public key
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "../..");
const DEFAULT_GITHUB_REPO = "MichaelX17/My-Schedule-App";
const DEFAULT_KEY_DIR = path.join(os.homedir(), ".my-schedule-release");

function die(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      flags.help = true;
    } else if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(arg);
    }
  }

  return { positionals, flags };
}

function isValidSemver(raw) {
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(raw);
}

function readCurrentVersion() {
  const tauriConfPath = path.join(ROOT_DIR, "src-tauri", "tauri.conf.json");
  const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, "utf8"));
  if (!tauriConf.version || !isValidSemver(tauriConf.version)) {
    die(`Invalid or missing version in ${tauriConfPath}`);
  }
  return tauriConf.version;
}

function detectTargetSchemaVersion() {
  const migrationsDir = path.join(ROOT_DIR, "src-tauri", "migrations");
  if (!fs.existsSync(migrationsDir)) {
    return null;
  }
  let maxVersion = 0;
  for (const entry of fs.readdirSync(migrationsDir)) {
    const match = /^(\d+)_.*\.sql$/i.exec(entry);
    if (match) {
      const num = Number.parseInt(match[1], 10);
      if (num > maxVersion) {
        maxVersion = num;
      }
    }
  }
  return maxVersion > 0 ? maxVersion : null;
}

function computeFileSha256(filePath) {
  const hash = crypto.createHash("sha256");
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest("hex").toLowerCase();
}

/**
 * Extracts the raw 32-byte Ed25519 public key from a Node KeyObject (matching ed25519-dalek).
 * SPKI DER for Ed25519 is always 44 bytes: 12-byte ASN.1 prefix + 32-byte raw key.
 */
function exportRawPublicKeyBase64(publicKeyObj) {
  const spkiDer = publicKeyObj.export({ type: "spki", format: "der" });
  if (spkiDer.length !== 44) {
    die(`Unexpected Ed25519 SPKI DER length: ${spkiDer.length}`);
  }
  const raw32 = spkiDer.subarray(spkiDer.length - 32);
  return raw32.toString("base64");
}

/**
 * Reconstructs a Node KeyObject from a base64-encoded 32-byte raw Ed25519 public key.
 */
function importRawPublicKeyBase64(pubkeyB64) {
  const raw32 = Buffer.from(pubkeyB64.trim(), "base64");
  if (raw32.length !== 32) {
    die(`Expected 32-byte Ed25519 public key, got ${raw32.length} bytes.`);
  }
  const spkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
  const spkiDer = Buffer.concat([spkiPrefix, raw32]);
  return crypto.createPublicKey({ key: spkiDer, format: "der", type: "spki" });
}

function loadPrivateKey(flags) {
  if (typeof flags["private-key"] === "string") {
    const keyPath = path.resolve(flags["private-key"]);
    if (!fs.existsSync(keyPath)) {
      die(`Private key file not found: ${keyPath}`);
    }
    return crypto.createPrivateKey(fs.readFileSync(keyPath, "utf8"));
  }

  if (process.env.UPDATE_SIGNING_PRIVATE_KEY) {
    const raw = process.env.UPDATE_SIGNING_PRIVATE_KEY.trim();
    const pem = raw.includes("BEGIN PRIVATE KEY")
      ? raw
      : Buffer.from(raw, "base64").toString("utf8");
    return crypto.createPrivateKey(pem);
  }

  const envPath = process.env.UPDATE_SIGNING_PRIVATE_KEY_PATH;
  const candidatePath = envPath
    ? path.resolve(envPath)
    : path.join(DEFAULT_KEY_DIR, "private.pem");

  if (!fs.existsSync(candidatePath)) {
    die(
      `Ed25519 private key not found at ${candidatePath}.\n` +
        `Run 'npm run release:keygen' first, or pass --private-key <path> / set UPDATE_SIGNING_PRIVATE_KEY.`
    );
  }
  return crypto.createPrivateKey(fs.readFileSync(candidatePath, "utf8"));
}

function cmdKeygen(flags) {
  const outDir =
    typeof flags["out-dir"] === "string"
      ? path.resolve(flags["out-dir"])
      : DEFAULT_KEY_DIR;

  const resolvedRoot = path.resolve(ROOT_DIR);
  if (outDir === resolvedRoot || outDir.startsWith(resolvedRoot + path.sep)) {
    die(
      `Refusing to generate private signing keys inside the repository (${outDir}).\n` +
        `Store keys outside the repo (default: ${DEFAULT_KEY_DIR}).`
    );
  }

  const privPath = path.join(outDir, "private.pem");
  const pubPath = path.join(outDir, "public.b64");

  if ((fs.existsSync(privPath) || fs.existsSync(pubPath)) && !flags.force) {
    die(
      `Signing key already exists in ${outDir}.\n` +
        `Keep your existing key so installed clients can verify future updates, or pass --force to overwrite.`
    );
  }

  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });

  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const privatePem = privateKey.export({ type: "pkcs8", format: "pem" });
  const publicB64 = exportRawPublicKeyBase64(publicKey);

  fs.writeFileSync(privPath, privatePem, { mode: 0o600 });
  fs.writeFileSync(pubPath, `${publicB64}\n`, { mode: 0o644 });

  console.log("==========================================");
  console.log(" Ed25519 Release Signing Keypair Created!");
  console.log("==========================================");
  console.log(`Private key (KEEP SECRET): ${privPath}`);
  console.log(`Public key file:           ${pubPath}`);
  console.log("");
  console.log("MY_SCHEDULE_UPDATE_PUBKEY (safe to embed in builds & GitHub repo variable):");
  console.log(`  ${publicB64}`);
  console.log("");
  console.log("Next steps:");
  console.log("  1. Back up private.pem in a secure password manager (NEVER commit to Git).");
  console.log("  2. For GitHub Actions releases, add two GitHub Secrets/Variables:");
  console.log("     - Secret:   UPDATE_SIGNING_PRIVATE_KEY  (full contents of private.pem)");
  console.log("     - Variable: MY_SCHEDULE_UPDATE_PUBKEY   (base64 public key above)");
}

function cmdBump(positionals) {
  const rawVersion = positionals[0];
  if (!rawVersion) {
    die("Usage: node scripts/release/release-tool.mjs bump <X.Y.Z>");
  }
  const nextVersion = rawVersion.trim().replace(/^v/, "");
  if (!isValidSemver(nextVersion)) {
    die(`Invalid SemVer version: '${rawVersion}'. Expected format like 0.2.0`);
  }

  const prevVersion = readCurrentVersion();

  // 1. package.json
  const pkgPath = path.join(ROOT_DIR, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  pkg.version = nextVersion;
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");

  // 2. src-tauri/tauri.conf.json
  const tauriConfPath = path.join(ROOT_DIR, "src-tauri", "tauri.conf.json");
  const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, "utf8"));
  tauriConf.version = nextVersion;
  fs.writeFileSync(tauriConfPath, `${JSON.stringify(tauriConf, null, 2)}\n`, "utf8");

  // 3. src-tauri/Cargo.toml (only the [package] version line)
  const cargoPath = path.join(ROOT_DIR, "src-tauri", "Cargo.toml");
  const cargoContent = fs.readFileSync(cargoPath, "utf8");
  const updatedCargo = cargoContent.replace(
    /^(\[package\][\s\S]*?^version\s*=\s*")([^"]+)(")/m,
    `$1${nextVersion}$3`
  );
  if (updatedCargo === cargoContent && prevVersion !== nextVersion) {
    die(`Failed to update version in ${cargoPath}`);
  }
  fs.writeFileSync(cargoPath, updatedCargo, "utf8");

  console.log(`Updated version: ${prevVersion} -> ${nextVersion}`);
  console.log("  - package.json");
  console.log("  - src-tauri/tauri.conf.json");
  console.log("  - src-tauri/Cargo.toml");
}

function findArtifactsInDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    return { linux: null, windows: null };
  }
  const files = fs
    .readdirSync(dirPath)
    .map((name) => path.join(dirPath, name))
    .filter((full) => fs.statSync(full).isFile());

  const linux =
    files.find((f) => f.toLowerCase().endsWith(".appimage")) ?? null;

  // Prefer portable .zip over raw .exe if both exist
  const windowsZip =
    files.find(
      (f) =>
        f.toLowerCase().endsWith(".zip") &&
        (f.toLowerCase().includes("windows") || f.toLowerCase().includes("win"))
    ) ?? files.find((f) => f.toLowerCase().endsWith(".zip"));
  const windowsExe = files.find((f) => f.toLowerCase().endsWith(".exe"));
  const windows = windowsZip ?? windowsExe ?? null;

  return { linux, windows };
}

function cmdManifest(flags) {
  const version = (
    typeof flags.version === "string" ? flags.version : readCurrentVersion()
  )
    .trim()
    .replace(/^v/, "");

  if (!isValidSemver(version)) {
    die(`Invalid SemVer version: '${version}'`);
  }

  const repo =
    typeof flags.repo === "string" ? flags.repo.trim() : DEFAULT_GITHUB_REPO;

  const outDir =
    typeof flags.dir === "string"
      ? path.resolve(flags.dir)
      : path.join(ROOT_DIR, "release-artifacts", `v${version}`);

  fs.mkdirSync(outDir, { recursive: true });

  const discovered = findArtifactsInDir(outDir);
  const linuxPath =
    typeof flags.linux === "string"
      ? path.resolve(flags.linux)
      : discovered.linux;
  const windowsPath =
    typeof flags.windows === "string"
      ? path.resolve(flags.windows)
      : discovered.windows;

  if (!linuxPath && !windowsPath) {
    die(
      `No release artifacts found in ${outDir}.\n` +
        `Place a Linux .AppImage and/or Windows .zip/.exe in ${outDir}, or pass --linux / --windows.`
    );
  }

  let notes = `Release v${version}`;
  if (typeof flags["notes-file"] === "string") {
    notes = fs.readFileSync(path.resolve(flags["notes-file"]), "utf8").trim();
  } else if (typeof flags.notes === "string") {
    notes = flags.notes.trim();
  }

  const platforms = {};

  if (linuxPath) {
    if (!fs.existsSync(linuxPath)) {
      die(`Linux artifact not found: ${linuxPath}`);
    }
    const filename = path.basename(linuxPath);
    if (!filename.toLowerCase().endsWith(".appimage")) {
      die(`Linux artifact must be a .AppImage file: ${filename}`);
    }
    const sha256 = computeFileSha256(linuxPath);
    platforms["linux-x86_64"] = {
      artifact_filename: filename,
      download_url: `https://github.com/${repo}/releases/download/v${version}/${filename}`,
      sha256,
    };
  }

  if (windowsPath) {
    if (!fs.existsSync(windowsPath)) {
      die(`Windows artifact not found: ${windowsPath}`);
    }
    const filename = path.basename(windowsPath);
    const lower = filename.toLowerCase();
    if (!lower.endsWith(".zip") && !lower.endsWith(".exe")) {
      die(`Windows artifact must be a .zip or .exe file: ${filename}`);
    }
    const sha256 = computeFileSha256(windowsPath);
    platforms["windows-x86_64"] = {
      artifact_filename: filename,
      download_url: `https://github.com/${repo}/releases/download/v${version}/${filename}`,
      sha256,
    };
  }

  const manifest = {
    version,
    pub_date: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    notes,
    target_schema_version: detectTargetSchemaVersion(),
    platforms,
  };

  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  const privateKey = loadPrivateKey(flags);
  const signature = crypto.sign(null, manifestBytes, privateKey);
  if (signature.length !== 64) {
    die(`Unexpected Ed25519 signature length: ${signature.length}`);
  }
  const signatureB64 = signature.toString("base64");

  // Self-verify immediately using the derived public key
  const publicKey = crypto.createPublicKey(privateKey);
  const verified = crypto.verify(null, manifestBytes, publicKey, signature);
  if (!verified) {
    die("Internal error: generated signature failed self-verification.");
  }

  const manifestPath = path.join(outDir, "latest.json");
  const sigPath = path.join(outDir, "latest.json.sig");

  fs.writeFileSync(manifestPath, manifestBytes);
  fs.writeFileSync(sigPath, `${signatureB64}\n`, "utf8");

  console.log("==========================================");
  console.log(` Signed Release Manifest Ready (v${version})`);
  console.log("==========================================");
  console.log(`Manifest:  ${manifestPath}`);
  console.log(`Signature: ${sigPath}`);
  console.log(`PubKey:    ${exportRawPublicKeyBase64(publicKey)}`);
  console.log("Platforms included:");
  for (const [key, info] of Object.entries(platforms)) {
    console.log(`  - ${key}: ${info.artifact_filename}`);
    console.log(`      sha256: ${info.sha256}`);
  }
  if (!platforms["linux-x86_64"] || !platforms["windows-x86_64"]) {
    console.log("");
    console.log(
      "Note: Only one platform is currently in this manifest. Once both OS artifacts are in the same folder, re-run 'npm run release:manifest' to include both."
    );
  }
}

function cmdVerify(flags) {
  const dir =
    typeof flags.dir === "string"
      ? path.resolve(flags.dir)
      : path.join(ROOT_DIR, "release-artifacts", `v${readCurrentVersion()}`);

  const manifestPath = path.join(dir, "latest.json");
  const sigPath = path.join(dir, "latest.json.sig");

  if (!fs.existsSync(manifestPath)) {
    die(`Manifest not found: ${manifestPath}`);
  }
  if (!fs.existsSync(sigPath)) {
    die(`Signature not found: ${sigPath}`);
  }

  let pubkeyB64 = null;
  if (typeof flags["public-key"] === "string") {
    const val = flags["public-key"].trim();
    pubkeyB64 = fs.existsSync(val) ? fs.readFileSync(val, "utf8").trim() : val;
  } else if (process.env.MY_SCHEDULE_UPDATE_PUBKEY) {
    pubkeyB64 = process.env.MY_SCHEDULE_UPDATE_PUBKEY.trim();
  } else {
    const defaultPub = path.join(DEFAULT_KEY_DIR, "public.b64");
    if (fs.existsSync(defaultPub)) {
      pubkeyB64 = fs.readFileSync(defaultPub, "utf8").trim();
    }
  }

  if (!pubkeyB64) {
    die(
      "No public key provided. Pass --public-key <base64-or-path> or set MY_SCHEDULE_UPDATE_PUBKEY."
    );
  }

  const manifestBytes = fs.readFileSync(manifestPath);
  const sigBytes = Buffer.from(fs.readFileSync(sigPath, "utf8").trim(), "base64");
  const pubKeyObj = importRawPublicKeyBase64(pubkeyB64);

  const ok = crypto.verify(null, manifestBytes, pubKeyObj, sigBytes);
  if (!ok) {
    die("SIGNATURE VERIFICATION FAILED: latest.json.sig does not match latest.json!");
  }

  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  console.log(`Signature OK for v${manifest.version}`);

  for (const [platformKey, artifact] of Object.entries(manifest.platforms ?? {})) {
    const artifactPath = path.join(dir, artifact.artifact_filename);
    if (!fs.existsSync(artifactPath)) {
      console.log(`  [WARN] ${platformKey}: ${artifact.artifact_filename} not present locally in ${dir}`);
      continue;
    }
    const actualSha = computeFileSha256(artifactPath);
    if (actualSha !== artifact.sha256.toLowerCase()) {
      die(
        `SHA-256 MISMATCH for ${artifact.artifact_filename}!\n` +
          `  Expected: ${artifact.sha256}\n` +
          `  Actual:   ${actualSha}`
      );
    }
    console.log(`  [OK]   ${platformKey}: ${artifact.artifact_filename} (SHA-256 verified)`);
  }
}

function printHelp() {
  console.log(`My Schedule App — Release Tool

Commands:
  keygen    Generate an Ed25519 signing keypair outside the repository
  bump      Sync a new SemVer across package.json, Cargo.toml, and tauri.conf.json
  manifest  Generate latest.json and sign it into latest.json.sig
  verify    Verify latest.json, latest.json.sig, and artifact SHA-256 hashes

Examples:
  node scripts/release/release-tool.mjs keygen
  node scripts/release/release-tool.mjs bump 0.2.0
  node scripts/release/release-tool.mjs manifest --dir release-artifacts/v0.2.0 --notes "Bug fixes and new features"
  node scripts/release/release-tool.mjs verify --dir release-artifacts/v0.2.0
`);
}

const { positionals, flags } = parseArgs(process.argv.slice(2));
const command = positionals[0];

if (!command || flags.help) {
  printHelp();
  process.exit(0);
}

switch (command) {
  case "keygen":
    cmdKeygen(flags);
    break;
  case "bump":
    cmdBump(positionals.slice(1));
    break;
  case "manifest":
    cmdManifest(flags);
    break;
  case "verify":
    cmdVerify(flags);
    break;
  default:
    die(`Unknown command '${command}'. Run with --help to see available commands.`);
}
