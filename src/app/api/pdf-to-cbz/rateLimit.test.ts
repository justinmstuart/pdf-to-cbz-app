/**
 * @jest-environment node
 */

import {
  checkRateLimit,
  getClientIp,
  refundRateLimit,
  resetRateLimit,
} from './rateLimit';

describe('rateLimit', () => {
  beforeEach(() => {
    resetRateLimit();
  });

  it('evicts old buckets when the bucket cap is reached', () => {
    expect(
      checkRateLimit('first', {
        maxRequests: 1,
        windowMs: 60_000,
        now: 1_000,
        maxBuckets: 2,
      }).allowed,
    ).toBe(true);
    expect(
      checkRateLimit('second', {
        maxRequests: 1,
        windowMs: 60_000,
        now: 1_000,
        maxBuckets: 2,
      }).allowed,
    ).toBe(true);
    expect(
      checkRateLimit('third', {
        maxRequests: 1,
        windowMs: 60_000,
        now: 1_000,
        maxBuckets: 2,
      }).allowed,
    ).toBe(true);

    // The oldest key was evicted, so it receives a fresh bucket.
    expect(
      checkRateLimit('first', {
        maxRequests: 1,
        windowMs: 60_000,
        now: 1_001,
        maxBuckets: 2,
      }).allowed,
    ).toBe(true);
  });

  it('only trusts forwarding headers when explicitly enabled', () => {
    const headers = new Headers({
      'x-forwarded-for': '203.0.113.9, 10.0.0.1',
    });

    expect(getClientIp(headers)).toBeNull();
    expect(getClientIp(headers, true)).toBe('203.0.113.9');
  });

  it('refunds a consumed request without moving the window', () => {
    const first = checkRateLimit('client', {
      maxRequests: 1,
      windowMs: 60_000,
      now: 1_000,
    });
    expect(first.allowed).toBe(true);
    expect(
      checkRateLimit('client', {
        maxRequests: 1,
        windowMs: 60_000,
        now: 1_001,
      }).allowed,
    ).toBe(false);

    refundRateLimit('client', first.resetAt, 1_001);

    expect(
      checkRateLimit('client', {
        maxRequests: 1,
        windowMs: 60_000,
        now: 1_002,
      }).allowed,
    ).toBe(true);
  });

  it('does not refund a bucket from an expired window', () => {
    const first = checkRateLimit('client', {
      maxRequests: 1,
      windowMs: 60_000,
      now: 1_000,
    });
    expect(first.allowed).toBe(true);

    const nextWindow = checkRateLimit('client', {
      maxRequests: 1,
      windowMs: 60_000,
      now: 61_001,
    });
    expect(nextWindow.allowed).toBe(true);

    refundRateLimit('client', first.resetAt, 61_001);

    expect(
      checkRateLimit('client', {
        maxRequests: 1,
        windowMs: 60_000,
        now: 61_002,
      }).allowed,
    ).toBe(false);
  });
});
