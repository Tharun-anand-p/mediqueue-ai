# Hosting

Everything runs on Render's free plan, set up from [render.yaml](../render.yaml).
In Render choose New, then Blueprint, pick this repo and apply. You get the API
and three static sites.

If a name is already taken, Render adds a suffix to the address. Put the new
addresses in `VITE_API_BASE` and the `VITE_*_URL` variables and redeploy the
sites. For the APK, set the `API_BASE` variable in the GitHub repo settings.

The websites never sleep. The API does, after 15 minutes without a visitor, and
then needs about a minute to start again. To avoid that:

- [keep-awake.yml](../.github/workflows/keep-awake.yml) calls `/api/health` every
  8 minutes for almost 6 hours and then starts its own next run. We first used a
  plain 10-minute schedule, but GitHub was running it only every few hours. The
  job stops on 31 March 2027.
- An outside monitor such as UptimeRobot can call the same address every 5
  minutes as a backup.
- If it sleeps anyway, the apps show a "server is waking" message and carry on
  when it answers.

One service running the whole month uses about 744 of the 750 free hours.

The free plan doesn't keep files between restarts, so the demo data is made again
on start and on the first visit of each day (`MEDIQUEUE_DEMO_DAILY_RESEED=1`).

The APK is built by [android-apk.yml](../.github/workflows/android-apk.yml) on
every push that changes the frontend, and lands in the `apk-latest` release.
