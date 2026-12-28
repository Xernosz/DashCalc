# Changelog

Every notable change to DashCalc goes here, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and version numbers follow [Semantic Versioning](https://semver.org/).

## [1.1.0] - 2026-12-28

True Trip. The grade tells you what an offer should pay, and now you can see what it did pay.

### Added

- True Trip: 4 taps time an order from Take it to Delivered, then show what it really paid an hour. It handles add-on orders, cancelled orders and missed taps.
- A practice order that walks you through True Trip. Nothing from it gets saved.
- Boxes for the minutes, stops and store on an offer. All optional.
- Time guesses that learn from your own trips, and from how far off the app's minutes usually are.
- Store waits. DashCalc remembers how long each store takes, and the Journal lists your slowest ones.
- Optional GPS, off by default. It only checks where you are when you tap.
- Your hourly with the time between orders counted, and your miles for the year, in the Journal.
- A box in Setup for wear on your car.
- The 2027 IRS mileage rate, 76.5¢.

### Changed

- What's New shows the 2 latest updates. The rest are behind a button.
- State tax rates are from 2026, and all follow one rule: what a single driver with about $40,000 of taxable income pays on their next dollar.

### Removed

- The Far trip switch. Old far trips in your Journal still work.

### Fixed

- Your mpg and gas price change the grade now. Car wear used to be the IRS rate minus gas, so the two cancelled out.
- Self-employment tax is charged on 92.35% of profit, like the IRS does it.
- Editing an old dash keeps the costs from that day.

## [1.0.0] - 2026-09-29

Out of beta. DashCalc got redesigned top to bottom, and now it looks as good as the math works.

### Added

- A front page that explains DashCalc in about 10 seconds, with an animated route map you can pause.
- A Day/Night switch on every page. Night is the default, and your pick is saved.
- A Privacy & terms page (`legal.html`).
- Anonymous visit counting with GoatCounter: page views plus 3 yes/no events, with no cookies and no IDs. It can be turned off on Setup, and browsers that send Do Not Track or Global Privacy Control are never counted.
- The version number in the footer, updated by a GitHub Action whenever a release is published.

### Changed

- The calculator: a gauge-style grade dial, pay and miles side by side, and Skip/Take buttons in thumb reach.
- The Ledger is now the Journal (`journal.html`), with day groups, a "You kept" total and a strip of your last grades. Old `ledger.html` links still work, and "Passed" is now "Skipped".
- Setup moved to `setup.html` (`app.js` is now `setup.js`), with grouped cards and live cost readouts.

### Fixed

- Firefox no longer asks for storage permission on the front page. It asks on your first real save.
- Settings no longer crash when the saved data is empty.
- Journal backups are named with your local date instead of UTC, and $0 offers restore correctly.
- The front page example numbers come from the real math, so they stay right when the IRS rate changes.

### Security

- The release robot only accepts tags shaped like `v1.2.3`, so a bad tag can't slip code into `version.js`.

## [0.9.0] - 2026-09-21

The beta. Three weeks from a first rough frontend to a working app.

### Added

- The offer calculator: net pay per hour and per mile after gas, car wear and taxes, with a letter grade.
- A Setup page for your car, gas price, home state and driving habits, with autosave.
- The Ledger, for offers you took or passed, with edit, delete and undo.
- A Far trip toggle that counts the drive back to your zone.
- A cheat sheet of the least an offer should pay, for your car.
- The IRS mileage rate looked up by date, split into tax and car wear.
- Journal backup, and export to JSON or CSV.

[1.1.0]: https://github.com/Xernosz/DashCalc/releases/tag/v1.1.0
[1.0.0]: https://github.com/Xernosz/DashCalc/releases/tag/v1.0.0
[0.9.0]: https://github.com/Xernosz/DashCalc/tree/5268e93
