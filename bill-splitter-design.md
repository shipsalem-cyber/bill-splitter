# Bill Splitter: Design

Date: 2026-12-24. Status: approved 2026-12-25, changed 2026-12-26.

## Change on 2026-12-26: totals instead of items

This section replaces everything below that mentions items, tax, tip steps, or photos not being saved.

- A scan fills in only the receipt's total. The items are still read in the background, only to check that total.
- One screen per receipt: photo, total, name, date, who shared it, who paid.
- The total is split equally between the people ticked. An amount can be typed for anyone, and the others share the rest equally. Leftover cents go one each to the first people in the trip's order.
- A total that nothing confirmed is highlighted, and the receipt stays unfinished until Done is pressed or the total is retyped.
- If the total can't be read, the receipt is added with its photo and an empty total.
- A smaller copy of each photo (longest side 2000 px) is saved on the device and included in backups. Deleting the receipt or trip deletes it.
- Receipts saved before this change become a total plus each person's amount, equal to the cent. Their item lists are gone, and they have no photo.
- A trip can be deleted from the trip list or its settings, after a question. That removes its receipts and photos; other trips are untouched.
- From 700 px wide, screens use two columns: photo beside the form, receipts beside the actions, payments beside each person. Phones keep one column. "Take photo" is left out where a mouse is the main pointer.
- Thai and English receipts are both read.
- Up to three readings are made until the items, or two readings, confirm the total: the photo as it is, enlarged with shadows removed, and in a mode for printed forms. Printed table lines are removed first. A subtotal alone never counts as confirmed.

Items marked **(my call)** were not discussed. Change any that look wrong.

## What it is and why

A web app for friends sharing costs on a trip or a night out. One person keeps the trip on their phone. They photograph each receipt or choose photos already on the device, tap who had what, and record who paid. At the end, the app combines every receipt into one short list of who pays whom. The phone reads the receipts itself, so the photos never leave it.

## Goals

- Opens from a link, with nothing to install and no sign-up.
- Receipt photos and bill details are never uploaded.
- Each scan is free.
- Receipts can come from the camera or from images saved on the device.
- Several receipts can be kept in one trip, with one settle-up at the end.
- The shares always add up to the bill, to the cent.
- Fixing a misread line is quick, because misreads will happen.

## Not in version 1

- Accounts, payments inside the app, or marking debts as paid
- Friends adding receipts or tapping items on their own phones
- Several currencies in one trip
- AI scanning
- Handwritten receipts, or PDF receipts **(my call)**

## What would make it a failure

- Showing a wrong amount without warning.
- Losing a trip's receipts partway through the trip.
- Fixing the scan takes longer than typing the items in.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| A. AI reads the receipt | Most accurate; needs a server; about $1 per 1,000 scans; photo leaves the phone | Not chosen |
| B. Everyone joins by link | Good for big groups; needs a database and live syncing | Not chosen |
| **C. The phone reads the receipt, as a web app** | Free and private; more mistakes to fix | **Chosen** |

## The screens

**1. Trips.** A list of saved trips and a **New trip** button. A new trip needs a name, the people and a currency. A single dinner is just a trip with one receipt.

**2. Inside a trip.** The receipts so far, with **Take photo**, **Choose from device**, **Type it in** and **Settle up**.

```
Beach weekend         Ali, Sara, Omar

Dinner     Dec 24   Omar paid   40.00
Lunch      Dec 25   Ali paid    30.00
Groceries  Dec 25   unfinished          <- continue

Trip total                      70.00
[Take photo]  [Choose from device]
[Type it in]  [Settle up]
```

- **Choose from device** opens the phone's photo or file picker. It also works on a computer. The app sees only the images the user picks.
- Several images can be picked at once **(my call)**. Each becomes its own receipt and is read one after another; each stays unfinished until it is checked and assigned.
- Any receipt can be opened, changed or deleted later, and the totals update.
- People can be added at any time. Someone who is on a receipt cannot be removed until they are taken off it.
- Unfinished receipts are left out of the totals, and Settle up says so clearly.

**3. Check the items.** The photo sits above the list so the two can be compared.

```
[ receipt photo, tap to zoom ]

Pizza              18.00
Burger             14.00
C0ke                 ?      <- check this
+ Add item

Tax                 3.00
Receipt total      38.50
! Items are 3.50 short of the total
```

- Tap any name or price to edit it. Lines can be added or deleted.
- Doubtful lines are highlighted.
- A line such as "2 Burger 28.00" can be separated into two burgers at 14.00.
- A message shows any difference from the receipt total. The payer can continue anyway after confirming.

**4. Who had what.** The trip's people are already listed; tap names under each item. Several names on one item split it evenly. An **Everyone** button covers shared dishes. The receipt stays unfinished until every item has a name.

**5. Tip and payer.** Tip is none, 10%, 15%, 20% or a custom amount. Percentages apply to the items before tax **(my call)**. Then choose who paid; each receipt has one payer, who can differ between receipts **(my call)**.

**6. Settle up.** Who pays whom across the whole trip. Each person expands to show what they paid and their share of each receipt. **Share** opens the phone's share menu; **Copy** is the backup.

