# Penalty Game

## Run locally

Install the project dependencies and start Vite:

```bash
npm install
npm run dev
```

## Gameplay

- There are two equal target zones: left and right.
- Select a multiplier in the strip above the goal.
- Press **Ставка** to place a single bet.
- Choose the shot direction by clicking the left/right half of the goal or by using the **Влево** / **Вправо** buttons below the game.
- The result is resolved by the local mock API in `src/api/penaltyApi.js`.
- The API response controls the keeper-glove movement, net impact and payout.
- Team flags and series mode have been removed.

## Local mock API

- `getPenaltyConfig()` simulates `GET /api/penalty/config` and returns a dynamic list of `{ index, value }` multipliers plus two target zones. The UI renders the list exactly as returned by the API.
- `resolvePenaltyAttempt()` simulates `POST /api/penalty/attempt`; it receives the selected `multiplierIndex`, resolves its value from the mock config, and returns `win` / `lose`, keeper direction, applied multiplier, payout, attempt ID and timestamp.
- This is a local mock and does not contact a real server. Replace it with a backend endpoint before using real balances or real-money stakes.

## Assets

- Goalkeeper gloves: `src/assets/keeper-gloves.png`.
- 3D models: `public/models/`.
