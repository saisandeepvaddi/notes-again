---
name: notes-again-server
description: Set up, deploy, secure, update, back up or troubleshoot a self-hosted Notes Again server that syncs the user's desktop and phone apps. Use when the user wants to start or host a Notes Again server, sync notes between devices, put it on a VPS or home server, reach it over HTTPS, or recover from a lost password or a broken server.
---

# Run a Notes Again server

One process and one SQLite file. Its main job is to sync the desktop and phone apps; it can also serve the web app. This skill needs a shell on the machine that will run it (or SSH to it), not the `notes-again` skill or a token.

Full reference: `docs/self-hosting.md` in the clone, or <https://raw.githubusercontent.com/saisandeepvaddi/notes-again/main/docs/self-hosting.md>. Read the matching section before doing anything not covered here.

## Ask first

Ask only what you don't already know:

1. **Where:** this computer, a home server, or a VPS?
2. **Who reaches it:** this machine only, the home network or a VPN, or the internet? For the internet, which hostname, and is there already a reverse proxy or tunnel?
3. **Web app too, or sync only?** Recommend **sync only** when they use the desktop and phone apps: everything except sign-in and sync is closed. They need the web app if they read notes in a browser, or if the browser extension or AI agents should connect to this server instead of the desktop app.

A server belongs to one person and holds only their notes. Many people don't need one. Say so, and stop if one of these is enough:

- **One computer:** the desktop app works on its own.
- **Several computers:** in the desktop app, Settings → Sync can use a folder in iCloud Drive, Dropbox, OneDrive or Google Drive. Phones can't use the folder.
- **A phone and one computer:** they can sync directly over the same Wi-Fi.

If only the user's own devices need the server, recommend a VPN such as Tailscale over a public address.

Get the user's yes before you install software, open a port, or change a firewall, DNS or proxy.

## Install with Docker (recommended: restarts on reboot)

Needs git and Docker with Compose v2.

```sh
git clone https://github.com/saisandeepvaddi/notes-again && cd notes-again
```

Write the settings before the first start. If `.env` already exists, read which keys it has and change only what is needed. Pick the username with the user; the password is generated and never shown to you.

```sh
touch .env && chmod 600 .env
cat >> .env <<END
WEB_UI=off
ADMIN_USERNAME=<username>
ADMIN_PASSWORD=$(openssl rand -hex 16)
END
docker compose up -d --build
```

- Leave out `WEB_UI=off` to serve the web app too.
- `ADMIN_USERNAME` and `ADMIN_PASSWORD` only apply when the database is new.
- The first build takes several minutes.
- Tell the user to read the password themselves with `grep ADMIN_PASSWORD .env` and keep it in a password manager.

## Install without Docker

Needs git and [Rust](https://rustup.rs); the web app also needs Node 22+ and pnpm. Clone as above, put the same settings in **`.env.local`** (not `.env`), then:

```sh
(cd server && cargo build --release --locked) && scripts/serve.sh   # sync only
make run                                                            # with the web app
```

It runs until stopped and does not come back after a reboot. For an always-on server use Docker, or have the system's service manager run `scripts/serve.sh`.

A person at a terminal can use the guided `./install.sh` instead. It asks questions, so don't run it from an agent.

## Reach it from other devices

The server listens on `127.0.0.1:8000` only, until you change it.

- **Home network:** set `BIND_ADDRESS=0.0.0.0` in the settings file and restart. Devices use `http://<server-ip>:8000`. This is not encrypted, so only on a network the user trusts, never on a VPS.
- **VPN with HTTPS:** with Tailscale on the server, `tailscale serve --bg 8000`. Devices use the `https://….ts.net` address it prints.
- **Internet:** keep `127.0.0.1` and put an HTTPS reverse proxy or tunnel in front. With Caddy, once DNS points at the server:

  ```
  notes.example.com {
      reverse_proxy 127.0.0.1:8000
  }
  ```

  With nginx, also set `client_max_body_size 200m;` or larger attachments won't sync. For a Cloudflare Tunnel in Docker, see the guide.

Keep the default `AUTH_MODE=local`: desktop and phone apps sign in with the username and password. Never use `AUTH_MODE=none` on a server reachable from the internet.

## Check it

Run these against the address the devices will use:

```sh
URL=https://notes.example.com
for path in /healthz "/api/sync/pull?since=0" /api/notes/list; do
  curl -s -o /dev/null -w "%{http_code} $path\n" "$URL$path"
done
```

| Path | Expected |
| --- | --- |
| `/healthz` | 200 |
| `/api/sync/pull?since=0` | 401 (needs sign-in) |
| `/api/notes/list` | 404 when sync only, 401 with the web app |

A 200 on either of the last two means notes are open without a login: stop the server and fix that first. For an internet server, also check that `http://<server-ip>:8000` does not answer from another machine.

## Connect devices

In each desktop or phone app: **Settings → Sync**, then the server address, username and password. Start with the device that has the notes, let it finish, then add the others.

The browser extension and AI agents can't use a sync-only server; they connect to the desktop app.

## Look after it

Run these in the clone.

| Task | Docker | Without Docker |
| --- | --- | --- |
| Update | `make update` | stop it, `git pull`, build and start again |
| Logs | `docker compose logs --tail=50 app` | the terminal it runs in |
| Check the setup | `docker compose exec app notes-again doctor` | `make doctor` |
| Snapshot now | `docker compose exec app notes-again snapshot` | `make snapshot` |
| Forgotten password or lost device | `docker compose exec app notes-again reset-login` | `make reset-login` |

- `reset-login` signs out every device and prints a new temporary password for `admin`. Let the user run it so the password stays out of your output, then sign each device in again. A sync-only server keeps using that password; to choose another, turn the web app on for a moment and sign in there.
- Without Docker, add `DB=<path>` to the `make` commands when `DB_PATH` is set in `.env.local`.
- Daily snapshots are kept on the same disk, which doesn't protect against losing that disk. Offer off-site backup (`BACKUP_REPLICA_URL`); setup and restoring are in the guide.

## When it doesn't work

- **Connection refused from another device:** `BIND_ADDRESS` is still `127.0.0.1`, or a firewall blocks the port.
- **502 from a tunnel or proxy in a container:** its `localhost` is not the server. See the Cloudflare Tunnel section of the guide.
- **403 for a public address:** `AUTH_MODE=none` refuses public visitors. Use `local`.
- **429 at sign-in:** five wrong passwords from one address. Wait 15 minutes.
- **404 in a browser:** the server is sync only. Remove `WEB_UI=off` and restart to use the web app; without Docker, `make run` also builds it.

## Boundaries

- Never print, repeat or store the password, and never put it in a command you run.
- Never run `docker compose down -v`, remove the `db` volume, or delete the database or its backups. They hold the user's notes.
- Take a snapshot before you update or restore.
- Finish by telling the user the address, where the password is, how to update, and what you did not check.
