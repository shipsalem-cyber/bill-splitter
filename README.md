# Bill splitter

A web app for splitting the receipts from a trip and settling up once.
Each receipt has a photo, a total, the people who shared it and who paid.
Receipts are read on the phone itself. Photos, names and amounts are never sent anywhere.

## Run it

```bash
npm install
npm run dev
```

## Check it

```bash
npm test           # logic and screens
npm run typecheck
npm run e2e        # whole app in Chrome, including offline (needs Google Chrome)
```

## Publish it

Every pull request and every push to `main` is tested by GitHub Actions (`.github/workflows/deploy.yml`). If the tests pass and
Pages is turned on (Settings, Pages, Source: GitHub Actions), pushes to `main` are published to GitHub Pages.

To publish somewhere else: `npm run build` creates `dist/`, a plain folder that any static host can serve over HTTPS.
HTTPS is required: over plain HTTP, browsers only allow what the app needs on `localhost`,
so opening the dev server from a phone will not work.

## Good to know

- Trips and receipt photos are kept in this browser only. Clearing site data deletes them; use Save backup to keep a copy.
- The receipt reader (about 8 MB) downloads with the first scan, and after that scanning works offline.
- It reads Thai and English print, also mixed on one receipt. The app's own screens are in English.
- Thai receipts without decimals ("ข้าวผัด 120") are read as whole baht. A total that nothing on the receipt confirms is highlighted for checking.