```
Beach weekend: 70.00
Sara pays Omar  12.50
Sara pays Ali    8.75
```

## Rules for the math

1. Money is stored as whole cents, never as decimals.
2. A shared item is divided evenly. Leftover cents go one each to the people sharing it, starting with a different person on each item.
3. Tax, service charges, tip and discounts are divided in proportion to each person's items. Leftover cents go to the largest remainders.
4. If tax is already included in the prices, it is shown but not added again. The app assumes this when the items alone equal the total, and the payer can switch it.
5. The shares must equal items + added tax + service + tip - discounts. If they do not, the app shows an error instead of a result.
6. For the trip, each person's balance is what they paid minus their shares. All balances must add up to zero.
7. Settle up matches the person who owes most with the person owed most, and repeats. This never needs more payments than the number of people minus one.

Example receipt: Ali and Sara share an 18.00 pizza, Omar has a 14.00 burger, and tax and tip come to 8.00. Ali and Sara owe 9.00 + 2.25 = 11.25 each. Omar owes 14.00 + 3.50 = 17.50. The total is 40.00.

Example trip: Omar paid that 40.00 dinner, and Ali paid a 30.00 lunch shared equally.

| | Paid | Share | Balance |
|---|---|---|---|
| Ali | 30.00 | 21.25 | is owed 8.75 |
| Sara | 0.00 | 21.25 | owes 21.25 |
| Omar | 40.00 | 27.50 | is owed 12.50 |

Sara pays Omar 12.50 and Ali 8.75.

## How scanning works

1. **Prepare the photo:** rotate it upright, shrink very large photos, turn it gray and raise the contrast.
2. **Read the text:** Tesseract.js 7 (free, Apache-2.0 license) runs in the browser, in the background, with a progress bar.
3. **Find the lines:** rules recognize items, quantities, prices, tax, service, discounts and the total. Both `3.50` and `3,50` are accepted.
4. **Flag doubts:** a line is highlighted when the reader's confidence is low or its price is unclear. The app never guesses a price silently.

The first scan downloads the reader: about 3 MB of English data plus the engine. It is then kept on the phone.

By default Tesseract.js fetches its files from another company's servers. We will serve them from our own site, so scanning contacts no outside service.

## Keeping trips safe

Trips are stored only in the phone's browser. Clearing browser data deletes them, and Safari on iPhone can also delete a site's data after about a week of browser use without opening the site. To protect a trip, the app:

- saves after every change;
- asks the browser to keep its data;
- suggests adding the app to the Home Screen when the first trip is created, before any receipts go in, because the Home Screen copy may not see trips made in the browser;
- offers **Save backup**, a file that restores the trip on this phone or another one.

Backups contain names, items and amounts, but no photos.

## When things go wrong

| Problem | What the app does |
|---|---|
| No text found | Suggests a flatter, brighter photo; offers to retake it or type items in |
| Chosen file is not an image it can open | Names the file, skips it and continues with the rest |
| Same image is chosen twice in a trip | Warns and asks whether to add it again |
| Page closed while several images are being read | Keeps receipts already read; the others must be chosen again |
| Reader fails to download | Offers to retry or type items in |
| Page closed mid-receipt | Keeps it in the trip as unfinished; the photo is not saved |
| Phone storage is full | Warns that the last change was not saved and offers a backup |
| Backup file is damaged | Refuses it and leaves existing trips unchanged |
| Backup matches a trip already here | Asks whether to replace it or keep both |
| Share menu unavailable | Copies the message instead |

## Privacy

Trips are saved only in the phone's browser until they are deleted, and deleting a trip asks for confirmation. The app discards its copy of a receipt photo once the items are confirmed; the original on the device is never changed or deleted. A backup or shared message goes only where the user sends it. There is no analytics or tracking. The website host can still see ordinary visit information, such as an IP address.

## How it is built (my calls)

- TypeScript and React, built with Vite as a plain static site with no server.
- Four separate parts: **splitting** (receipt and trip math), **scanning** (photo to lines), **storage** (trips and backups) and **screens**. Scanning can later be replaced with AI without touching the others.
- Works offline after the first successful scan.
- Current Safari on iPhone, Chrome on Android, and current desktop browsers.
- Accepts JPEG, PNG and WebP images, plus HEIC (the usual iPhone format) where the browser can open it.
- English receipts first. Each extra language needs its own download and its own rules.
- One currency per trip, using two decimal places.

## Build order

1. Receipt and trip math, with automated tests
2. Trips, saving and all screens, with items typed by hand: already a usable app
3. Settle up, sharing and backups
4. Scanning from the camera and from device images, and the correction screen
5. Offline use, then testing on real receipts and phones, then putting it online

## How we know it works

- Tests cover rounding, shared items, discounts, included tax and thousands of random receipts and trips; every one must add up exactly.
- A trip survives closing the browser and restarting the phone, and a backup restores it exactly.
- On 10-20 real receipts, at least 80% of item lines are read correctly, and a typical receipt is finished in under two minutes.
- If fewer than 60% of lines are correct after tuning, we stop and reconsider AI scanning. In between, we decide together.

The receipts need to be supplied by you, with any card details covered.

## Left to the builder

Visual style, exact wording, image-processing settings, and the choice of static host.
