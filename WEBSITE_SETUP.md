# Ranked website setup

## What is working now

The desktop app now tracks the active season, current and longest win streaks, season match history, peak rank, and previous season summaries. It can export the selected account as a public leaderboard JSON file.

The `website` folder is a complete GitHub Pages site with a leaderboard, season totals, recent community activity, search, and an explanation page. GitHub Actions rebuilds the public leaderboard from every JSON file inside `website/data/players`.

## Publish the website

1. Open the project folder in PowerShell.
2. Run:

       npm run site:build
       git add .
       git commit -m "Add Turbo ranked community website"
       git push

3. On GitHub, open the repository.
4. Open Settings, then Pages.
5. Under Build and deployment, select `GitHub Actions`.
6. Open the Actions tab and wait for `Deploy ranked website` to finish.
7. The site will be available at:

       https://luvvydev.github.io/Dota2-Turbo-Ranked/

## Publish a player profile

1. Open Luvvy Turbo Rank.
2. Select the Steam account.
3. Open Settings.
4. Click `Export leaderboard profile`.
5. Save the file inside:

       website/data/players

6. Run:

       npm run site:build
       git add website/data
       git commit -m "Update Turbo leaderboard"
       git push

The GitHub Action rebuilds and publishes the leaderboard.

## Test locally

Run:

       npm run site:build
       npm run site:serve

Open `http://localhost:8080`.

## Current limitation

GitHub Pages is static hosting. It cannot securely receive uploads, run Steam login callbacks, verify OpenDota matches, or protect the rating calculation. This pass uses exported profile files committed to the repository. It is suitable for testing the community site and a small manually approved ladder.

The next backend pass should replace profile file submissions with a server verified API. The server must calculate authoritative ratings from verified match IDs rather than trusting Electron data.
