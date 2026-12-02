import { describe, expect, it } from 'vitest';

import { evaluateDbReadiness } from './readiness';

describe('evaluateDbReadiness', () => {
  it('returns ready when database is configured and reachable in production', () => {
    expect(evaluateDbReadiness('production', true, true)).toEqual({
      ready: true,
      status: 'ready',
      database: 'connected',
    });
  });

  it('fails closed in production when database is not configured', () => {
    expect(evaluateDbReadiness('production', false, false)).toEqual({
      ready: false,
      status: 'not_ready',
      database: 'unconfigured',
    });
  });

  it('fails closed when database is configured but unreachable', () => {
    expect(evaluateDbReadiness('production', true, false)).toEqual({
      ready: false,
      status: 'not_ready',
      database: 'unreachable',
    });
  });

  it('allows development skeleton startup without database configured', () => {
    expect(evaluateDbReadiness('development', false, false)).toEqual({
      ready: true,
      status: 'ready',
      database: 'unconfigured_dev',
    });
  });
});
