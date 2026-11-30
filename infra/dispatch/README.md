# Invitation dispatch on AWS

Run these commands from the repository root with the project dependencies and AWS SAM CLI installed. Set `DATABASE_URL` to the pooled Neon TLS connection URL before running the database commands. Run the seed command to ensure the four fictional demo users and base content.

```sh
npm run db:migrate
npm run db:seed:remote
sam build --template-file infra/dispatch/template.yaml
sam deploy --guided
```

Use the stack name `buckeye-baton-dispatch` and select your AWS Region. At the parameter prompts, supply `DatabaseUrl`, leave `ScheduleState` at `DISABLED`, and leave `DatabasePoolMax` at `2`. Allow IAM role creation and decline saving the guided arguments to a configuration file so the connection URL stays out of it. The esbuild entry point is relative to the repository-root `CodeUri`.

In Amplify Hosting, select `WEB_COMPUTE` and set `DATABASE_URL` and `INVITATION_DISPATCH_MODE=scheduler`. Set `DATABASE_POOL_MAX` if the web app needs a pool size other than the default of 5. Leave `INVITATION_RUNNER_ENABLED` unset in Amplify.

Use the same AWS Region for subsequent commands. Enable the schedule after the schema is ready. To disable it, change `ScheduleState=ENABLED` to `ScheduleState=DISABLED` and redeploy.

```sh
sam deploy --stack-name buckeye-baton-dispatch --resolve-s3 --capabilities CAPABILITY_IAM --parameter-overrides ScheduleState=ENABLED
sam logs --stack-name buckeye-baton-dispatch --name DispatchFunction --tail
sam delete --stack-name buckeye-baton-dispatch
```
