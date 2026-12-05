-- Only migrate the known retired provider defaults and documented model renames.
-- Custom endpoints, credentials and unknown models are left untouched.
UPDATE agent SET configuration = json_set(configuration,
  '$.modelMetadata.connection.endpoint.url', 'https://multisub.contentoren.de/v1'
)
WHERE CASE WHEN json_valid(configuration) THEN
  json_extract(configuration, '$.provider') = 'codex-lb'
  AND json_extract(configuration, '$.baseUrl') = 'https://codex.contentoren.de/v1'
  AND json_extract(configuration, '$.apiKey') = '$CODEX_LB_API_TOKEN'
  AND json_extract(configuration, '$.model') IN ('gpt-5.6-luna', 'gpt-5.6-sol', 'gpt-5.6-terra')
  AND json_extract(configuration, '$.modelMetadata.providerId') = 'codex-lb'
  AND json_extract(configuration, '$.modelMetadata.connection.provider') = 'codex-lb'
  AND json_extract(configuration, '$.modelMetadata.connection.baseUrl') = 'https://codex.contentoren.de/v1'
  AND json_extract(configuration, '$.modelMetadata.connection.apiKey') = '$CODEX_LB_API_TOKEN'
  AND json_extract(configuration, '$.modelMetadata.connection.env') = '["$CODEX_LB_API_TOKEN"]'
  AND json_extract(configuration, '$.modelMetadata.connection.endpoint.url') = 'https://codex.contentoren.de/v1'
  ELSE 0 END;
--> statement-breakpoint
UPDATE agent SET configuration = json_set(configuration,
  '$.modelMetadata.providerId', 'multisub',
  '$.modelMetadata.name', CASE json_extract(configuration, '$.modelMetadata.name')
    WHEN 'GPT 5.6 Luna (codex-lb)' THEN 'GPT 6.0 Luna (multisub)'
    WHEN 'GPT 5.6 Sol (codex-lb)' THEN 'GPT 6.1 Sol (multisub)'
    WHEN 'GPT 5.6 Terra (codex-lb)' THEN 'GPT 6.1 Terra (multisub)'
    ELSE json_extract(configuration, '$.modelMetadata.name') END,
  '$.modelMetadata.family', CASE json_extract(configuration, '$.modelMetadata.family')
    WHEN 'gpt-5.6' THEN 'gpt-6'
    ELSE json_extract(configuration, '$.modelMetadata.family') END,
  '$.modelMetadata.id', CASE json_extract(configuration, '$.modelMetadata.id')
    WHEN 'gpt-5.6-luna' THEN 'gpt-6-luna'
    WHEN 'gpt-5.6-sol' THEN 'gpt-6.1-sol'
    WHEN 'gpt-5.6-terra' THEN 'gpt-6.1-terra'
    ELSE json_extract(configuration, '$.modelMetadata.id') END,
  '$.modelMetadata.connection.provider', 'multisub',
  '$.modelMetadata.connection.baseUrl', 'https://multisub.contentoren.de/v1',
  '$.modelMetadata.connection.apiKey', '$MULTISUB_API_KEY',
  '$.modelMetadata.connection.env', json('["$MULTISUB_API_KEY"]')
)
WHERE CASE WHEN json_valid(configuration) THEN
  json_extract(configuration, '$.provider') = 'codex-lb'
  AND json_extract(configuration, '$.baseUrl') = 'https://codex.contentoren.de/v1'
  AND json_extract(configuration, '$.apiKey') = '$CODEX_LB_API_TOKEN'
  AND json_extract(configuration, '$.model') IN ('gpt-5.6-luna', 'gpt-5.6-sol', 'gpt-5.6-terra')
  AND json_extract(configuration, '$.modelMetadata.providerId') = 'codex-lb'
  AND json_extract(configuration, '$.modelMetadata.connection.provider') = 'codex-lb'
  AND json_extract(configuration, '$.modelMetadata.connection.baseUrl') = 'https://codex.contentoren.de/v1'
  AND json_extract(configuration, '$.modelMetadata.connection.apiKey') = '$CODEX_LB_API_TOKEN'
  AND json_extract(configuration, '$.modelMetadata.connection.env') = '["$CODEX_LB_API_TOKEN"]'
  AND (json_type(configuration, '$.modelMetadata.connection.endpoint.url') IS NULL OR json_extract(configuration, '$.modelMetadata.connection.endpoint.url') = 'https://multisub.contentoren.de/v1')
  ELSE 0 END;
--> statement-breakpoint
UPDATE agent SET configuration = json_set(configuration,
  '$.provider', 'multisub',
  '$.model', CASE json_extract(configuration, '$.model')
    WHEN 'gpt-5.6-luna' THEN 'gpt-6-luna'
    WHEN 'gpt-5.6-sol' THEN 'gpt-6.1-sol'
    WHEN 'gpt-5.6-terra' THEN 'gpt-6.1-terra' END,
  '$.baseUrl', 'https://multisub.contentoren.de/v1',
  '$.apiKey', '$MULTISUB_API_KEY'
)
WHERE CASE WHEN json_valid(configuration) THEN
  json_extract(configuration, '$.provider') = 'codex-lb'
  AND json_extract(configuration, '$.baseUrl') = 'https://codex.contentoren.de/v1'
  AND json_extract(configuration, '$.apiKey') = '$CODEX_LB_API_TOKEN'
  AND json_extract(configuration, '$.model') IN ('gpt-5.6-luna', 'gpt-5.6-sol', 'gpt-5.6-terra')
  AND (json_type(configuration, '$.modelMetadata') IS NULL OR json_extract(configuration, '$.modelMetadata.providerId') = 'multisub')
  ELSE 0 END;
