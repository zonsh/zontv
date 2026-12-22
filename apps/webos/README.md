# ZonTV on LG TVs (webOS)

A small app that opens your ZonTV server. The first time, it asks on the TV for the address you open ZonTV at in a
browser, checks that a ZonTV answers there, and keeps it. Once open, ZonTV switches to its TV layout by itself
(`apps/web/src/tv`), and every update of your server reaches the TV at once.

It runs on webOS 22 (TVs of 2022) and newer; on an older TV the app says that it can't. What each TV has:
[docs/devices.md](../../docs/devices.md#lg-webos).

For another address, press ▼ while the app is opening. webOS forgets the address when the app is updated or removed.

## Install it on the TV

1. On the TV, sign in to an LG account, install **Developer Mode** from the LG Content Store, open
   it, switch **Dev Mode Status** on and let the TV restart. Then switch **Key Server** on in the
   same app.
2. Here, add the TV once (its IP and the passphrase are shown in the Developer Mode app):

   ```bash
   npx -p @webos-tools/cli ares-setup-device --add lgtv --info "{'host': '<TV IP>', 'port': '9922', 'username': 'prisoner'}"
   npx -p @webos-tools/cli ares-novacom --device lgtv --getkey   # asks for the passphrase
   ```

3. Pack and install:

   ```bash
   node package.mjs                     # or, with the address built in: node package.mjs http://<address>/
   npx -p @webos-tools/cli ares-install --device lgtv dist/sh.zon.tv_1.1.0_all.ipk
   ```

The TV keeps apps installed this way only while developer mode lasts: 50 hours unless it is
extended in the Developer Mode app (or by a script that does the same).
