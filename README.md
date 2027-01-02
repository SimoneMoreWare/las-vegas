# Las Vegas

[![Tests](https://github.com/SimoneMoreWare/las-vegas/actions/workflows/test.yml/badge.svg)](https://github.com/SimoneMoreWare/las-vegas/actions/workflows/test.yml)

Multiplayer card game for phones, 2 to 10 players, in English and Italian. Pretend chips, no payments.

**Play: https://las-vegas-tz3u.onrender.com** (after a quiet spell the free host takes up to a minute to wake up)

![Home, table and Las Vegas on a phone](docs/phone.png)

[<img src="docs/video.jpg" width="240" alt="Watch the launch video">](docs/video-en.mp4)

Launch video, 24 seconds: [English](docs/video-en.mp4), [Italian](docs/video-it.mp4)

## Run

Needs Node 18 or later, nothing to install:

    node server.js

The terminal prints the address to open from phones on the same Wi-Fi.

## Host it

On render.com choose New > Blueprint and select this repository: `render.yaml` holds the configuration.
Any host that keeps one Node process running works; put its address in the `og:` lines of `public/index.html`. Use a single instance: tables live in memory
and are lost when the server restarts.

Table creation and joining are limited per address. Behind a proxy, set `CLIENT_IP_HEADER` to the header
the proxy fills with the visitor's address (`cf-connecting-ip` on Render, already in `render.yaml`);
otherwise every visitor looks like the same one.

## Rules

- French deck without jokers, an ante, 3 cards each, 5 face down in the middle.
- Betting before the first card is turned over and after each one (6 rounds). Check, call, raise, fold.
- Cards in hand with the same rank as the card turned over are discarded automatically.
- Face cards count 10; an ace counts 1 for the low and 11 for the high. One player can win both.
- High and low take half the pot each; ties split that half.
- A player with no cards left makes Las Vegas: the hand ends and they take every pot they are in.
- All-in uses side pots: you only win up to what you put in.

## Versions

Chosen when creating a table, or when practising. Every option can also be set on its own.

- Classic: the rules above
- Light: 4 cards in the middle, 2 already face up, so only 3 betting rounds
- Four cards: 4 cards each
- Pass the Pips: 5 cards each, one passed to each neighbour before betting, no repeated rank in the middle

Other options: any face card discards any other, high and low to different players, an ace that counts 1 or 11 but never both, bet limits (pot, or one
ante at a time), and what happens without chips: out (last one left wins, with an optional rising ante) or rebuy.

The host can add computer players (easy or normal) at any time from the table controls.

## Code

- `public/engine.js`: rules, odds and practice opponent, shared by server and browser
- `server.js`: tables, turns, timers
- `public/index.html`: the page and its drawings (suits, face cards, sign)
- `public/style.css`: the look; colours and fonts are at the top
- `public/app.js`: drawing the table, motion, sounds, connections
- `public/text.js`: all the wording, one block per language

## Design

A desert motel at dusk. Yellow always means high and pink always means low. On phones everything you touch is in
the lower half and the table fits without scrolling. Motion only shows what changed and can be
turned off in the menu. On computers: F fold, C check or call, R bet or raise, Enter confirm, Esc back, N next hand.

## Test

    npm test

## Publish a version

1. Work on a `release-X.Y.Z` branch: set the version in `package.json` and describe it in `CHANGELOG.md`.
2. Merge into `main`. GitHub runs the tests and Render publishes only if they pass. The server restarts, so open tables close.
3. GitHub also adds the tag and the release for every version in the changelog that does not have them yet.
   If that fails, start it again from Actions > Release > Run workflow.

## License

Copyright (C) 2027 Simone Candido. [GNU Affero General Public License v3.0](LICENSE): you can use, study and change
the game, but if you share it or put a changed version online you must publish its source under the same license.
