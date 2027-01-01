# Future work

Chips stay pretend in everything below. Each section is in priority order.

## First
- [ ] Try the game on real phones (iPhone and Android), including locked screens and switching between Wi-Fi and mobile data
- [ ] Try a whole evening on the chosen host with 5 or more players
- [x] Rate-limit table creation and joining per IP address (codes are only 4 letters)

## Variants (chosen by whoever creates the table)
- [ ] Four cards each instead of three
- [ ] Number of cards in the middle
- [ ] No betting before the first card (5 rounds instead of 6)
- [ ] Any face card removes any face card, which makes Las Vegas far more frequent
- [ ] High and low must go to two different players
- [ ] Bet limits: fixed, pot or none (none today)
- [ ] "Pass the Pips": pass a card to each neighbour before betting
- [ ] Show the table's rules before joining, and adapt the instructions to the variant

`HAND` and `BOARD` are constants in `public/engine.js`; move them into the `Game` options together with
the discard rule. More cards each lowers the maximum number of players (52 cards).

## At the table
- [ ] Host can remove a player, pause, and change the ante between hands
- [ ] Evening leaderboard: won or lost net of rebuys, number of Las Vegas
- [ ] History of recent hands
- [x] Quick reactions and sounds, with an off switch
- [ ] Add computer players to an online table when few people are around
- [ ] Tournament mode: rising ante, no rebuys, last one standing wins
- [ ] Spectator mode
- [x] Install to the Home Screen (manifest and icon)
- [ ] More languages

## Accounts and saved chips
Needs a database: everything is in memory today and is lost on restart. This takes a monthly budget,
or at least an external database; Render's free plan alone is not enough.

- [ ] Choose an always-on host and a database with backups, and estimate costs
- [ ] Save tables, so a game survives a restart
- [ ] Sign in with an email link or Google (no passwords to look after), keeping guest play
- [ ] Chip balance per account, with a ledger of every movement and transactional updates
- [ ] Balance rules: starting chips, daily top-up, what happens when someone drops mid-hand
- [ ] Personal statistics, friends, recurring private tables
- [ ] Privacy: notice, account and data deletion

## Not without a lawyer
- Chips that are bought, sold or exchanged for money or prizes: this can become gambling,
  which in Italy requires an ADM licence.
