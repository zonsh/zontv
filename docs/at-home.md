# Films over your own network at home

Whoever opens ZonTV at its public address gets the films from there too: out of the house, over the internet and
back in, even on the sofa. Your upload then decides how good the picture is, and large files are converted though your own
network would carry them many times over.

With this turned on, ZonTV notices when a device is at home and sends it the films straight over your network. Nothing changes for
the family: the same address, the same sign-in, on every TV and in every browser that shows ZonTV's page. Away from home
everything stays as it is, and a film goes on when someone leaves the house in the middle of it.

It is off until you set it up.

## What it takes

A domain of your own whose DNS you can edit (the one ZonTV is at will do), and ten minutes. It costs nothing more.

Why a domain: a page opened over https may only load films over https, and browsers accept https only with a real
certificate, which nobody issues for an address like `192.168.1.10`. So the server gets a second name, one that leads to
its address at home.

1. **Give the machine a fixed address** in your router ("always assign the same IP address").
2. **Add a name for it** in your DNS: `home.example.com`, type `A`, the machine's address at home (`192.168.1.10`). At
   Cloudflare turn the orange cloud off ("DNS only"). The name is public, but leads nowhere from outside.
3. **Let your router answer it.** Many hide public names that lead to private addresses. On a FRITZ!Box: Home Network,
   Network, Network Settings, further settings, DNS Rebind Protection: add `home.example.com` (Heimnetz, Netzwerk,
   Netzwerkeinstellungen, weitere Einstellungen, DNS-Rebind-Schutz).
