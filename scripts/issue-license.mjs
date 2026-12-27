#!/usr/bin/env node
/**
 * H1 Technology Offline License Issuance Utility for Menova Local.
 * Keep the generated private key strictly offline on the administrator's secure machine.
 *
 * Usage:
 *   node scripts/issue-license.mjs generate-keys
 *   node scripts/issue-license.mjs issue --private-key ~/.menova-vendor/keys/menova-prod-private.pem --license-id LIC-001 --cafe "Aroma House" --fingerprint A1B2C3D4E5F67890 --days 365
 *   node scripts/issue-license.mjs issue --private-key ~/.menova-vendor/keys/menova-prod-private.pem --license-id LIC-002 --cafe "Aroma House" --fingerprint A1B2C3D4E5F67890 --perpetual
 */
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = true;
      } else {
        args[key] = next;
        i += 1;
      }
    }
  }
  return args;
}

const [command, ...rest] = process.argv.slice(2);

if (command === 'generate-keys') {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  console.log('=== PUBLIC KEY (Bundle in DEFAULT_PUBLIC_KEY_PEM) ===');
  console.log(publicKey.export({ type: 'spki', format: 'pem' }));
  console.log('=== PRIVATE KEY (Keep strictly offline; NEVER bundle in app) ===');
  console.log(privateKey.export({ type: 'pkcs8', format: 'pem' }));
} else if (command === 'issue') {
  const opts = parseArgs(rest);
  const fingerprint = String(opts['fingerprint'] ?? opts['machine'] ?? '').trim().toUpperCase();
  if (!opts['private-key'] || !opts['license-id'] || !opts['cafe'] || fingerprint.length < 8) {
    console.error(
      'Missing required flags: --private-key, --license-id, --cafe, --fingerprint <16-char-machine-id>'
    );
    process.exit(1);
  }
  const pem = readFileSync(String(opts['private-key']), 'utf8');
  const privKey = createPrivateKey(pem);
  const isPerpetual = Boolean(opts['perpetual']);
  const days = Number.parseInt(String(opts['days'] ?? '365'), 10);
  const now = new Date();
  const expiresAt = isPerpetual
    ? null
    : new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();

  const payload = {
    licenseId: String(opts['license-id']),
    productId: 'menova-local',
    cafeIdentifier: String(opts['cafe']),
    machineFingerprint: fingerprint,
    issuedAt: now.toISOString(),
    expiresAt,
    isPerpetual
  };

  const canonical = JSON.stringify(payload);
  const signature = sign(null, Buffer.from(canonical, 'utf8'), privKey).toString('base64');
  const envelope = { payload, signature };

  console.log('=== SIGNED JSON LICENSE ===');
  console.log(JSON.stringify(envelope, null, 2));
  console.log('\n=== BASE64 LICENSE TOKEN ===');
  console.log(Buffer.from(JSON.stringify(envelope), 'utf8').toString('base64'));
} else {
  console.log('Commands: generate-keys | issue');
  process.exit(1);
}
