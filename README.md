# Orbit PS2

Orbit PS2 is a fullscreen launcher for an existing PCSX2 installation. Browse your games from the couch, pick a favorite and launch straight into the PS2 boot sequence. The app uses Electron, React, TypeScript and Vite.

![Orbit PS2 game library](preview.jpg)

## Windows release

Download **Orbit-PS2-v1.0.0-Windows-x64.zip** from the Releases section. Extract the entire ZIP to a writable folder, open the extracted folder and run **Orbit PS2.exe**. Keep the executable and its companion files together. The portable app is unsigned.

## Build from source

Use Node.js 22.12 or newer with npm. From the repository root, run the following commands.

```sh
npm ci
npm test
npm start
```

The first start may download Electron. Windows and Linux are supported in the source. On Linux, select a native PCSX2 executable or executable AppImage. Flatpak commands are unsupported. This release was built on Windows x64.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Open a development server for the browser preview |
| `npm run build` | Type-check and create the browser preview in `dist/` |
| `npm run test:shop` | Run the Electron Shop test after building |
| `npm run package` | Package a portable Windows executable or Linux AppImage on the corresponding host |

The browser preview uses a sample library. Launch the desktop app to scan folders, start PCSX2 or manage downloads.

## Setup

Complete PCSX2 setup with your own BIOS, memory cards and controller. In Orbit, open **Settings → PCSX2 executable** and select the emulator. Choose **Games folder** and select the directory containing your extracted disc images. Orbit scans subfolders on startup. Use **Rescan library** to detect changes while the launcher is open.

Orbit reads ISO serials and consults PCSX2’s GameIndex.yaml when available. Other supported extensions include CHD, CSO, ZSO, BIN, MDF and GZ. Use descriptive filenames for compressed games. The matching process runs locally. The app requests images by ID from [LaunchBox](https://gamesdb.launchbox-app.com/) and caches them locally. Missing artwork falls back to the title or cover. Settings → Background lets you switch between featured artwork, catalog backgrounds and your own wallpaper.

## Shop

![Orbit PS2 Shop](shop-preview.jpg)

Open **Shop**, search the local PS2 index by name or alias, and choose a game. **Download** searches [ROMsFun](https://romsfun.com/roms/playstation-2/) for that title. Exact PS2 matches advance to the available editions. Select the region and format, then complete any prompts on the provider’s page. **ROMsFun** opens the live catalog or searches for the current query. The local index includes games that might not be available from the provider. Only download games you have permission to use.

The desktop app saves one transfer at a time in the folder set under **Settings → Games folder**. You can also choose **Use direct link** and supply an HTTPS file URL. The progress panel shows speed and bytes transferred, plus a percentage when the server provides the size. You can leave Shop while the transfer runs. Keep Orbit open until it finishes. Cancel stops the transfer. Existing files are preserved.

Orbit checks downloaded images and automatically refreshes the library. Single-image ZIP files are extracted automatically. Single-image 7z extraction uses Windows' built-in bsdtar or /usr/bin/bsdtar on Linux. Some archives, including RAR and multi-image ZIPs, need manual extraction and a rescan. Downloads and unpacked images have a 12 GiB limit each. Allow room for both the temporary download and the extracted game.

The browser preview opens ROMsFun separately. Saving to the configured library, the in-app edition list and automatic extraction require the desktop app. Run `npm run build` and `npm run test:shop` to test the desktop flow with synthetic files.

## Controls

| Action | Controller | Keyboard |
| --- | --- | --- |
| Move | D-pad or left stick | Arrow keys |
| Select or play | Cross | Enter |
| Back | Circle | Esc |
| Game options | Options or Square | O |
| Pause in PCSX2 | PS button on the first SDL controller when enabled | Esc or F10 in Orbit’s Windows profile |
| Fullscreen | Settings | F11 |

Use the native pause menu to resume or shut down the game. Save before shutting down. If a quick Esc tap also dismisses the menu, press F10. Orbit adds this shortcut to its Windows profile when PS button support is enabled and F10 is unassigned.

Full boot uses PCSX2's [command-line options](https://pcsx2.net/docs/advanced/cli/) with `-nogui -fullscreen -slowboot`. If the BIOS needs setup, opens its disc browser, or doesn't recognize a disc, verify the disc and firmware in PCSX2. Turning off Full PS2 boot sequence in Orbit uses fast boot.

## Portable Windows profile

For Windows installs with portable.txt and a configured PCSX2.ini, Orbit prepares a separate local runtime and settings file in its user data folder on launch. It reads the existing controller settings and resolves the original memory card and save paths. Keep PCSX2 closed before playing. The two programs share saves. The profile is refreshed on launch, so make lasting emulator configuration changes in your original PCSX2 installation. Orbit uses the original game settings directory as the source for per-game configuration.

For recognized US, European and Japanese ISO serials, full boot looks for a matching local 4 MiB BIOS in the configured BIOS directory. If no match is found, it keeps the original selection. The PS button opens the PCSX2 pause menu by default in this profile. Settings → PS Button can switch back to the original bindings.

For other installations, the app uses your existing PCSX2 BIOS selection and settings. Close the emulator and choose Settings → PS Button to enable the binding. Verify the displayed PCSX2.ini location. The app backs it up beside the original before editing. To undo, close the emulator and restore the timestamped .bak file. If Steam or a system overlay captures Guide, release that binding or use Esc. SDL must be enabled.

## Artwork

The sample covers, Shop artwork, logos, game metadata and catalog backgrounds come from the [LaunchBox Games Database](https://gamesdb.launchbox-app.com/Metadata.zip). Artwork belongs to its respective owners. The alternate Midnight Club wallpaper is AI-generated. No association with Sony, PCSX2 or LaunchBox is implied.

To refresh the metadata index, put the LaunchBox Metadata.zip in the project root, create a .work directory, and run `node scripts/index.mjs`. Rebuild the app afterward.


See [Third-party notices](THIRD_PARTY_NOTICES.txt) for bundled dependency licenses and artwork attribution.
