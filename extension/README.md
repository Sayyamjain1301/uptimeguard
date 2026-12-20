# UptimeGuard browser extension

Lets UptimeGuard see which web pages are open in your browser, so you tick the ones to monitor
instead of pasting links. Two ways to use it:

1. **Inside the app:** on the dashboard click **Fetch open tabs**, tick tabs, click **Monitor N selected**.
   You are already logged in, so no API key is needed.
2. **From the toolbar:** click the extension icon (needs an API key, see below).

Pages already monitored and local addresses are greyed out.

A website cannot read your open tabs (browsers do not allow it), so this needs a small extension.
It works in Chrome, Edge, **Brave** and other Chromium browsers.

## Install (developer mode)

1. Open `chrome://extensions` and switch on **Developer mode**.
2. Click **Load unpacked** and choose this `extension/` folder.
3. In UptimeGuard open **API keys**, create a key with **Full access** and copy it.
4. Click the extension icon, open **Settings**, enter the server address (default
   `http://localhost:5001`) and paste the key, then **Save**.

## How the button in the app works
A web page cannot read your tabs. The extension adds a small script to the UptimeGuard page
(`bridge.js`, only on `localhost`). When you click **Fetch open tabs**, the page sends a message,
the script passes it to the extension's background worker (the only part allowed to read tabs), and
the titles and addresses come back as the answer. The page never gets more than title and address.

## What it can see and send

- It reads the title and address of tabs in the current window (the `tabs` permission). Nothing
  is read until you open the popup, and nothing is sent until you click **Monitor selected**.
- Only `http` and `https` pages are listed; `chrome://`, extension and file pages are ignored.
- It sends name, address and interval to your own UptimeGuard server (`POST /api/services/import`).
  The server skips duplicates and private/localhost addresses and the popup shows why.
- The API key is kept in the extension's local storage on this computer.
