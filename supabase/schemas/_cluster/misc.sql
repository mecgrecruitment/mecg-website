SELECT cron.schedule_in_database('prune-rate-limits', '47 3 * * *', 'select rush.prune_rate_limits();', 'postgres', NULL, true);

SELECT cron.schedule_in_database('rush-job-drain', '* * * * *', 'select rush.job_drain_ping()', 'postgres', NULL, true);
