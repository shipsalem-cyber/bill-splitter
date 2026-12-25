# Bill splitter

A web app for splitting the receipts from a trip and settling up once.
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

`npm run build` creates `dist/`, a plain folder that any static host can serve over HTTPS.
The camera works without HTTPS, but installing the app and using it offline need it.

## Good to know

- Trips are kept in this browser only. Clearing site data deletes them; use Save backup to keep a copy.
- The receipt reader (about 7 MB) downloads with the first scan, and after that scanning works offline.
- It reads English print. Unclear prices are highlighted and must be fixed before moving on.
