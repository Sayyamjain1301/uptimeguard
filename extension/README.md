# UptimeGuard browser extension

Lists the web pages open in your current browser window. Tick the ones you want to monitor and
click **Monitor selected**. Pages that are already monitored are shown greyed out.

A website cannot read your open tabs (browsers do not allow it), so this needs a small extension.
It works in Chrome, Edge, Brave and other Chromium browsers.

## Install (developer mode)

1. Open `chrome://extensions` and switch on **Developer mode**.
2. Click **Load unpacked** and choose this `extension/` folder.
3. In UptimeGuard open **API keys**, create a key with **Full access** and copy it.
4. Click the extension icon, open **Settings**, enter the server address (default
   `http://localhost:5001`) and paste the key, then **Save**.

## What it can see and send

- It reads the title and address of tabs in the current window (the `tabs` permission). Nothing
  is read until you open the popup, and nothing is sent until you click **Monitor selected**.
- Only `http` and `https` pages are listed; `chrome://`, extension and file pages are ignored.
- It sends name, address and interval to your own UptimeGuard server (`POST /api/services/import`).
  The server skips duplicates and private/localhost addresses and the popup shows why.
- The API key is kept in the extension's local storage on this computer.
