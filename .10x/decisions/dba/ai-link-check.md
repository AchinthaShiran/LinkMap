# DBA: ai-link-check

Migration adds ai_suggestion (key reference_id, stores target, confidence, reason, model, producer, input_hash) and ai_usage (key month, summed input/output tokens and calls, upsert adds). Re-running a check replaces a suggestion only when inputs changed (input_hash).
