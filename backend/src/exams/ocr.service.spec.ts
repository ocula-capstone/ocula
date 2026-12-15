import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { cleanEye, OcrService } from './ocr.service.js';

const config = (values: Record<string, string | undefined>) =>
  ({
    get: (key: string) => values[key],
  }) as unknown as ConfigService<EnvironmentVariables, true>;

describe('cleanEye (slip readings → exam values)', () => {
  it('keeps the values of the sample LM-8 slip', () => {
    expect(
      cleanEye({
        sphere: -1.75,
        cylinder: -8,
        axis: 72,
        prism: 2.72,
        prismBase: 339,
      }),
    ).toEqual({
      sphere: -1.75,
      cylinder: -8,
      axis: 72,
      add: null,
      prism: 2.72,
      prismBase: 339,
    });
  });

  it('turns a plus-cylinder reading into minus cylinder', () => {
    expect(cleanEye({ sphere: 1, cylinder: 2, axis: 30 })).toMatchObject({
      sphere: 3,
      cylinder: -2,
      axis: 120,
    });
    expect(cleanEye({ sphere: -2, cylinder: 0.5, axis: 160 })).toMatchObject({
      sphere: -1.5,
      cylinder: -0.5,
      axis: 70,
    });
  });

  it('drops values outside our ranges or off the 0.25 step', () => {
    expect(
      cleanEye({ sphere: -1.3, cylinder: -12, axis: 200, add: 9 }),
    ).toMatchObject({ sphere: null, cylinder: null, axis: null, add: null });
  });

  it('keeps cylinder and axis only together', () => {
    // A cylinder without an axis is dropped (the exam would refuse it).
    expect(cleanEye({ sphere: -1, cylinder: -1.5, axis: null })).toMatchObject({
      sphere: -1,
      cylinder: null,
      axis: null,
    });
    // A zero cylinder needs no axis.
    expect(cleanEye({ sphere: -1, cylinder: 0, axis: 90 })).toMatchObject({
      cylinder: 0,
      axis: null,
    });
    expect(cleanEye(null)).toMatchObject({ sphere: null, cylinder: null });
  });
});

describe('OcrService', () => {
  it('answers 503 ocr_unavailable without a key, before calling anyone', async () => {
    const ocr = new OcrService(config({ GEMINI_MODEL: 'm' }));
    expect(ocr.isConfigured).toBe(false);
    await expect(
      ocr.readSlip(Buffer.from('x'), 'image/jpeg'),
    ).rejects.toMatchObject({
      response: { error: { code: 'ocr_unavailable' } },
    });
  });
});

describe('OcrService time budget', () => {
  const realFetch = globalThis.fetch;
  let calls: string[];
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  /** Gemini that never answers (until the timeout aborts), except for `answers`. */
  const gemini = (answers: string[] = []) => {
    calls = [];
    globalThis.fetch = ((url: string, init: RequestInit) => {
      const model = String(url).split('/models/')[1].split(':')[0];
      calls.push(model);
      if (answers.includes(model))
        return Promise.resolve(
          new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [{ text: '{"od":{},"os":{},"text":"ok"}' }],
                  },
                },
              ],
            }),
            { status: 200 },
          ),
        );
      return new Promise((_, reject) =>
        init.signal!.addEventListener('abort', () =>
          reject(init.signal!.reason as Error),
        ),
      );
    }) as typeof fetch;
  };
  const service = () => {
    const ocr = new OcrService(
      config({
        GEMINI_API_KEY: 'k',
        GEMINI_MODEL: 'main',
        GEMINI_FALLBACK_MODEL: 'backup',
      }),
    );
    ocr.retryDelayMs = 0;
    ocr.budgetMs = 400;
    ocr.minCallMs = 100;
    ocr.callTimeoutMs = 200;
    return ocr;
  };

  it('after a timeout it skips the retry and asks the fallback model', async () => {
    gemini(['backup']);
    const reading = await service().readSlip(Buffer.from('x'), 'image/jpeg');
    expect(calls).toEqual(['main', 'backup']);
    expect(reading).toMatchObject({ model: 'backup', text: 'ok' });
  });

  it('stops within the budget and answers ocr_busy', async () => {
    gemini();
    const started = Date.now();
    await expect(
      service().readSlip(Buffer.from('x'), 'image/jpeg'),
    ).rejects.toMatchObject({ response: { error: { code: 'ocr_busy' } } });
    // 200 ms on the main model, then the ~200 ms left for the fallback.
    expect(calls).toEqual(['main', 'backup']);
    expect(Date.now() - started).toBeLessThan(550);
  });

  it('does not start a call with too little time left', async () => {
    gemini();
    const ocr = service();
    ocr.budgetMs = 250; // 200 ms on main leaves 50 ms, under minCallMs
    await expect(
      ocr.readSlip(Buffer.from('x'), 'image/jpeg'),
    ).rejects.toMatchObject({ response: { error: { code: 'ocr_busy' } } });
    expect(calls).toEqual(['main']);
  });
});
