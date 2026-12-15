# Budget Bird

A private budget for one phone. It shows how much money is free to spend right now (your total, minus what is set aside for goals) and keeps the record behind that number quick to keep up.

Live at **https://maxiskindaweird.github.io/budget-bird/**

- Log spending and income in a tap or two, with quick spends for the things you buy often.
- A limit for each category, with a check before an entry takes one over.
- Bills with due dates, goals with money set aside, and Insights for the month, trends, bills due and habits.
- A review of each month when it ends: where the money went, and which limits held.
- Any currency, in your phone's own number style.

## Private by design

There is no server, account, analytics or bank connection. Everything stays on your device in one save in the browser's storage, under keys that start with `budgetbird.`. Reset removes those keys and nothing else, so other sites on the same `github.io` address keep their data.

**A backup is the only copy off your phone.** After Get started, go to Settings and tap **Back up now**, then save the file to Files or iCloud Drive. Do it again now and then; Home reminds you.

## Install on iPhone

Open the link in Safari, tap Share, then **Add to Home Screen**. Use it from the Home Screen: Safari deletes a website's data after 7 days without a visit, but not the data of a Home Screen app. After the first visit it works offline.

## Hand test on an iPhone

The automated tests run in Chromium and WebKit on a laptop. These need a real phone:

1. In Safari, the "Add Budget Bird to your Home Screen" banner shows once.
2. After adding it, the icon is the bird and the name is Budget Bird. It opens full screen, and the tab bar clears the home indicator.
3. Get started guesses your currency. Amounts look the way your phone writes numbers.
4. **Back up now** opens the share sheet, and Save to Files works. Importing that file asks first and shows its date.
5. Turn on Airplane Mode, close the app fully, and open it again. It loads, and you can log a spend.
6. Tap Spend. The number keyboard opens, the page doesn't zoom, and the sheet stays above the keyboard.
7. A quick spend logs in one tap. The bird flies and the coin sound plays (with the ringer on).
8. Set a small limit, then log a spend that takes it over. The bird asks once.
9. Swipe left on an entry in Activity to delete it, then tap Undo.
10. Drag a sheet down to close it.
11. Turn on Lock with Face ID, close the app, and open it again. Face ID asks.
12. Turn on Icon badge (allow notifications if asked). With a bill due, the icon shows a number.
13. With Reduce Motion on (Settings → Accessibility → Motion), every motion becomes a short fade.
14. In landscape, nothing sits under the notch.
15. After a month with five or more spends ends, its review opens once on the next launch. A tap skips to the end and a swipe down closes it. With nothing over, it ends on the chime; past months are in Insights → Month → Monthly reviews.
16. **Restore test.** Back up to Files, then Settings → **Reset all data**, then import that backup. Total, Reserved for goals, every budget and every goal match exactly.
17. **Update test.** After the next deploy, open the app. "New version ready" shows; tap **Reload**. The data is the same as before.

Two rules while it's new:

- **Test entries only until the save format is settled.** Changing how data is saved could lose real entries. The last planned change to it is done, so once the restore test passes on the iPhone, real money data is fine.
- **Keep this GitHub account for Budget Bird only.** Every project page under the same `github.io` address shares the app's storage, so another project there could read or clear its data.

## Working on it

The app is plain HTML, CSS and JavaScript modules in `docs/`, with no build step. GitHub Pages serves `docs/` from `main`.

```sh
npm install
npx playwright install chromium webkit
npm run serve      # http://localhost:4319/budget-bird/
npm test           # logic and UI tests in Chromium and WebKit
npm run stamp      # after any change in docs/, so the service worker picks it up
npm run screens    # screenshots of every page, sheet and theme
node scripts/review-video.mjs   # the monthly review on video (with npm run serve running)
```

- `DESIGN.md`: the look, the tokens and the rules.
- `tests/`: Playwright tests. The sample data lives only in `tests/fixtures/`.