4. **Get a certificate** by DNS, so that nothing has to be opened in the router. With [acme.sh](https://github.com/acmesh-official/acme.sh)
   and Cloudflare (it knows [many others](https://github.com/acmesh-official/acme.sh/wiki/dnsapi)), and an API token that may
   edit this one zone's DNS and nothing else:

   ```sh
   export CF_Token=…  CF_Zone_ID=…
   acme.sh --issue --server letsencrypt --dns dns_cf -d home.example.com
   acme.sh --install-cert -d home.example.com --fullchain-file ~/zontv-home/cert.pem --key-file ~/zontv-home/key.pem
   ```

   It renews itself from then on, and ZonTV takes a new certificate within a minute, without a restart. Every name with a
   certificate is listed publicly (Certificate Transparency), so choose one that says nothing private.
5. **Tell ZonTV**, and start it again:

   ```sh
   PUBLIC_HOSTS=tv.example.com
   ZONTV_HOME_URL=https://home.example.com
   ZONTV_HOME_CERT=/home/me/zontv-home/cert.pem
   ZONTV_HOME_KEY=/home/me/zontv-home/key.pem
   ```

Open `https://home.example.com` in a browser at home: "ZonTV answers here" means it works. Then Settings, "Where
movies come from", says **At home** or **Away**.

| Setting | |
| --- | --- |
| `ZONTV_HOME_URL` | The address at home, always https. Several with commas between |
| `ZONTV_HOME_CERT`, `ZONTV_HOME_KEY` | The certificate (with its chain) and its key, as files. Leave both out where a reverse proxy at home does the https and passes the name on |
| `ZONTV_HOME_LISTEN` | Where ZonTV listens for it: `0.0.0.0` and the port of the address, 443 unless it names one. `0.0.0.0:3443` or `127.0.0.1:3443` where something passes 443 on |
| `PUBLIC_HOSTS` or `ZONTV_PUBLIC_URL` | Needed here: only pages from ZonTV's public address may use the one at home |

**Port 443** is not for every user on Linux. Either choose another, `ZONTV_HOME_URL=https://home.example.com:3443`, or allow it
with `AmbientCapabilities=CAP_NET_BIND_SERVICE` in the systemd service. In Docker, add the port and mount the certificates:

```yaml
    ports: ["3019:3019", "443:3443"]
    environment: { ZONTV_HOME_LISTEN: "0.0.0.0:3443" }
    volumes: ["./zontv-home:/certs:ro"]
```

**On Windows inside WSL**, Windows passes only its own `localhost` on into WSL. In PowerShell as administrator, once:

```powershell
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=443 connectaddress=127.0.0.1 connectport=3443
New-NetFirewallRule -DisplayName "ZonTV at home" -Direction Inbound -Protocol TCP -LocalPort 443 -RemoteAddress LocalSubnet -Action Allow
```

with `ZONTV_HOME_LISTEN=127.0.0.1:3443`. Everyone at home then has the same address in Jellyfin's list, Windows' own.

## Which devices

| | |
| --- | --- |
| LG TVs (webOS 22 on), Fire TV and Android TV app, Samsung's browser | By themselves |
| Safari | By itself |
| Chrome and Edge from 142 on, Firefox from 151 on | Ask once per browser. ZonTV waits until someone presses **Allow** in Settings, "Where movies come from" |
| The apps for Mac, Windows and Linux | By themselves. A Mac asks once whether ZonTV may use the local network |
| The apps for iPhone, iPad, Android phones and Apple TV | Not yet: they play files their own way, over the public address |

## What to know

- **At home nothing is measured or limited.** Any file the device can play comes as it is, whatever its size, and an account's
  limit for away from home doesn't count. Wi-Fi too weak for a large file shows in the film; a lower quality in the player's menu helps.
- **Leaving in the middle of a film:** a converted film goes on without a pause. A file goes on from the public
  address, with a pause of a second or two; if the connection out there doesn't carry it, converted. Coming home in the middle,
  a converted film takes the short way with its next piece, but keeps its quality until the next title.
- **Only films go that way:** their bytes, subtitles and fonts, preview clips, and the question how to play them. Pages, pictures, plain text subtitles,
  sign-ins and progress stay with the public address. So without internet ZonTV doesn't open, at home either.
- **Jellyfin sees the difference:** ZonTV tells it a device's address at home. If you told Jellyfin whom to believe
  ([Tell Jellyfin who is asking](install.md#tell-jellyfin-who-is-asking)), a film over the home network counts as local, without
  the limit for remote connections. Signing in still goes over the public address and counts as remote.
- **It stops working quietly:** should the certificate run out or the address change, films come over the internet again. ZonTV's log says
  so two weeks ahead.

## If it says Away at home

1. Does `https://home.example.com` open in a browser on the same network? If the name isn't found, the router hides it (step 3); a
   TV or phone with DNS servers of its own, or a guest Wi-Fi, may also not get there.
2. If it doesn't answer, the machine's firewall or the port is in the way.
3. If the browser warns of the certificate, ZonTV's log says what is wrong with it (`at home: …`).
4. It answers, but Settings says Away: `PUBLIC_HOSTS` isn't the name ZonTV is opened at.

## What it opens, and what it doesn't

- The address at home is told only to devices that are signed in.
- Before anything of a sign-in goes there, the machine has to prove itself twice: by the certificate, which only your server has the key to, and
  by answering a random question with a secret the device got from the public address. A stranger's machine with the same `192.168.1.10` in a
  café gets the question and nothing else.
- Plain http isn't offered at all. A sign-in would cross the network readable, and nothing could prove who answers.
- Under the name at home ZonTV answers the paths of films and nothing more: no pages, no sign-in, no administration. A web page from anywhere
  else is refused. Whoever is on your network can reach that port, but needs a sign-in as much as on the internet (with one exception, the same at
  both: without [ZonTV's own accounts](accounts.md), Jellyfin gives a film to anyone who knows its long id).
- What a device claims about where it comes from isn't believed there: its real address counts.

## Why this way

Tried in Chromium 87 to 158, December 2026, from an https page:

| | |
| --- | --- |
| Films from `http://192.168.1.10` | Refused (mixed content). Current Chrome allows it after its question, older ones and the TVs never |
| Films from an https name that leads home | Work in all of them; from Chrome 142 on after its question |
| WebRTC, WebTransport | Need no certificate from a public authority, but bring bytes, not films: a video element can't open them. Every file would have to be taken apart in JavaScript, which TVs are too slow for |
| A service worker | Is under the same rules as the page: it can't fetch over http either |
| Two addresses in each TV app | Works, but a sign-in belongs to one address: everyone would have to sign in twice, and a switch would close the film |
| The public name leading to the server's home address, at home | Works too, if your router or a Pi-hole can answer names differently at home (a FRITZ!Box can't). ZonTV's listener takes it: get the certificate for the public name as well. A device keeps the old address for a while when it leaves, so a film may stop |

This is how Plex does it (`plex.direct`), with a domain and certificates it runs for everyone. ZonTV has no such service, so the name is
your own.
