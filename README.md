# Flux

Self-hosted RSS reader: one list, newest first, for the sites you follow.

![All articles, with the tags in the sidebar](docs/home.png)

- Sites grouped by tag, unread counts, search, keyboard shortcuts
- Add a site by its address, import and export OPML
- Silent and failing feeds set apart
- A calendar of what you read, day by day
- Optional daily Discord digest

![Calendar of the articles read over a year](docs/stats.png)

*Screenshots use made-up sites and data.*

Single-page app (Vite, React, shadcn, TanStack Router, Query, Virtual and Hotkeys) and a Go API on Postgres.

## Run

```sh
make up        # everything in Docker → http://localhost:8080
```

Press `w` in that terminal to rebuild the app on every source change (Compose watch).

Run `make up` again after changing the code or a setting: it rebuilds the image. Migrations run at start, and data
stays in the `flux_data` volume.

First start: add a site with the `+` button at the top of the sidebar, or use "Import OPML" (folders become tags).
Personal `*.opml` exports are git-ignored.

For development, in two terminals:

```sh
make api       # Postgres + migrations + API with reload, on :8080
make web       # Vite dev server → http://localhost:5173
```

There is no login: by default the server listens on localhost only. Never expose it to the internet.

## Home server (local network)

To run Flux on a Linux machine and read it from other devices, give that machine a fixed address, then set it in
`.env` (here `192.168.1.50`):

```sh
BIND=192.168.1.50
ALLOWED_HOSTS=192.168.1.50,localhost,127.0.0.1
APP_URL=http://192.168.1.50:8080
```

```sh
sudo systemctl enable --now docker             # containers come back after a reboot
docker compose --profile app up -d --build     # in the background; run again after `git pull`
```

To open it by name (`myserver.local`), add the name to `ALLOWED_HOSTS`.

Anyone on that network can read and delete your feeds. Do not forward the port on your router. A firewall such as
`ufw` does not filter ports published by Docker.

## Checks

```sh
make test      # starts Postgres; repository tests use a temporary database, your data is left alone
make lint
```

## Feed refresh

The API refreshes every feed at start, after an OPML import, then every `REFRESH_INTERVAL` (a timer in the process, not
a system cron). Nothing is refreshed while the server is off. The bottom of the sidebar shows when the last refresh
happened; hover it for the exact time.

## Settings

| Variable | Default | |
| --- | --- | --- |
| `REFRESH_INTERVAL` | `30m` | time between two refresh cycles, at least `1m` |
| `BIND` | `127.0.0.1` | address Docker publishes port 8080 on (`make up` only) |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1` | names and addresses the app answers to, comma separated, without port |
| `SHOUTRRR_URL` | empty (off) | where the daily digest goes. **Secret.** |
| `NOTIFY_AT` | `09:00` | time of the digest, `HH:MM` |
| `NOTIFY_TZ` | `Europe/Paris` | time zone of `NOTIFY_AT` |
| `APP_URL` | `http://localhost:8080` | link given in the digest |
| `ALLOW_PRIVATE_FEEDS` | `false` | `true` lets feeds point at the local network (`make api` only). Leave off unless you follow a feed you host there |

`make up` takes them from the shell or from a `.env` file next to `docker-compose.yml` (git-ignored). `make api`
reads the shell only.

Example `.env`:

```sh
REFRESH_INTERVAL=15m
SHOUTRRR_URL=discord://<token>@<webhook id>
NOTIFY_AT=09:00
```

### Daily Discord digest

Create a webhook in the channel settings. Discord gives `https://discord.com/api/webhooks/<webhook id>/<token>`;
[shoutrrr](https://shoutrrr.nickfedor.com/latest/) wants the two parts the other way round:

```sh
SHOUTRRR_URL='discord://<token>@<webhook id>'
```

Once a day, one message: how many articles are unread, how many of those arrived in the last 24 hours, and
`APP_URL`. Nothing is sent when all is read. A server started after `NOTIFY_AT` sends that day's digest at once, if
it has not gone yet. A failed send is logged and not retried: the next try is the following day. There is no digest
if the server is off all day. The default `APP_URL` only opens on the machine running Flux, not from a phone.

## Backup

```sh
make backup                             # the whole database to backups/ (git-ignored); Postgres must be running
make restore FILE=path/to/flux.dump     # replaces the database, after saving the current one to backups/
```

To move to another machine: clone, `make restore FILE=…`, then `make up`. Settings in `.env` are not part of a
backup.

## Keyboard

`j` / `k` move, `o` open, `m` read/unread, `u` unread only, `/` search, `Shift+A` mark the view read.

## Stats

`/#/stats` shows a calendar of opened articles by the date they were first opened. Imported backlog, "mark as read" and the `m` key
gray an article out without counting it.

## Layout

`cmd` → `internal/handler/http` → `internal/service` → `internal/repository/postgres`; feed parsing in `internal/feed`;
SQL in `database/` (run `make generate` after changing queries); front end in `web/`.

Other settings: see `.env.example`.

## License

[MIT](LICENSE)
