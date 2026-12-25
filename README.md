# Smart Cube

A desktop timer and solve analyser for Bluetooth smart cubes, for Windows 10 and 11.

- Scramble that follows your turns and tells you how to undo a mistake
- Live 3D cube and a timer that starts with the first turn and stops by itself
- Breakdown of every solve: cross, F2L, last layer algorithms, thinking versus turning
- Plain-language insights, statistics, records and achievements
- Mini window that stays on top of other windows
- English and Russian interface
- All solves stay on your computer. The network is only used to check for updates on GitHub

## Repository

- `app/`: the app itself (Electron 45), no build step
- `app/ru.js`: Russian translation, the texts in the code are in English
- `test/`: checks. `logic.mjs`, `insights.mjs` and `update.cjs` run in Node, `ui.cjs` runs in Electron with a fake cube
- `build.ps1`: run the checks and update the ready app in `dist`
- `pack.py`: build the full archive to share

## Releasing

Raise `version` in `app/package.json` and push to `main`. GitHub Actions runs the checks and publishes a release with `smart-cube-app.json.gz`. The app finds it and shows an Update button.

When the Electron version changes, raise `engine` as well and attach the full archive to the release: older apps will offer to download it by hand.

## Third-party code

Libraries are in `app/vendor` together with their licenses. Sounds: Kenney Interface Sounds (CC0).
