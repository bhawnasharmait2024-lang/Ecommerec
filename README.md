# PriceWise

PriceWise is a cross-platform Expo app for comparing manually entered product listings from different stores.

## Features

- Add a product, store, price in rupees, rating, and optional listing link.
- Group listings by product and compare prices and ratings side by side.
- Recommend a best-value listing with a transparent score: 60% rating and 40% price competitiveness against the cheapest listing.
- Save listings locally on the device with SQLite.
- Remove outdated listings and open saved product links.

Listings are entered manually; the app does not fetch live prices or ratings from shopping platforms. Compare the same product and variant for a fair result.

## Run the app

Install Node.js LTS, then from this folder run:

```powershell
npm install
npm start
```

Scan the Expo Go QR code with a phone to try the app. For native Android builds, use `npm run android` with Android development tools installed. iOS builds require macOS or an Expo cloud build.
