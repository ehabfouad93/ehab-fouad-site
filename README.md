# Ehab Fouad — personal website

One-page site with a working contact form and a password-protected admin panel.

- **Website** at `/`: hero, about, services, experience, brands slider and contact form.
- **Admin** at `/admin`:
  - **Inbox:** every contact-form message. Filter, search, reply by email or WhatsApp, add private notes, mark as replied, archive, delete, export to CSV.
  - **Content:** edit the text, contact details, experience, services, the lime banner, and which sections show.
  - **Brands:** reorder, rename, hide or remove logos, and upload new ones.

It is built on Node.js (22.13 or newer), Express and SQLite. One small server holds everything, with no outside database.

## Run it on your computer

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. The admin is at http://localhost:3000/admin and the password is `change-me`.

## Put it online

The site needs a host that runs Node and keeps files between restarts. Messages, content and uploaded logos are stored in the `DATA_DIR` folder.

Set these settings (environment variables) on the host:

| Setting | What it is |
|---|---|
| `ADMIN_PASSWORD` | Your admin password, at least 10 characters. Required. |
| `DATA_DIR` | A folder on a persistent disk, for example `/data`. |
| `TRUST_PROXY` | `1` on Render, Railway, Fly or behind Nginx. |
| `SITE_URL` | Your address, for example `https://ehabfouad.com`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional. They turn on an email alert for each new message. |

### Your own Ubuntu server (e.g. Hostinger VPS) — one command
1. Point the domain at the server: in your DNS settings, set an **A** record for `@` and one for `www` to the server's IP. Delete any other A/AAAA records for `@` and `www`.
2. In the server console (as root):

```bash
curl -fsSL https://raw.githubusercontent.com/ehabfouad93/ehab-fouad-site/main/deploy/install.sh -o install.sh
```

```bash
EMAIL=you@example.com bash install.sh
```

The script installs Node.js 22, Nginx and a free HTTPS certificate. It runs the site as a background service on `127.0.0.1:3100`, keeps the data in `/var/lib/ehab-site` and the settings in `/etc/ehab-site.env`, and prints a new admin password once. If the server already runs Traefik in Docker (like Hostinger's n8n template), the script runs the site as a container behind Traefik and lets Traefik issue the HTTPS certificate. Data is kept in the Docker volume `ehab-site-data`. If another program already uses ports 80/443, the script stops without changing anything.
To update the site later, run the same command again.

### Railway
1. Create a new project from this GitHub repository.
2. Add a **Volume** and mount it at `/data`.
3. Under Variables, set `ADMIN_PASSWORD`, `DATA_DIR=/data` and `TRUST_PROXY=1`.
4. Under Settings → Networking, generate a domain or add your own.

### Render
1. Create a new **Web Service** from this repository.
2. Build command: `npm ci`. Start command: `npm start`.
3. Add a **Disk** mounted at `/data`. This needs a paid instance, because free instances lose files.
4. Set the same environment variables as above.

### Any server with Docker
```bash
docker build -t ehab-site .
```

```bash
docker run -d -p 3000:3000 -v ehab-data:/data -e ADMIN_PASSWORD='your-long-password' -e TRUST_PROXY=1 ehab-site
```

## Email alerts

These are optional. With Gmail or Outlook, create an app password and set:

```
SMTP_HOST=smtp.office365.com   # or smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@hotmail.com
SMTP_PASS=your-app-password
SMTP_FROM=you@hotmail.com
```

The address that receives alerts is set in Admin → Content → "Send form alerts to".

## Security

- The admin password is never stored. Sign-in uses a random session cookie (HttpOnly, SameSite=Strict, Secure) that lasts 7 days.
- Sign-in is rate-limited to 8 attempts per 15 minutes. The contact form is limited to 5 messages per 10 minutes per visitor and has a hidden spam trap.
- Everything visitors or the admin type is escaped before it is shown. Links are limited to https. Uploads must be real PNG, JPG or WebP images.
- The site sends strict security headers (CSP, frame blocking, nosniff, HSTS).
- Back up `DATA_DIR/site.db` from time to time.

## Tests

```bash
npm test
```
