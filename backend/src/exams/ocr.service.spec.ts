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
