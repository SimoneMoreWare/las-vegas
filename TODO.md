# Future work

Chips stay pretend in everything below. Each section is in priority order.

## First
- [ ] Try the game on real phones (iPhone and Android), including locked screens and switching between Wi-Fi and mobile data
- [ ] Try a whole evening on the chosen host with 5 or more players
- [x] Rate-limit table creation and joining per IP address (codes are only 4 letters)

## At the table
- [x] Host can remove a player, pause, and change the ante between hands
- [x] Evening leaderboard: won or lost net of rebuys, number of Las Vegas
- [x] History of recent hands
- [x] Quick reactions and sounds, with an off switch
- [x] Add computer players to an online table when few people are around
- [x] Tournament mode: rising ante, no rebuys, last one standing wins
- [x] Full visual redesign, phone first, with a wide layout and keys for computers
- [x] Curiosities after a hand: odds and strategy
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

## Hosting
- [ ] Docker container, published on GitHub Packages: only if the game moves to a host that needs one.
  Render runs it directly, so today it would add a build step and no benefit

## Not without a lawyer
- Chips that are bought, sold or exchanged for money or prizes: this can become gambling,
  which in Italy requires an ADM licence.
