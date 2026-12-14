import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvironmentVariables } from '../config/env.validation.js';
import {
  AXIS_MAX,
  AXIS_MIN,
  isRefractionValue,
  RefractionKind,
} from '../common/refraction.js';

/** The readings for one eye, already checked against our ranges (null = not readable). */
export interface EyeReading {
  sphere: number | null;
  cylinder: number | null;
  axis: number | null;
  add: number | null;
  /** Prism in prism diopters and its base direction in degrees (no exam field yet; kept in ocrRaw). */
  prism: number | null;
  prismBase: number | null;
}

export interface SlipReading {
  od: EyeReading;
  os: EyeReading;
  pd: number | null;
  /** All the text on the slip, line by line, for staff to compare. */
  text: string;
  /** e.g. "Aupore LM-8", when printed. */
  device: string | null;
  provider: 'gemini';
  model: string;
}

// Asking for JSON in the prompt (not a strict responseSchema) keeps Flash-Lite at ~1–4 s;
// with a schema the same read took 30 s or timed out (tested Dec 9 on the clinic's slip).
const PROMPT = `This is a photo of a printout from an eye-care machine: a lensmeter or an auto-refractor.
<R> or R or OD means the right eye; <L> or L or OS means the left eye.
SPH = sphere, CYL = cylinder, AXS or AX = axis, ADD = near addition, PSM or PRISM = prism (with its base angle on the next line), PD = pupillary distance.
Return exactly what is printed. Do not guess or calculate.
- sphere, cylinder, add: diopters as numbers with their sign (e.g. -1.75, 4.5). Drop the "D".
- axis and prismBase: whole degrees. prism: number. pd: millimetres.
- If an eye has several readings, use the averaged line (AVG, or the line marked with *), otherwise the last one.
- Use null for anything not printed or not readable.
- device: maker and model if printed (e.g. "Aupore LM-8"), else null.
- text: every line of text on the slip, separated by \\n.
Answer with JSON only, exactly this shape:
{"device": string|null, "od": {"sphere": number|null, "cylinder": number|null, "axis": number|null, "add": number|null, "prism": number|null, "prismBase": number|null}, "os": {same as od}, "pd": number|null, "text": string}`;

const TIMEOUT_MS = 25_000;

const unavailable = () =>
  new ServiceUnavailableException({
    error: {
      code: 'ocr_unavailable',
      message: 'Reading slips is not set up yet. Type the numbers instead.',
    },
  });

const busy = () =>
  new ServiceUnavailableException({
    error: {
      code: 'ocr_busy',
      message:
        'Too many slips were read for now. Try again later, or type the numbers.',
    },
  });

const failed = () =>
  new BadGatewayException({
    error: {
      code: 'ocr_error',
      message:
        'The slip could not be read right now. Try again, or type the numbers.',
    },
  });

/** A number from the model, kept only if it fits our range and step. */
function refraction(value: unknown, kind: RefractionKind): number | null {
  if (typeof value !== 'number') return null;
  const decimals = kind === 'pd' ? 10 : 100;
  const rounded = Math.round(value * decimals) / decimals;
  return isRefractionValue(rounded, kind) ? rounded : null;
}

function wholeDegrees(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
    ? value
    : null;
}

/**
 * Our exams use minus cylinder. A plus-cylinder reading is transposed:
 * sphere + cylinder, the cylinder's sign flipped, and the axis turned 90°.
 */
function toMinusCylinder(
  sphere: unknown,
  cylinder: unknown,
  axis: unknown,
): { sphere: unknown; cylinder: unknown; axis: unknown } {
  if (
    typeof sphere === 'number' &&
    typeof cylinder === 'number' &&
    typeof axis === 'number' &&
    cylinder > 0
  ) {
    const turned = axis > 90 ? axis - 90 : axis + 90;
    return { sphere: sphere + cylinder, cylinder: -cylinder, axis: turned };
  }
  return { sphere, cylinder, axis };
}

export function cleanEye(raw: unknown): EyeReading {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Record<
    string,
    unknown
  >;
  const t = toMinusCylinder(e.sphere, e.cylinder, e.axis);
  const cylinder = refraction(t.cylinder, 'cylinder');
  const axis = wholeDegrees(t.axis, AXIS_MIN, AXIS_MAX);
  // Cylinder and axis only make sense together (a zero cylinder needs no axis).
  const pairOk = cylinder !== null && (cylinder === 0 || axis !== null);
  return {
    sphere: refraction(t.sphere, 'sphere'),
    cylinder: pairOk ? cylinder : null,
    axis: pairOk && cylinder !== 0 ? axis : null,
    add: refraction(e.add, 'add'),
    prism:
      typeof e.prism === 'number' && e.prism >= 0 && e.prism <= 20
        ? Math.round(e.prism * 100) / 100
        : null,
    prismBase: wholeDegrees(e.prismBase, 0, 360),
  };
}

/**
 * Reads an exam slip photo with Google Gemini (plain fetch, no SDK). The key stays on the
 * server. Swap this class to change the OCR provider; the exams service only uses readSlip().
 */
/** What one call to Gemini gave back. */
type CallResult =
  | { ok: true; body: unknown }
  | { ok: false; busy: boolean; timedOut?: boolean };

