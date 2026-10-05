import { FastifyInstance } from 'fastify';
import { EventEmitter } from 'events';

jest.mock('https', () => ({
  request: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
import * as https from 'https';
import { aiRoutes } from '../src/routes/ai';
import { redisClient } from '../src/config/redis';

const mockedRedis = redisClient as jest.Mocked<typeof redisClient>;
const mockedRequest = https.request as unknown as jest.Mock;

/**
 * Makes the mocked https.request emulate an OpenAI HTTPS response.
 */
function mockOpenAIResponse(statusCode: number, body: string) {
  mockedRequest.mockImplementation((_options: any, callback: any): any => {
    const res = new EventEmitter() as EventEmitter & {
      statusCode?: number;
      setEncoding: (enc: string) => void;
    };
    res.statusCode = statusCode;
    res.setEncoding = () => undefined;

    process.nextTick(() => {
      callback(res);
      res.emit('data', body);
      res.emit('end');
    });

    const req = new EventEmitter() as EventEmitter & {
      write: (chunk: string) => void;
      end: () => void;
    };
    req.write = () => undefined;
    req.end = () => undefined;
    return req;
  });

  return mockedRequest;
}

function chatCompletion(content: string): string {
  return JSON.stringify({
    choices: [{ message: { content } }],
  });
}

describe('AI Routes', () => {
  let app: FastifyInstance;
  const originalApiKey = process.env.OPENAI_API_KEY;

  beforeEach(async () => {
    app = require('fastify')();
    await app.register(aiRoutes, { prefix: '/ai' });

    jest.clearAllMocks();

    mockedRedis.get.mockResolvedValue(null as never);
    mockedRedis.setEx.mockResolvedValue('OK' as never);
    process.env.OPENAI_API_KEY = 'test-key';
  });

  afterEach(async () => {
    await app.close();
    process.env.OPENAI_API_KEY = originalApiKey;
  });

  const validBody = {
    title: 'Team Sync',
    mode: 'custom' as const,
    appointmentDate: '2026-07-20',
    appointmentTime: '10:00',
  };

  describe('validation', () => {
    it('returns 400 when the title is missing', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/ai/generate-description',
        payload: { mode: 'custom' },
      });

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.payload).error).toBeDefined();
    });

    it('returns 400 for an invalid mode', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/ai/generate-description',
        payload: { title: 'Team Sync', mode: 'invalid-mode' },
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('caching', () => {
    it('returns a cached result without calling OpenAI', async () => {
      const cached = { title: 'Cached', description: 'Cached description' };
      mockedRedis.get.mockResolvedValue(JSON.stringify(cached) as never);

      const response = await app.inject({
        method: 'POST',
        url: '/ai/generate-description',
        payload: validBody,
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.payload)).toEqual(cached);
      expect(mockedRequest).not.toHaveBeenCalled();
      expect(mockedRedis.get).toHaveBeenCalledTimes(1);
    });
  });

  describe('generation', () => {
    it('calls OpenAI, returns the parsed result, and caches it', async () => {
      mockOpenAIResponse(
        200,
        chatCompletion('{"title":"Team Sync","description":"A quick weekly sync."}')
      );

      const response = await app.inject({
        method: 'POST',
        url: '/ai/generate-description',
        payload: validBody,
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.payload)).toEqual({
        title: 'Team Sync',
        description: 'A quick weekly sync.',
      });
      expect(mockedRequest).toHaveBeenCalledTimes(1);
      expect(mockedRedis.setEx).toHaveBeenCalledTimes(1);

      const [cacheKey, ttl] = mockedRedis.setEx.mock.calls[0];
      expect(cacheKey).toContain('ai:generate-description:');
      expect(ttl).toBe(600);
    });

    it('extracts JSON even when wrapped in extra text', async () => {
      mockOpenAIResponse(
        200,
        chatCompletion('Sure! Here you go: {"description":"Wrapped result."} Hope that helps.')
      );

      const response = await app.inject({
        method: 'POST',
        url: '/ai/generate-description',
        payload: validBody,
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.payload).description).toBe('Wrapped result.');
    });

    it('returns 502 when the AI response has no description', async () => {
      mockOpenAIResponse(200, chatCompletion('{"title":"No description here"}'));

      const response = await app.inject({
        method: 'POST',
        url: '/ai/generate-description',
        payload: validBody,
      });

      expect(response.statusCode).toBe(502);
      expect(JSON.parse(response.payload)).toEqual({
        error: 'AI returned unexpected response',
      });
    });
  });

  describe('error handling', () => {
    it('returns 500 when OPENAI_API_KEY is not set', async () => {
      delete process.env.OPENAI_API_KEY;

      const response = await app.inject({
        method: 'POST',
        url: '/ai/generate-description',
        payload: validBody,
      });

      expect(response.statusCode).toBe(500);
      expect(JSON.parse(response.payload).error).toBe('OPENAI_API_KEY is not set');
      expect(mockedRequest).not.toHaveBeenCalled();
    });

    it('returns 500 when OpenAI responds with an error status', async () => {
      mockOpenAIResponse(429, 'rate limited');

      const response = await app.inject({
        method: 'POST',
        url: '/ai/generate-description',
        payload: validBody,
      });

      expect(response.statusCode).toBe(500);
      expect(JSON.parse(response.payload).error).toContain(
        'OpenAI request failed (429)'
      );
    });
  });
});
