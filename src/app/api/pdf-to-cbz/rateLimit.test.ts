/**
 * @jest-environment node
 */

import {
  checkRateLimit,
  getClientIp,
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

    expect(getClientIp(headers)).toBe('unknown');
    expect(getClientIp(headers, true)).toBe('203.0.113.9');
  });
});
