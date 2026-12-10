-- LedgerCore AI — optional migration 001 (Paddle).
-- Adds a dedicated `paddle_subscription_id` column so Paddle
-- subscription ids no longer have to share the older
-- `stripe_subscription_id` column.
-- OPTIONAL, NOT REQUIRED: the code in
-- app/api/paddle/webhook/route.ts currently stores the Paddle
-- subscription id in `stripe_subscription_id` (labelled in code as
-- the provider subscription id) and does NOT read this column.
-- Run this in the Supabase SQL editor only if you want the cleaner
-- separation; after running it, update the webhook route to read and
-- write `paddle_subscription_id` instead, then re-test the webhook.
-- Do NOT run this as a "required" step — the app works without it.
alter table if exists public.subscriptions
  add column if not exists paddle_subscription_id text;
