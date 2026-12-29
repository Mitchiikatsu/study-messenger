# Your own message and file server on a cheap VPS

Optional. The app works with SimpleX's preset servers. Your own means that messages wait on your machine and not theirs;
in both cases the server sees only encrypted data. It also makes you the one who must keep it running: while it is down,
nobody can message through it. Nothing here has been bought or deployed.

This is a small private setup from upstream's `docs/SERVER.md` and `docs/XFTP-SERVER.md`, which have the details, Tor and
web pages. **It has not been tried on a real server.**

## What to rent

- Ubuntu 24.04 LTS, 1 vCPU, 1 GB RAM, 20 GB disk or more. A few friends use a fraction of this. Expect roughly 5 to 10 USD
  a month; prices rose in 2026, so compare.
- A domain name, about 10 USD a year. Strongly advised: contacts remember the server's address, so with a bare IP address
  you could never move to another provider.
- DNS: an A record for `smp.example.com` and one for `files.example.com`, both to the server's IP. Replace these names below.

## Set up

Log in as root with an SSH key, not a password.

```sh
apt update && apt full-upgrade -y && apt install -y ufw unattended-upgrades
ufw allow OpenSSH && ufw allow 5223/tcp && ufw allow 443/tcp && ufw enable
```

Install both servers with the checksum-verified script in `docs/XFTP-SERVER.md`, "Installation script": choose `1`
(messages), then run it again and choose `2` (files).

Pick a long random password without spaces, `@`, `:` or `/`. Only people whose app has it can create queues on your
server; everybody they talk to can still send.

```sh
PASS="$(openssl rand -hex 24)"; echo "$PASS"
su smp -c "smp-server init --yes --store-log --source-code --fqdn=smp.example.com --password $PASS"
su xftp -c "xftp-server init -l --fqdn files.example.com -q 10gb -p /srv/xftp/"
```

- In `/etc/opt/simplex/smp-server.ini`, under `[TRANSPORT]`, set `port: 5223` alone, so port 443 is left for files.
- In `/etc/opt/simplex-xftp/file-server.ini`, under `[AUTH]`, set `create_password:` to the same password.

```sh
systemctl enable --now smp-server xftp-server
systemctl status smp-server xftp-server
journalctl -u smp-server -u xftp-server | grep "Server address"
```

Copy `/etc/opt/simplex/ca.key` and `/etc/opt/simplex-xftp/ca.key` to a safe offline place and delete them from the server.
They are the servers' identity, and allow moving to new hardware with the same address.

## Put them in the app

The addresses look like `smp://<fingerprint>:<password>@smp.example.com` and
`xftp://<fingerprint>:<password>@files.example.com`.

1. Test them first: in the app, Settings > Network & servers > add server > Test.
2. Android and desktop: copy `study/servers.example.properties` to `study/servers.properties`, fill it in, and build. Git
   ignores that file. iOS: the build settings `STUDY_SMP_SERVERS` and `STUDY_XFTP_SERVERS`. The GitHub workflow leaves them
   empty on purpose, because anyone can download what a public repository builds.

Every new profile then starts with them, and the presets off. People can change this in Network & servers. Existing
conversations stay on their old server until someone uses "Change receiving address".

**The password is in the app.** Anyone who gets the APK can create queues on your server. The worst case is wasted disk
space, not readable messages; change the password if it happens.

Using at least two message servers from different owners is more private, because then neither sees both directions of a
conversation. Leaving SimpleX's presets on next to yours does that.

## Look after it

- Updates: run `simplex-servers-update`, monthly.
- Backup: `/etc/opt/simplex*` and `/var/opt/simplex*`.
- Check: `systemctl status`, `df -h`. Files are deleted after 48 hours by default.

## Notification server

Needed only for iOS push, with a paid Apple account and changes described in `IOS_DISTRIBUTION.md`. Skip it for now.
