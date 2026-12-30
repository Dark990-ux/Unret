# Put UNRET online and share it

Three steps: put the server online once, build the Android app, send people the links.

> Why a server? Accounts, requests, offers and chat are kept on the server. Every phone and browser talks to it,
> so it has to be online all the time. Installing the app alone is not enough.

## 1. Put the server online (about 20 minutes, once)

1. **Rent a server**: Ubuntu 24.04, **4 GB of memory** (2 GB works but builds slowly), 40 GB disk. For example
   Hetzner CX22/CX32, DigitalOcean or OVH: about €5–15 a month. You get an **IP address** and a password or key.
2. **Optional: your own address.** If you own a domain, add a DNS **A record** (for example `app.yourdomain.ro`)
   pointing to the server's IP. No domain? Skip this: the installer uses a free address made from the IP,
   like `49-12-3-4.sslip.io`, with HTTPS.
3. **Connect to the server**: on Windows open *PowerShell*, on Mac open *Terminal*, and type (with your IP):

   ```bash
   ssh root@YOUR_SERVER_IP
   ```

4. **Run the installer** and answer its questions (address, your email, a password):

   ```bash
   curl -fsSL https://raw.githubusercontent.com/Dark990-ux/Unret/main/scripts/install-server.sh | sudo bash
   ```

   At the end it shows your address, for example `https://49-12-3-4.sslip.io`. Open it and sign in with your
   email and password: that is your administrator account. Turn on two-factor login in **Settings** when asked.

**Updating later** (after new changes are on GitHub): connect again and run the same installer command. Your data
and settings are kept. Database backups are written every day to `/opt/unret/backups`.

**Emails** (password resets, notifications) need an email service; until then they are only written to the log.
See [email.md](email.md) and fill in `SMTP_*` in `/opt/unret/.env`, then run the installer again.

## 2. Build the Android app (about 15 minutes, on GitHub)

1. **Once, recommended:** on GitHub open the repository → **Settings → Secrets and variables → Actions → New
   repository secret**. Name: `ANDROID_SIGNING_PASSWORD`. Value: a long password you invent (16+ characters).
   Keep it somewhere safe and **never change it**: it lets phones install new versions as updates. Without it,
   people must uninstall the old app before installing a new one.
2. Open **Actions → Android app → Run workflow**, type your address (for example `https://49-12-3-4.sslip.io`) and
   press **Run workflow**.
3. When it turns green (about 15 minutes), the app is at this link, the same link every time:

   **https://github.com/Dark990-ux/Unret/releases/download/android/unret.apk**

Build it again whenever you want people to get the newest version, or if your address changes.

## 3. Send people the links

Send a message like this (WhatsApp, email…):

> Try UNRET, the app for finding trusted professionals:
> - **Android:** download https://github.com/Dark990-ux/Unret/releases/download/android/unret.apk , open the file
>   and allow installing from this source when the phone asks.
> - **iPhone:** open YOUR_ADDRESS in Safari, tap the Share button, then **Add to Home Screen**.
> - **Computer:** open YOUR_ADDRESS.

**About iPhone:** Apple only allows installing real apps through the App Store or TestFlight, which needs an Apple
Developer account ($99 a year). Until then, "Add to Home Screen" gives iPhone users the UNRET icon and a full-screen
app made from the website, with the same features.

**About Android:** the phone warns that the app does not come from Google Play; that is normal for apps sent
directly. Push notifications on the phone need the app on Google Play / an Expo project; the in-app notifications
and emails work without that.

## Before real customers and real money

The installer starts UNRET **free**: customers pay professionals directly (cash, card or bank transfer), no money
goes through UNRET, and nobody pays a fee (`PAYMENT_PROVIDER=none`). Every screen has a "Beta" label and a
"Feedback" button.

Before you invite people:

1. **Administration → Site settings**: fill in the company details (they appear at the bottom of every page and
   in the terms). The same page shows what the server is connected to.
2. **Email**: without it, nobody can reset a forgotten password. The installer asks for it; you can add it later
   (`SMTP_*` in `/opt/unret/.env`, see [email.md](email.md)) and run the installer again.
3. Have a lawyer read **Terms** and **Privacy** (both are drafts written from what the app really does).
4. When the beta ends, switch the "Beta" label off in **Site settings**. To take card payments later, see
   [payments.md](payments.md).
