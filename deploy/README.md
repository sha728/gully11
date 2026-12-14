# Running the API on our own server (Oracle Cloud, free)

The API and its Postgres database run together on one free ARM server from Oracle
Cloud's Always Free tier. Caddy in front handles HTTPS. Database traffic stays inside
the server, so there's no Neon transfer limit and no Render sleep.

| File | What it does |
| --- | --- |
| `compose.yml` | Postgres 16, the API (built from `api/`), and Caddy on ports 80 and 443 |
| `Caddyfile` | HTTPS for `$API_DOMAIN`, certificate from Let's Encrypt, renewed by itself |
| `setup.sh` | one-time server setup: Docker, firewall, `.env` with fresh secrets, daily backups, start |
| `update.sh` | pull `main` and rebuild what changed |
| `backup.sh` | compressed `pg_dump` to `~/backups`, newest 14 kept (cron runs it daily) |

`deploy/.env` lives only on the server (git ignores it). It holds the database
password, `XI_SECRET`, `API_DOMAIN` and `CORS_ORIGIN_REGEX`.

## 1. Create the server (in Oracle's console)

1. Sign up at <https://www.oracle.com/cloud/free/>. Oracle asks for a card to check
   identity; Always Free resources aren't charged. Pick **India West (Mumbai)** or
   **India South (Hyderabad)** as the home region: it can't be changed later.
2. On your PC, make an SSH key for the server (press Enter at both prompts):
   ```powershell
   ssh-keygen -t ed25519 -f $HOME\.ssh\whatifxi
   ```
3. **Compute → Instances → Create instance**
   - Image: **Canonical Ubuntu 24.04** (the aarch64 build).
   - Shape: **Ampere → VM.Standard.A1.Flex**, **2 OCPUs, 12 GB** (Always Free covers
     up to 4 OCPUs and 24 GB in total).
   - Networking: create a new virtual cloud network with a **public subnet**, and
     assign a **public IPv4 address**.
   - SSH keys: **Paste public key**, the contents of `$HOME\.ssh\whatifxi.pub`.
   - If it says *Out of capacity*, try another availability domain, or again later.
4. **Open the web ports:** the instance's subnet → **Security List → Add Ingress
   Rules**: source `0.0.0.0/0`, protocol TCP, destination ports `80,443`.

## 2. Set it up (over SSH)

```powershell
ssh -i $HOME\.ssh\whatifxi ubuntu@<public-ip>
```
then on the server:
```bash
git clone https://github.com/sha728/gully11.git ~/whatifxi
bash ~/whatifxi/deploy/setup.sh
```
When it finishes, `https://<ip-with-dashes>.sslip.io/api/v1/health` returns
`{"status":"ok"}` (the first request waits a few seconds for the certificate).

## 3. Load the data (from your PC, local Postgres running)

```powershell
.\api\scripts\copy_db.ps1 -Ssh ubuntu@<public-ip> -Key $HOME\.ssh\whatifxi -Fresh
```
`-Fresh` copies everything with the app's tables empty, for a new server. Later
refreshes leave out `-Fresh`, so drafts, auctions and seasons are kept.

## 4. Point the website at it

Set `NEXT_PUBLIC_API_URL` to `https://<API_DOMAIN>/api/v1` on Hostinger (and Vercel,
while it's still used), then redeploy the site.

## When the domain is live

1. DNS: an **A record** `api` → the server's public IP.
2. On the server, in `deploy/.env`: `API_DOMAIN=api.whatifxi.com`, then
   `bash ~/whatifxi/deploy/update.sh`. Caddy fetches the new certificate itself.
3. `NEXT_PUBLIC_API_URL=https://api.whatifxi.com/api/v1` on the website, and redeploy.

## Day to day

- **Update after a merge:** `bash ~/whatifxi/deploy/update.sh`.
- **Logs:** `cd ~/whatifxi/deploy && sudo docker compose logs -f api`.
- **Backups:** `~/backups/whatifxi-*.dump`; the restore command is in `backup.sh`.
  They're on the same server, so copy one to your PC now and then:
  `scp -i $HOME\.ssh\whatifxi ubuntu@<ip>:backups/<file>.dump .`
- **Idle servers:** Oracle can reclaim an Always Free server that stays almost idle
  for a week. Upgrading the account to Pay As You Go stops that, and Always Free
  resources still cost nothing there.
