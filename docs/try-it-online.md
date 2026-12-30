# Try UNRET online, without a server

GitHub can run the whole of UNRET for you on a temporary computer in the cloud (a **Codespace**). You get a
website link and an app link that work on your computer and on your phone. Nothing to install.

- **Free:** GitHub gives every account 60 hours a month on this size of machine. It stops by itself when you are
  not using it, so the hours are not wasted.
- **Only for checking:** it has demo accounts with a published password. Do not invite real people to it. For
  them, use a real server ([share-the-app.md](share-the-app.md)).

## Start it (the first time takes 10–15 minutes)

1. Sign in on github.com and open the UNRET repository.
2. Click the green **Code** button → the **Codespaces** tab → **Create codespace on main**.
3. A code editor opens in your browser. You don't need to touch it. At the bottom, a terminal shows the progress.
   The first time, everything is built: about 10–15 minutes.
4. When it is ready, the terminal shows **✓ UNRET is running** with the links, and a new tab opens with the
   website. (If your browser blocked the new tab: open the **Ports** tab at the bottom, find **Website** and click
   the globe icon 🌐.)

## The links

In the **Ports** tab at the bottom of the editor:

| Name | What it is |
|---|---|
| **Website** | The website, exactly as people will see it |
| **App (phone view)** | The phone app, running in the browser (same screens as the Android app) |
| **Emails (test inbox)** | Every email the site sends lands here: password reset links, notifications |

Sign in with these demo accounts (the password for all is `Unret-demo-2026!`):

| Who | Email |
|---|---|
| Administrator (you) | admin@unret.ro |
| Client | ana.popescu@example.com |
| Professional | ion.electric@example.com |

You can also create new accounts, as a client or as a professional, like real people would.

## On your phone

1. In the **Ports** tab, right-click **Website** (or **App (phone view)**) → **Copy Local Address**.
2. Send the address to your phone (email, WhatsApp to yourself…) and open it.
3. GitHub asks you to sign in: use the same GitHub account. The links are private to you.

To open it on a phone without signing in to GitHub (for example to show it to a friend): right-click the line in
**Ports** → **Port Visibility** → **Public**. Anyone with the link can then open it, so switch it back to
**Private** afterwards.

**The real Android app** can also connect to the codespace, while it is running:

1. Make **Website** public (above) and copy its address.
2. On GitHub: **Actions** → **Android app** → **Run workflow**, paste the address, and start it.
3. After about 15 minutes, download the app from the link on the release page and install it on the phone.

When you have your real server, build the app again with the server's address.

## Later

- **It stops by itself** after 30 minutes without activity in the editor. To start it again: github.com/codespaces
  → click it. It starts in about a minute and your test data (accounts, requests, messages) is still there.
  To keep it on longer while you only use the website: github.com/settings/codespaces → **Default idle timeout**
  (up to 240 minutes).
- **Updates:** a codespace keeps the version it was created with. After new changes on GitHub, delete it and create
  a new one (or, in its terminal: `git pull && bash scripts/codespace.sh`).
- **Delete it** when you are done: github.com/codespaces → `…` → **Delete**. This frees your free storage too.
