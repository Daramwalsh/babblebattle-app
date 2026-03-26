
SELECT cron.schedule(
  'warn-expiring-games',
  '*/15 * * * *',
  $$SELECT public.warn_expiring_games();$$
);
