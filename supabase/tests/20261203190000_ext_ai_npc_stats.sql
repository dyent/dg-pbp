-- NPC stat blocks from book statistics: the usage log knows the feature.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(3);

SELECT lives_ok(
  $$INSERT INTO ext_ai_usage (feature, model, outcome) VALUES ('npc_stats', 'claude-haiku-5-5', 'ok')$$,
  'The usage log accepts NPC stat blocks'
);
SELECT lives_ok(
  $$INSERT INTO ext_ai_usage (feature, model, outcome) VALUES ('sheet', 'claude-sonnet-5-5', 'ok')$$,
  'Earlier features are still accepted'
);
SELECT throws_ok(
  $$INSERT INTO ext_ai_usage (feature, model, outcome) VALUES ('chat', 'claude-haiku-5-5', 'ok')$$,
  '23514', NULL, 'Unknown features are refused'
);

SELECT * FROM finish();
ROLLBACK;
