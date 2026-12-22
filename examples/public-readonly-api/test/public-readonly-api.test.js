import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ApiError,
  safePublicGet,
  getAnchors,
  getAnchorBySlug,
  getCorridors,
  getCorridorBySlug,
  getRates,
  getRateHistory,
  getReputation,
  getReputationBySlug,
  validateSlug,
  validateDays,
} from '../client.js';

function createMockFetch({ status = 200, statusText = 'OK', headers = {}, body = {} } = {}) {
  const headerMap = new Map();
  for (const [k, v] of Object.entries(headers)) {
    headerMap.set(k.toLowerCase(), String(v));
  }
  if (!headerMap.has('content-type')) {
    headerMap.set('content-type', 'application/json');
  }

  return async function mockFetch(url, options = {}) {
    return {
      ok: status >= 200 && status < 300,
      status,
      statusText,
      headers: {
        get: (h) => headerMap.get(h.toLowerCase()) ?? null,
      },
      json: async () => {
        if (typeof body === 'string') {
          return JSON.parse(body);
        }
        return body;
      },
      url,
      options,
    };
  };
}

describe('StellarCore Public Read-Only API Client', () => {
  describe('Input Validation', () => {
    it('validates corridor and anchor slugs correctly', () => {
      assert.equal(validateSlug('usdc-brl'), 'usdc-brl');
      assert.equal(validateSlug('anchor_123'), 'anchor_123');
      assert.equal(validateSlug('  stellar  '), 'stellar');

      assert.throws(() => validateSlug(''), /non-empty string/);
      assert.throws(() => validateSlug(null), /non-empty string/);
      assert.throws(() => validateSlug('bad/slug'), /invalid characters/);
      assert.throws(() => validateSlug('slug?injection=1'), /invalid characters/);
      assert.throws(() => validateSlug('slug;rm -rf'), /invalid characters/);
    });

    it('validates history days parameter correctly', () => {
      assert.equal(validateDays(30), 30);
      assert.equal(validateDays('7'), 7);
      assert.equal(validateDays(undefined), undefined);
      assert.equal(validateDays(null), undefined);

      assert.throws(() => validateDays(0), /between 1 and 365/);
      assert.throws(() => validateDays(-5), /between 1 and 365/);
      assert.throws(() => validateDays(366), /between 1 and 365/);
      assert.throws(() => validateDays(14.5), /between 1 and 365/);
      assert.throws(() => validateDays('abc'), /between 1 and 365/);
    });
  });

  describe('Success Endpoints (200 OK)', () => {
    it('fetches list of anchors', async () => {
      const mockPayload = { anchors: [{ slug: 'my-anchor', name: 'My Anchor' }] };
      const fetchFn = createMockFetch({ status: 200, body: mockPayload });
      const result = await getAnchors({ fetchFn });

      assert.equal(result.status, 200);
      assert.equal(result.degraded, false);
      assert.deepEqual(result.data, mockPayload);
    });

    it('fetches single anchor by slug with query parameters', async () => {
      let requestedUrl = null;
      const mockPayload = { anchor: { slug: 'circle', name: 'Circle' } };
      const fetchFn = async (url) => {
        requestedUrl = url;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => mockPayload,
        };
      };

      const result = await getAnchorBySlug('circle', { fetchFn });
      assert.equal(result.status, 200);
      assert.equal(requestedUrl, 'http://localhost:3000/api/anchors/circle');
    });

    it('fetches corridors with pagination params', async () => {
      let requestedUrl = null;
      const mockPayload = { corridors: [{ slug: 'usdc-us-brl-br' }], count: 1 };
      const fetchFn = async (url) => {
        requestedUrl = url;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => mockPayload,
        };
      };

      const result = await getCorridors({ limit: 10, offset: 20, fetchFn });
      assert.equal(result.status, 200);
      assert.equal(requestedUrl, 'http://localhost:3000/api/corridors?limit=10&offset=20');
    });

    it('fetches single corridor by slug', async () => {
      let requestedUrl = null;
      const mockPayload = { corridor: { slug: 'usdc-us-usd-us' } };
      const fetchFn = async (url) => {
        requestedUrl = url;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => mockPayload,
        };
      };

      const result = await getCorridorBySlug('usdc-us-usd-us', { fetchFn });
      assert.equal(result.status, 200);
      assert.equal(requestedUrl, 'http://localhost:3000/api/corridors/usdc-us-usd-us');
    });

    it('fetches rates with required corridor filter', async () => {
      let requestedUrl = null;
      const mockPayload = {
        corridor: { slug: 'usdc-us-brl-br' },
        evaluatedAt: '2026-11-21T12:00:00.000Z',
        state: 'healthy',
        medianRate: '5.250000000000000000',
        sourceCount: 2,
        freshSourceCount: 2,
        observations: []
      };
      const fetchFn = async (url) => {
        requestedUrl = url;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => mockPayload,
        };
      };

      const result = await getRates({ corridor: 'usdc-us-brl-br', fetchFn });
      assert.equal(result.status, 200);
      assert.equal(requestedUrl, 'http://localhost:3000/api/rates?corridor=usdc-us-brl-br');
      assert.equal(result.data.corridor.slug, 'usdc-us-brl-br');
      assert.equal(result.data.sourceCount, 2);
    });

    it('requires corridor parameter for getRates', async () => {
      await assert.rejects(
        async () => getRates({}),
        (err) => {
          assert.equal(err instanceof TypeError, true);
          assert.match(err.message, /corridor parameter is required/);
          return true;
        },
      );
    });

    it('fetches rate history with corridor and days filter', async () => {
      let requestedUrl = null;
      const mockPayload = {
        corridor: {
          slug: 'usdc-us-brl-br',
          sourceAsset: 'USDC',
          sourceCountry: 'US',
          destinationAsset: 'BRL',
          destinationCountry: 'BR'
        },
        evaluatedAt: '2026-11-21T12:00:00.000Z',
        windowDays: 14,
        points: [
          {
            timestamp: '2026-11-20T00:00:00Z',
            medianRate: '5.420000000000000000',
            state: 'healthy',
            sourceCount: 2,
            freshSourceCount: 2,
            observations: []
          }
        ]
      };
      const fetchFn = async (url) => {
        requestedUrl = url;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => mockPayload,
        };
      };

      const result = await getRateHistory({ corridor: 'usdc-us-brl-br', days: 14, fetchFn });
      assert.equal(result.status, 200);
      assert.equal(requestedUrl, 'http://localhost:3000/api/rates/history?corridor=usdc-us-brl-br&days=14');
      assert.equal(result.data.points.length, 1);
      assert.equal(result.data.corridor.slug, 'usdc-us-brl-br');
    });

    it('requires corridor parameter for getRateHistory', async () => {
      await assert.rejects(
        async () => getRateHistory({ days: 30 }),
        (err) => {
          assert.equal(err instanceof TypeError, true);
          assert.match(err.message, /corridor parameter is required/);
          return true;
        },
      );
    });

    it('fetches reputation summary and single anchor reputation', async () => {
      const globalRepPayload = {
        reputation: [
          {
            anchor: { slug: 'zeam', name: 'Zeam' },
            state: 'established',
            score: 95,
            scoreBand: 'green',
            evidence: { outcomeCount: 30 },
            metrics: null,
            computedAt: '2026-08-28T12:00:00.000Z'
          }
        ],
        count: 1
      };
      const fetchGlobal = createMockFetch({ status: 200, body: globalRepPayload });
      const globalRes = await getReputation({ fetchFn: fetchGlobal });
      assert.equal(globalRes.status, 200);
      assert.deepEqual(globalRes.data, globalRepPayload);
      assert.equal(globalRes.data.reputation[0].anchor.slug, 'zeam');
      assert.equal(globalRes.data.reputation[0].evidence.outcomeCount, 30);

      const singleRepPayload = {
        reputation: {
          anchor: { slug: 'zeam', name: 'Zeam' },
          state: 'established',
          score: 95,
          scoreBand: 'green',
          evidence: { outcomeCount: 30 },
          metrics: null,
          computedAt: '2026-08-28T12:00:00.000Z'
        }
      };
      const fetchSingle = createMockFetch({ status: 200, body: singleRepPayload });
      const singleRes = await getReputationBySlug('zeam', { fetchFn: fetchSingle });
      assert.equal(singleRes.status, 200);
      assert.deepEqual(singleRes.data, singleRepPayload);
      assert.equal(singleRes.data.reputation.score, 95);
      assert.equal(singleRes.data.reputation.scoreBand, 'green');
    });
  });

  describe('Degraded & Nullable Evidence Handling', () => {
    it('detects x-evidence-state header as degraded', async () => {
      const fetchFn = createMockFetch({
        status: 200,
        headers: { 'x-evidence-state': 'stale' },
        body: {
          corridor: { slug: 'usdc-us-brl-br' },
          medianRate: null,
          sourceCount: 0,
          freshSourceCount: 0,
          observations: []
        },
      });
      const result = await getRates({ corridor: 'usdc-us-brl-br', fetchFn });
      assert.equal(result.degraded, true);
    });

    it('detects degraded property in response body', async () => {
      const fetchFn = createMockFetch({
        status: 200,
        body: {
          degraded: {
            state: 'stale',
            generatedAt: '2026-11-21T12:00:00.000Z',
            expiresAt: '2026-11-21T12:05:00.000Z',
            sourceTimes: [],
            snapshotAgeMs: 60000
          },
          reputation: [],
          count: 0
        },
      });
      const result = await getReputation({ fetchFn });
      assert.equal(result.degraded, true);
    });

    it('honestly handles null median rate and empty observations', async () => {
      const payload = {
        corridor: {
          slug: 'usdc-us-brl-br',
          sourceAsset: 'USDC',
          sourceCountry: 'US',
          destinationAsset: 'BRL',
          destinationCountry: 'BR'
        },
        evaluatedAt: '2026-11-21T12:00:00.000Z',
        state: 'insufficient_fresh_sources',
        medianRate: null,
        sourceCount: 0,
        freshSourceCount: 0,
        observations: []
      };
      const fetchFn = createMockFetch({ status: 200, body: payload });
      const result = await getRates({ corridor: 'usdc-us-brl-br', fetchFn });

      assert.equal(result.data.medianRate, null);
      assert.equal(result.data.observations.length, 0);
      assert.equal(result.data.sourceCount, 0);
    });

    it('honestly handles null score reputation', async () => {
      const payload = {
        reputation: {
          anchor: { slug: 'moneygram', name: 'MoneyGram' },
          state: 'not_evaluated',
          score: null,
          scoreBand: null,
          evidence: null,
          metrics: null,
          computedAt: null
        }
      };
      const fetchFn = createMockFetch({ status: 200, body: payload });
      const result = await getReputationBySlug('moneygram', { fetchFn });

      assert.equal(result.data.reputation.score, null);
      assert.equal(result.data.reputation.state, 'not_evaluated');
      assert.equal(result.data.reputation.evidence, null);
    });
  });

  describe('Error Handling (4xx, 5xx, 429, Transport)', () => {
    it('handles 400 Bad Request error cleanly', async () => {
      const errorPayload = { error: { message: 'Invalid query parameters', code: 'INVALID_PARAMS' } };
      const fetchFn = createMockFetch({ status: 400, statusText: 'Bad Request', body: errorPayload });

      await assert.rejects(
        async () => getRates({ corridor: 'valid-slug', fetchFn }),
        (err) => {
          assert.equal(err instanceof ApiError, true);
          assert.equal(err.status, 400);
          assert.equal(err.code, 'INVALID_PARAMS');
          assert.match(err.message, /Invalid query parameters/);
          return true;
        },
      );
    });

    it('handles 404 Not Found error cleanly', async () => {
      const errorPayload = { error: { message: 'Anchor not found', code: 'NOT_FOUND' } };
      const fetchFn = createMockFetch({ status: 404, statusText: 'Not Found', body: errorPayload });

      await assert.rejects(
        async () => getAnchorBySlug('unknown-anchor', { fetchFn }),
        (err) => {
          assert.equal(err instanceof ApiError, true);
          assert.equal(err.status, 404);
          assert.equal(err.code, 'NOT_FOUND');
          return true;
        },
      );
    });

    it('handles 429 Rate Limit and extracts Retry-After header', async () => {
      const errorPayload = { error: { message: 'Too many requests' } };
      const fetchFn = createMockFetch({
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'retry-after': '60' },
        body: errorPayload,
      });

      await assert.rejects(
        async () => getAnchors({ fetchFn }),
        (err) => {
          assert.equal(err instanceof ApiError, true);
          assert.equal(err.status, 429);
          assert.equal(err.code, 'RATE_LIMITED');
          assert.match(err.message, /Retry after: 60s/);
          return true;
        },
      );
    });

    it('handles 503 temporary unavailability and extracts Retry-After header', async () => {
      const fetchFn = createMockFetch({
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'retry-after': '5' },
        body: {
          error: {
            code: 'service_unavailable',
            message: 'The service is temporarily unavailable. Please try again shortly.',
          },
        },
      });

      await assert.rejects(
        async () => getAnchors({ fetchFn }),
        (err) => {
          assert.equal(err instanceof ApiError, true);
          assert.equal(err.status, 503);
          assert.equal(err.code, 'service_unavailable');
          assert.equal(err.retryAfter, '5');
          assert.match(err.message, /Retry after: 5s/);
          return true;
        },
      );
    });

    it('handles 500 Internal Server Error cleanly', async () => {
      const errorPayload = { error: { message: 'Database connection failed', code: 'INTERNAL_ERROR' } };
      const fetchFn = createMockFetch({ status: 500, statusText: 'Internal Server Error', body: errorPayload });

      await assert.rejects(
        async () => getCorridors({ fetchFn }),
        (err) => {
          assert.equal(err instanceof ApiError, true);
          assert.equal(err.status, 500);
          assert.equal(err.code, 'INTERNAL_ERROR');
          return true;
        },
      );
    });

    it('handles transport failure (network rejection)', async () => {
      const fetchFn = async () => {
        throw new Error('ECONNREFUSED 127.0.0.1:3000');
      };

      await assert.rejects(
        async () => safePublicGet('/api/anchors', { fetchFn }),
        (err) => {
          assert.equal(err instanceof ApiError, true);
          assert.equal(err.status, 0);
          assert.equal(err.code, 'TRANSPORT_ERROR');
          assert.match(err.message, /Transport failure connecting/);
          return true;
        },
      );
    });

    it('handles invalid non-JSON body when content-type claims JSON', async () => {
      const fetchFn = async () => ({
        ok: true,
        status: 200,
        headers: { get: (h) => (h.toLowerCase() === 'content-type' ? 'application/json' : null) },
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON at position 0');
        },
      });

      await assert.rejects(
        async () => safePublicGet('/api/anchors', { fetchFn }),
        (err) => {
          assert.equal(err instanceof ApiError, true);
          assert.equal(err.code, 'INVALID_JSON');
          return true;
        },
      );
    });
  });
});
