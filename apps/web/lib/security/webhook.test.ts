import { describe, expect, it } from 'vitest';

import {
  computeHmacSha256Hex,
  verifyBearerSecret,
  verifyRunStatusSignature,
  verifyWebhookSignature,
} from './webhook';

describe('PEP-2 & PEP-3 Edge Webhook and Internal Auth Guards', () => {
  const sampleSecret = 'unit-test-hmac-key-for-sinergi';

  it('verifies valid webhook HMAC-SHA256 signature matching Apps Script canonical format', async () => {
    const timestamp = '1765339200';
    const nonce = 'nonce-uuid-1234567890-abcdef';
    const rawBody = '{"source_key":"pdrb_sulsel","event":"validate"}';
    const expectedHex = await computeHmacSha256Hex(
      sampleSecret,
      `${timestamp}.${nonce}.${rawBody}`,
    );

    const res = await verifyWebhookSignature({
      secret: sampleSecret,
      timestamp,
      nonce,
      rawBody,
      signature: `sha256=${expectedHex}`,
      nowSeconds: 1765339260,
    });
    expect(res.ok).toBe(true);
  });

  it('rejects expired timestamp, short nonce, or tampered body', async () => {
    const timestamp = '1765339200';
    const nonce = 'nonce-uuid-1234567890-abcdef';
    const rawBody = '{"source_key":"pdrb_sulsel","event":"publish"}';
    const hex = await computeHmacSha256Hex(sampleSecret, `${timestamp}.${nonce}.${rawBody}`);

    const expired = await verifyWebhookSignature({
      secret: sampleSecret,
      timestamp,
      nonce,
      rawBody,
      signature: `sha256=${hex}`,
      nowSeconds: 1765339600,
    });
    expect(expired.ok).toBe(false);

    const tampered = await verifyWebhookSignature({
      secret: sampleSecret,
      timestamp,
      nonce,
      rawBody: '{"source_key":"pdrb_sulsel","event":"validate"}',
      signature: `sha256=${hex}`,
      nowSeconds: 1765339210,
    });
    expect(tampered.ok).toBe(false);

    const shortNonce = await verifyWebhookSignature({
      secret: sampleSecret,
      timestamp,
      nonce: 'too-short',
      rawBody,
      signature: `sha256=${hex}`,
      nowSeconds: 1765339210,
    });
    expect(shortNonce.ok).toBe(false);
  });

  it('verifies valid run-status polling HMAC signature matching Apps Script format', async () => {
    const runId = '550e8400-e29b-41d4-a716-446655440000';
    const timestamp = '1765339200';
    const hex = await computeHmacSha256Hex(sampleSecret, `${runId}:${timestamp}`);

    const okRes = await verifyRunStatusSignature({
      secret: sampleSecret,
      runId,
      timestamp,
      signature: `sha256=${hex}`,
      nowSeconds: 1765339220,
    });
    expect(okRes.ok).toBe(true);

    const badRes = await verifyRunStatusSignature({
      secret: sampleSecret,
      runId: 'other-run-id',
      timestamp,
      signature: `sha256=${hex}`,
      nowSeconds: 1765339220,
    });
    expect(badRes.ok).toBe(false);
  });

  it('enforces constant-time Bearer authentication for PEP-3 cron/internal endpoints', () => {
    expect(verifyBearerSecret('Bearer my-internal-test-token', 'my-internal-test-token')).toBe(
      true,
    );
    expect(verifyBearerSecret('Bearer wrong-token', 'my-internal-test-token')).toBe(false);
    expect(verifyBearerSecret(null, 'my-internal-test-token')).toBe(false);
    expect(verifyBearerSecret('Bearer anything', '')).toBe(false);
  });
});
