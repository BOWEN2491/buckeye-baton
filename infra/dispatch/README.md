# Scheduled dispatch on AWS

Amplify Hosting keeps no long-running Node process, so the local 60-second invitation runner and 5-second AI runner do not run there. Instead an EventBridge Scheduler invokes this Lambda once per minute. Each invocation runs one locked `dispatchInvitations` transaction, then drains up to 10 queued AI analysis jobs (20 s budget). Without an OpenAI key, AI jobs fail fast with `AI_CONFIG_MISSING`.

Run from the repository root with dependencies installed. `DATABASE_URL` is the pooled Neon TLS URL (`sslmode=verify-full`); never commit it.

```sh
npm run db:migrate            # schema only, idempotent
npm run db:seed:remote        # four fictional demo users and base content
npm run build:dispatch        # bundles infra/dispatch/.build/dispatch-handler.js
sam deploy --template-file infra/dispatch/template.yaml --stack-name buckeye-baton-dispatch \
  --resolve-s3 --capabilities CAPABILITY_IAM \
  --parameter-overrides DatabaseUrl=... ScheduleState=ENABLED DatabasePoolMax=2
```

Do not use `sam build`; the bundle is produced by `build:dispatch`. Pass `DatabaseUrl` only on the command line or interactively (it is `NoEcho`), never in `samconfig.toml`.

Amplify Hosting (WEB_COMPUTE) environment: `DATABASE_URL`, `INVITATION_DISPATCH_MODE=scheduler`, optionally `DATABASE_POOL_MAX`. Leave `INVITATION_RUNNER_ENABLED`, `AI_ANALYSIS_RUNNER_ENABLED` and `OPENAI_*` unset.

Stop the schedule: redeploy with `ScheduleState=DISABLED`. Logs: `sam logs --stack-name buckeye-baton-dispatch --name DispatchFunction --tail`. Remove everything: `sam delete --stack-name buckeye-baton-dispatch`.
