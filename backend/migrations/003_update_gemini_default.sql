BEGIN;

UPDATE ai_providers
SET model = 'gemini-3.5-flash-lite',
    status = CASE WHEN is_enabled THEN 'ready' ELSE 'disabled' END,
    cooldown_until = NULL,
    last_error = NULL,
    updated_at = NOW()
WHERE provider = 'gemini'
  AND model IN ('gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-3.1-flash-lite');

UPDATE ai_settings
SET model = 'gemini-3.5-flash-lite',
    updated_at = NOW()
WHERE id = 1
  AND model IN ('gemini-2.5-flash', 'gemini-3.1-flash-lite');

COMMIT;