const RETRY_DELAY_MS = 1500;
/**
 * All Gemini calls for one photo must end within this, so the request (photo download, calls,
 * saving) stays under Vercel's 60 s function limit: 25 s main + 25 s fallback at most.
 */
const OCR_BUDGET_MS = 50_000;
/** A call is only started with at least this much of the budget left. */
const MIN_CALL_MS = 8_000;

/**
 * Reads an exam slip photo with Google Gemini (plain fetch, no SDK). The key stays on the
 * server. Swap this class to change the OCR provider; the exams service only uses readSlip().
 *
 * When Gemini is busy (503 high demand, 429 limit reached, or no answer within 25 s) it retries
 * the main model once, then tries the fallback model (its own free quota), before answering
 * ocr_busy. A timeout skips the retry and goes straight to the fallback. Everything ends within
 * OCR_BUDGET_MS (50 s): no call starts with less than MIN_CALL_MS left, and the last one is cut short.
 */
@Injectable()
export class OcrService {
  private readonly logger = new Logger('Ocr');
  private readonly key?: string;
  readonly model: string;
  readonly fallbackModel?: string;
  /** Pause before the retry; tests set it to 0. */
  retryDelayMs = RETRY_DELAY_MS;
  /** Time for all calls on one photo; tests make these small. */
  budgetMs = OCR_BUDGET_MS;
  minCallMs = MIN_CALL_MS;
  callTimeoutMs = TIMEOUT_MS;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    this.key = config.get('GEMINI_API_KEY', { infer: true }) || undefined;
    this.model = config.get('GEMINI_MODEL', { infer: true });
    const fallback = config.get('GEMINI_FALLBACK_MODEL', { infer: true });
    this.fallbackModel =
      fallback && fallback !== this.model ? fallback : undefined;
  }

  get isConfigured(): boolean {
    return Boolean(this.key);
  }

  async readSlip(image: Buffer, mimetype: string): Promise<SlipReading> {
    if (!this.key) throw unavailable();
    const attempts = [this.model, this.model, this.fallbackModel].filter(
      (m): m is string => Boolean(m),
    );
    const deadline = Date.now() + this.budgetMs;
    let busySeen = false;
    let timedOut = false;
    for (const [i, model] of attempts.entries()) {
      if (i === 1) {
        // After a timeout there is no time for a retry and the fallback: go to the fallback.
        if (timedOut && this.fallbackModel) continue;
        await new Promise((r) => setTimeout(r, this.retryDelayMs));
      }
      const left = deadline - Date.now();
      if (left < this.minCallMs) {
        this.logger.warn(`OCR time budget used up before trying ${model}`);
        break;
      }
      const result = await this.call(
        model,
        image,
        mimetype,
        Math.min(this.callTimeoutMs, left),
      );
      if (result.ok) return this.parse(result.body, model);
      if (!result.busy) throw failed();
      busySeen = true;
      timedOut = Boolean(result.timedOut);
    }
    throw busySeen ? busy() : failed();
  }

  private async call(
    model: string,
    image: Buffer,
    mimetype: string,
    timeoutMs: number,
  ): Promise<CallResult> {
    let res: Response;
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': this.key!,
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: PROMPT },
                  {
                    inline_data: {
                      mime_type: mimetype,
                      data: image.toString('base64'),
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
    } catch (error) {
      // A timeout counts as busy, so the fallback model gets a try.
      this.logger.warn(
        `Gemini (${model}) call failed: ${(error as Error).message}`,
      );
      return {
        ok: false,
        busy: true,
        timedOut: (error as Error).name === 'TimeoutError',
      };
    }
    if (res.status === 429 || res.status === 503) {
      this.logger.warn(
        `Gemini (${model}) busy, answered ${res.status}: ${(await res.text()).slice(0, 200)}`,
      );
      return { ok: false, busy: true };
    }
    if (!res.ok) {
      // Google's error bodies hold a code and a message, never the key.
      this.logger.error(
        `Gemini (${model}) answered ${res.status}: ${(await res.text()).slice(0, 300)}`,
      );
      return { ok: false, busy: false };
    }
    try {
      return { ok: true, body: await res.json() };
    } catch {
      this.logger.error(
        `Gemini (${model}) answered something that is not JSON`,
      );
      return { ok: false, busy: false };
    }
  }

  private parse(body: unknown, model: string): SlipReading {
    let parsed: Record<string, unknown>;
    try {
      const b = body as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = b.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('');
      // Tolerate a ```json fence around the answer.
      const json = (text ?? '')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '');
      parsed = JSON.parse(json) as Record<string, unknown>;
    } catch {
      this.logger.error(
        `Gemini (${model}) answered something that is not the expected JSON`,
      );
      throw failed();
    }
    return {
      od: cleanEye(parsed.od),
      os: cleanEye(parsed.os),
      pd: refraction(parsed.pd, 'pd'),
      text: typeof parsed.text === 'string' ? parsed.text.slice(0, 4000) : '',
      device:
        typeof parsed.device === 'string' ? parsed.device.slice(0, 100) : null,
      provider: 'gemini',
      model,
    };
  }
}
