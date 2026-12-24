# Paperless Web Capture
[Install from Chrome Web Store](https://chromewebstore.google.com/detail/dkaokmnnioohgamnfjdkhhkhddielkbl?utm_source=item-share-cb).

A Chrome extension that captures web pages and PDFs directly to your [Paperless-ngx](https://github.com/paperless-ngx/paperless-ngx) or [Paperless-AI](https://github.com/clusterzx/paperless-ai) server.

## Connecting

Enter the server URL and an API token in the settings. The type of server is detected when you connect.

- **Paperless-ngx:** the API token is in "My Profile".
- **Paperless-AI** (4.x with the built-in archive): create a key in "Settings → API keys" with the permission "Upload documents". Documents go to the default library of the key. If your Paperless-AI uses Paperless-ngx as its archive, connect to Paperless-ngx instead.

The API token is stored only in the browser where you enter it and is not synced to your other browsers.

## How it works

Uses Chrome DevTools Protocol's `Page.printToPDF` to render pages as PDFs

Detects when you're viewing a PDF (via `document.contentType`) and fetches the original file bytes directly.
