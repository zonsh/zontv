# Installing ZonTV

ZonTV is one small server. It serves the web app, passes `/jellyfin/` through to your Jellyfin server,
and keeps a few files of its own. The apps only ever talk to ZonTV, so Jellyfin itself needn't be
reachable from outside.

## With Docker

Fill in `JELLYFIN_URL` in [`docker-compose.yml`](../docker-compose.yml) and run `docker compose up -d`. In
Docker, `localhost` is the container itself. Use:

- the address of the machine Jellyfin runs on, `http://192.168.1.10:8096`, or
- the service's name where Jellyfin is in the same compose file, `http://jellyfin:8096`, or
- `http://host.docker.internal:8096` where Jellyfin runs on the same machine outside Docker. On Linux
  this needs `extra_hosts: ["host.docker.internal:host-gateway"]` on the service.

The container runs as user 1000, not as root. With a folder in place of the volume
(`./zontv-data:/data`), that user has to be able to write to it: `sudo chown 1000:1000 zontv-data`, or set
`user:` to the folder's owner.

## Without Docker

You need [Node.js](https://nodejs.org) 22.18 or newer. ffmpeg as well, if you want preview clips (Linux or
macOS).

```sh
corepack enable                 # pnpm, in the version this repository asks for
pnpm install --filter "web..." --filter "@zontv/server..."
pnpm build                      # makes dist/zontv: the server, the web app, nothing else needed
```

Put the settings in a file called `.env` beside `package.json`, then start it:

```sh
JELLYFIN_URL=http://localhost:8096
HOST=0.0.0.0
```

```sh
pnpm start                      # http://<this machine>:3019
```

Without `HOST=0.0.0.0` only this machine itself can open it, which is right behind a reverse proxy on the
same machine. `dist/zontv` can be copied anywhere and started with `node main.mjs`. ZonTV's own files are
in `~/.local/share/zontv`.

To start it with the machine, on Linux, as `/etc/systemd/system/zontv.service`:

```ini
[Unit]
Description=ZonTV
After=network-online.target
Wants=network-online.target

[Service]
User=zontv
ExecStart=/usr/bin/node /opt/zontv/main.mjs
EnvironmentFile=/etc/zontv.env
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

## Behind a domain

Away from home, and for installing it on a phone's home screen or notices of new episodes, ZonTV needs
https. Any reverse proxy does; read [SECURITY.md](../SECURITY.md) first. Two things matter: ZonTV gets a
(sub)domain of its own, and websockets and long requests are let through.

Set `PUBLIC_HOSTS=tv.example.com` so ZonTV answers to no other name (its own machine excepted; opening it by
IP address then stops working, so leave it out if you use both).

### Caddy

```
tv.example.com {
	reverse_proxy 127.0.0.1:3019
}
```

### nginx

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name tv.example.com;
    ssl_certificate     /etc/letsencrypt/live/tv.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/tv.example.com/privkey.pem;

    client_max_body_size 20m;          # profile pictures

    location / {
        proxy_pass http://127.0.0.1:3019;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_buffering off;           # streams go straight through
        proxy_read_timeout 15m;        # pulling subtitles out of a large file takes minutes
    }
}

# Beside the server block, in the http block:
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}
```

### Cloudflare Tunnel

Add a public hostname to the tunnel (Zero Trust, Networks, Tunnels) with the service
`http://localhost:3019`, or, with cloudflared in the same compose file, `http://zontv:3019`. Read
Cloudflare's terms on video through its network first; Tailscale or a reverse proxy of your own carries
films without that question.

### At home, without the detour

Through a domain, films leave the house and come back even for a TV beside the server. [at-home.md](at-home.md) sends them
straight over your own network.

### Tell Jellyfin who is asking

Everyone reaches Jellyfin from ZonTV's address, so Jellyfin takes them all for people at home: its limits for
remote connections, and accounts not allowed in from outside, have no effect. To have them back, let the reverse
proxy send `X-Forwarded-For` (all three above do; ZonTV passes it on), name ZonTV's address, as Jellyfin sees it,
under Dashboard, Networking, Known proxies, and restart Jellyfin. With Docker that is often not the machine's address
but Docker's own, such as `172.17.0.1`; Jellyfin's dashboard shows it beside each active device.

## Updating

With Docker, from the repository's folder: `git pull && docker compose up -d --build`. Without: `git pull`, the
install and build commands above, and a restart. Open pages and TVs get the new version by themselves.

[CHANGELOG.md](../CHANGELOG.md) says when an update needs more than that.

## Backing up

ZonTV's data is the `zontv` volume (or `~/.local/share/zontv`). What matters in it:

| File | |
| --- | --- |
| `accounts.db` and the key beside it | Devices signed in to ZonTV, in versions that have accounts of their own |
| `server-state.json` | Who gets notices of new episodes; keep it private |
| `catalog.db` | The index of the library, and profiles' ZonTV settings (Jellyfin has a copy) |
| `discover.json`, `pictures/`, `previews/` | Made anew by themselves; clips take a while |

Watched marks, progress and lists are Jellyfin's, and in Jellyfin's backup.

```sh
docker compose stop
docker run --rm -v zontv_zontv:/data:ro -v "$PWD:/backup" alpine tar czf /backup/zontv-data.tar.gz -C /data .
docker compose start
```

The volume is called `<folder>_zontv`; `docker volume ls` shows it.
