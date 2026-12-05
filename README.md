# RecordDog

English | [日本語](README.ja.md)

A desktop time tracker that records how long you work, either with a manual start/stop button or automatically while a given app is running.

Built with [Tauri 2](https://tauri.app/), React and SQLite. All data stays on your machine.

## Features

- **Manual tracking**: start and stop a record with a task description. Several records can run at the same time, and each one is shown on an LCD-style counter.
- **Auto-tracking**: register process configs (executable path and/or window title, partial match) and RecordDog starts a record when a matching window appears and stops it when it goes away. The process list is checked every 3 seconds.
- **Categories**: group process configs and records into color-coded categories.
- **Records view**
  - Weekly view with per-day totals and the week total
  - Totals by category
  - Daily timeline, with configurable display hours
  - Add records manually, or delete them
  - Export a month of records as CSV
- **System tray**: closing the window keeps RecordDog running in the tray, and the tray icon changes while recording.
- **Auto-start**: optionally launch at login with auto-tracking enabled.

## Platform support

| OS | Status |
| --- | --- |
| Windows | Supported |
| macOS | Supported. Matching on window titles needs the **Screen Recording** permission. |
| Linux | Not tested. Window enumeration is not implemented, so auto-tracking may not work. |

## Development

### Requirements

- [Node.js](https://nodejs.org/) 24
- [pnpm](https://pnpm.io/) 10
- [Rust](https://www.rust-lang.org/) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS

### Commands

```bash
pnpm install          # install dependencies
pnpm tauri dev        # run the app in development mode
pnpm tauri build      # build the installer / app bundle
pnpm test             # run unit tests (Vitest)
pnpm exec tsc --noEmit  # type check
```

Third-party license text is generated into `public/generated/licenses.txt` before `pnpm dev` and `pnpm build`. To add text at the top of the license dialog, edit `src/assets/license-header.txt`.

### Data location

Records are stored in a SQLite database (`record_dog.db`) and options in `settings.json`, both in the OS app data directory:

- macOS: `~/Library/Application Support/com.curiodriven.record-dog`
- Windows: `%APPDATA%\com.curiodriven.record-dog`

Logs can be opened from the Options page.

## Privacy

RecordDog does not send any data off your device. See [PRIVACY_POLICY.md](PRIVACY_POLICY.md) for details.

## Credits

- App icon: based on an icon by TopeconHeroes from [ICOOON MONO](https://icooon-mono.com/13023-%e3%82%b4%e3%83%bc%e3%83%ab%e3%83%87%e3%83%b3%e3%83%ac%e3%83%88%e3%83%aa%e3%83%90%e3%83%bc%e3%81%ae%e3%83%94%e3%82%af%e3%83%882/). The source image for the recording icon is `icon-recording.pdn`; the exported PNGs are in `src-tauri/icons`.
- Timer font: [DSEG](https://www.keshikan.net/fonts.html) by keshikan, licensed under the SIL Open Font License 1.1.
