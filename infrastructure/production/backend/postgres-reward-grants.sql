\getenv reward_user DB_REWARD_USERNAME

SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'reward_user') \gexec
SELECT format('GRANT SELECT, REFERENCES ON TABLE public.users TO %I', :'reward_user') \gexec
SELECT format('GRANT SELECT ON TABLE public.personal_access_tokens TO %I', :'reward_user') \gexec
SELECT format('GRANT UPDATE (last_used_at) ON TABLE public.personal_access_tokens TO %I', :'reward_user') \gexec
