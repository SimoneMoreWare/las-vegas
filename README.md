<div align="center">

# Las Vegas

**Highest hand, lowest hand, or no cards left at all.**<br>
A card game for 2 to 10 friends on their phones, in English and Italian. Pretend chips, no payments.

### [▶ Play now](https://las-vegas-tz3u.onrender.com)

Free, nothing to install. After a quiet spell the first visit can take up to a minute.

[![Tests](https://github.com/SimoneMoreWare/las-vegas/actions/workflows/test.yml/badge.svg)](https://github.com/SimoneMoreWare/las-vegas/actions/workflows/test.yml)
[![Release](https://img.shields.io/github/v/release/SimoneMoreWare/las-vegas?color=f5b82e)](https://github.com/SimoneMoreWare/las-vegas/releases)
[![License](https://img.shields.io/badge/license-AGPL--3.0-f4505f)](LICENSE)

<a href="docs/video-en.mp4"><img src="docs/video.webp" width="300" alt="Launch video: cards, chips and a Las Vegas sign at sunset"></a>

Watch it with music: [English](docs/video-en.mp4) · [Italiano](docs/video-it.mp4)

</div>

## How to play

1. Everyone pays an ante and gets **3 cards**. Five more lie face down in the middle, all of different ranks.
2. Bet, then turn over one card. Repeat until all five are face up: 6 rounds of betting.
3. If a card in your hand has the **same rank** as the one turned over, you lose it. The game does it for you.
4. At the end the **highest** and the **lowest** totals take half the pot each.
5. No cards left? That is a **Las Vegas**: the hand stops and you take it all.

Face cards count 10. An ace counts 1 for the low and 11 for the high, so one player can win both.
Ties split their half. After an all-in you only win up to what you put in.

**Two players left in a hand**, because the others folded: no more betting, the remaining cards are turned over.
If one of the two has a single card left, and so is close to a Las Vegas, there is one last round of bets.

**Two players left with chips**, because the others are out: they play the final, one last hand. The game puts all their
chips in the pot and turns the cards over. Whoever takes the whole pot wins the tournament. If it is split, whoever had more chips wins.

## Screenshots

<table align="center">
  <tr>
    <td align="center"><img src="docs/home.webp" width="300" alt="Home page showing a hand in five steps"><br>The home page shows how a hand works</td>
    <td align="center"><img src="docs/turn.webp" width="300" alt="A hand in progress, two cards face up"><br>Your turn: the 8 matched, so it is gone</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/split.webp" width="300" alt="End of a hand, the pot is split"><br>High and low split the pot</td>
    <td align="center"><img src="docs/vegas.webp" width="300" alt="Las Vegas celebration with confetti"><br>No cards left: Las Vegas!</td>
  </tr>
</table>

## Versions

| Version | What changes |
|---|---|
| **Classic** | The rules above |
| **Light** | 4 cards in the middle, 2 already face up: only 3 rounds of betting |
| **Four cards** | 4 cards each |
| **Pass the Pips** | 5 cards each, one passed to each neighbour before betting |

You can also set every rule yourself when you create a table:

- any face card discards any other
- the same rank can appear more than once in the middle
- high and low go to different players
- an ace counts 1 or 11, never both
- bets limited to the pot, or to one ante at a time
- without chips you are out and the last one left wins, or you can get more
- in a tournament the ante goes up every 3, 5 or 8 minutes, or never

The host can add computer players, easy or normal, lock the table or change its code, but cannot remove people.
If someone goes missing or leaves, a bot plays for them.

## Thanks

To the first beta testers, who played a whole evening and said what did not work: **Matteo**, **Gigi**, **Alessandro** and **LUCIAELENA**.
Versions 0.12.0 and 0.13.0 come from them.

## For developers

One Node process, no dependencies. Needs Node 24 or later:

    node server.js    # prints the address to open from phones on the same Wi-Fi
    npm test

**[How it works](docs/how-it-works.md)**: architecture, main choices, how the computer plays, security and limits.

<details>
<summary><b>Host it</b></summary>

On render.com choose New > Blueprint and select this repository: `render.yaml` holds the configuration.
Any host that keeps one Node process running works; put its address in the `og:` lines of `public/index.html`.
Use a single instance: tables live in memory and are lost when the server restarts.

Table creation and joining are limited per address. Behind a proxy, set `CLIENT_IP_HEADER` to the header
the proxy fills with the visitor's address (`cf-connecting-ip` on Render, already in `render.yaml`);
otherwise every visitor looks like the same one.

</details>

<details>
<summary><b>Code</b></summary>

- `public/engine.js`: rules, odds and practice opponent, shared by server and browser
- `server.js`: tables, turns, timers
- `public/index.html`: the page and its drawings (suits, face cards, sign)
- `public/style.css`: the look; colours and fonts are at the top
- `public/app.js`: drawing the table, motion, sounds, connections
- `public/text.js`: all the wording, one block per language

</details>

<details>
<summary><b>Design</b></summary>

A desert motel at dusk. Yellow always means high and pink always means low. On phones everything you touch is in
the lower half and the table fits without scrolling. Motion only shows what changed and can be
turned off in the menu. On computers: F fold, C check or call, R bet or raise, Enter confirm, Esc back, N next hand.

</details>

<details>
<summary><b>Publish a version</b></summary>

1. Work on a `release-X.Y.Z` branch: set the version in `package.json` and describe it in `CHANGELOG.md`.
2. Merge into `main`. GitHub runs the tests and Render publishes only if they pass. The server restarts, so open tables close.
3. GitHub also adds the tag and the release for every version in the changelog that does not have them yet.
   If that fails, start it again from Actions > Release > Run workflow.

</details>

Ideas and known gaps are in the [issues](https://github.com/SimoneMoreWare/las-vegas/issues), past changes in the [changelog](CHANGELOG.md).

## License

Copyright (C) 2027 Simone Candido. [GNU Affero General Public License v3.0](LICENSE): you can use, study and change
the game, but if you share it or put a changed version online you must publish its source under the same license.
