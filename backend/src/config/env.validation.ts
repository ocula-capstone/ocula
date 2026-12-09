import { plainToInstance, Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  validateSync,
} from 'class-validator';

/** Every value the app reads from .env (or Vercel's environment settings). */
export class EnvironmentVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  PORT = 3000;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL: string;

  @IsString()
  @IsNotEmpty()
  DIRECT_URL: string;

  @IsString()
  @IsNotEmpty()
  JWT_ACCESS_SECRET: string;

  @Type(() => Number)
  @IsInt()
  @Min(60)
  ACCESS_TOKEN_TTL_SECONDS = 900;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  REFRESH_TOKEN_TTL_DAYS = 7;

  @IsString()
  CORS_ORIGINS = 'http://localhost:5173';

  @IsString()
  FRONTEND_URL = 'http://localhost:5173';

  @IsOptional()
  @IsString()
  MAIL_USER?: string;

  @IsOptional()
  @IsString()
  MAIL_APP_PASSWORD?: string;

  @IsOptional()
  @IsString()
  MAIL_FROM?: string;

  /** "false" hides /api/docs (set it on production). Default: shown. */
  @IsOptional()
  @IsString()
  SWAGGER_ENABLED?: string;

  /**
   * Vercel Cron sends it as "Authorization: Bearer <CRON_SECRET>" to /api/cron/*.
   * While unset, the cron routes answer 503 (the admin can still run the job by hand).
   */
  @IsOptional()
  @IsString()
  CRON_SECRET?: string;

  /** e.g. https://abcd.supabase.co. Storage features answer 503 while this or the key is unset. */
  @IsOptional()
  @IsString()
  SUPABASE_URL?: string;

  /** Secret key (sb_secret_…) or the legacy service_role key. Server only, never sent to the app. */
  @IsOptional()
  @IsString()
  SUPABASE_SECRET_KEY?: string;

  /** Private bucket for exam images. */
  @IsString()
  STORAGE_BUCKET = 'exam-images';

  /** Google AI Studio key for reading exam slips (OCR). While unset, POST /exams/:id/ocr answers 503. */
  @IsOptional()
  @IsString()
  GEMINI_API_KEY?: string;

  /** Which Gemini model reads the slips. Copy the exact id from AI Studio if Google renames it. */
  @IsString()
  GEMINI_MODEL = 'gemini-3.5-flash-lite';

  /** Tried when the main model is busy or out of free quota. Set it to "" to turn the fallback off. */
  @IsString()
  GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
}

/** Stops the app at startup with a clear message if a required value is missing or wrong. */
export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const env = plainToInstance(EnvironmentVariables, config, {
    exposeDefaultValues: true,
  });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) {
    const problems = errors
      .map(
        (e) =>
          `  - ${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`,
      )
      .join('\n');
    throw new Error(
      `Invalid environment variables (check backend/.env):\n${problems}`,
    );
  }
  return env;
}
