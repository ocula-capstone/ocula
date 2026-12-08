// Values the e2e tests need so the app's .env check passes without a real .env file.
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:6543/postgres';
process.env.DIRECT_URL ??= 'postgresql://test:test@localhost:5432/postgres';
process.env.JWT_ACCESS_SECRET ??= 'e2e-test-secret';
process.env.CRON_SECRET ??= 'e2e-cron-secret';
// OCR tests replace fetch, so this key never reaches Google.
process.env.GEMINI_API_KEY ??= 'e2e-gemini-key';
