# Luvvy Turbo Rank

Version 1.1.2 removes click through mode, supports Steam vanity profile names, and refreshes public profile names before website export.

A Windows-only, unofficial local ranked ladder and overlay for Dota 2 Turbo.

## Features

- Separate rank and history for multiple Steam accounts
- Bronze IV starting rank with Iron through Challenger ladder
- Manual Win, Loss, Undo, and OpenDota refresh buttons
- Automatic OpenDota Turbo result polling
- Dota 2 process detection through Windows `tasklist`
- Reads Steam's local `loginusers.vdf` only to offer account IDs and display names
- Transparent always-on-top overlay with compact mode
- Steam vanity profile name and URL support
- OpenDota profile name refresh for community exports
- Promotion, demotion, victory, and defeat animations
- Local JSON persistence in Electron's user-data folder
- Original CSS rank badges, no Riot artwork
- Windows startup option

## Run

1. Install Node.js 22 or newer.
2. Double-click `SETUP_AND_RUN.bat`.
3. Add an account using a Dota friend ID, SteamID64, numeric Steam profile URL, or OpenDota profile URL.
4. Dota must expose public match data for automatic results. Manual controls always work.

## Build a Windows executable

Double-click `BUILD_WINDOWS.bat`. The installer and portable executable will be created in `dist`.

## Important limitations

OpenDota can be delayed and cannot guarantee immediate result detection. The app records only the newest unprocessed Turbo match returned by OpenDota. Manual Undo exists for corrections. This app does not inject into Dota, read game memory, automate gameplay, or alter matchmaking.

## Community website

See `WEBSITE_SETUP.md` for the exact GitHub Pages deployment and player publishing steps.
