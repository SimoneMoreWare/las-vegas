# Changelog

## 0.13.1

- The home screen always fits without scrolling, on phones, tablets and computers, upright or on their side
- The table never scrolls either: on small screens everything on it gets a little smaller
- "Bot" everywhere, also on the home screen

## 0.13.0

More from the first evening: the tournament could take too long, and people new to this kind of game did not see how discards and prizes work.

- In a tournament the ante goes up every 3 minutes: 10, 20, 30, 50, 80 and so on. Choose 5 or 8 minutes, or never, when you create the table. It replaces the option to double it every few hands
- Whoever plays for the first time gets a short tour while waiting for the others, in five steps
- It says clearly that you never choose what to discard, and so does tapping one of your cards
- At the end of a guided hand you read who had the highest and the lowest total, and why they won
- "Guide me while I play", in the rules, starts the guide again
- The stand-in for a missing player is now called a bot

## 0.12.0

Changes that came from the first evening with real players.

- No rank appears twice in the middle any more, in every version. It is still an option for whoever wants it
- When a hand is down to two players, betting stops and the cards are turned over. If one of them has a single card left there is one last round of bets
- When only two players still have chips, one last hand with everything in the pot decides the tournament
- Type the figure you want to bet, or use − and +. The slider is still there
- Whoever plays for the first time is guided during the game with friends too, including what check, call, raise and fold mean
- Swipe left and right through the demo on the home screen
- Cards no longer stick out of the table or cover the next player, with any number of players

## 0.11.0

- Nobody can remove another player any more, not even the host
- The computer plays for whoever is missing: after 12 seconds without a connection, or two turns in a row that run out. They take over again as soon as they are back
- Leaving no longer breaks the game: the computer finishes the hand, or the whole tournament. What it wins is not counted for the player who left
- During a tournament the ante is fixed and computer players stay to the end
- One break per hand, and if the host does not deal or resume within 20 seconds anyone can
- Reactions can be turned off, and nobody can send more than five in ten seconds

## 0.10.2

- A removed player now plays the current hand to its end, so the host cannot win a pot by removing someone
- Nobody can win a tournament by removing the last rival, unless they have been away for 5 minutes

## 0.10.1

- A short drop no longer costs the host their role, and whoever made the table gets it back on return
- The maker of the table cannot be removed while away for less than 5 minutes
- A player removed during a hand is shown as leaving, instead of still offering "Remove"

## 0.10.0

- The host can lock the table, so nobody new joins
- The host can change the code: the old one stops working and everyone seated stays, even a phone that was offline

## 0.9.1

- Runs on Node 26, tested on 24 and 26; older versions no longer get security fixes
- The tests fail if anything deprecated is used
- Screen readers say the name of each window

## 0.9.0

- Fonts now come from our own server, so Google no longer sees who visits. A short privacy note is on the home screen
- Security review: browsers are told to load only our own files and not to show the game inside other sites
- Limits on requests and open connections; tables that nobody opens can no longer fill the server
- The key of your seat no longer travels in an address, where server logs could keep it
- New tests play the part of an attacker, and check that hidden cards never leave the server

## 0.8.0

- New home screen: it says what the game is and shows a hand in five steps, with the real cards
- "Try a hand" starts at once, no name needed, and a short guide explains the first hand as you play
- Playing with friends has its own step: name, new table or code. An invitation still opens straight on "Join"

## 0.7.2

- Fixed: on the home screen a car stopped for a moment at the bottom before leaving

## 0.7.1

- Sending the link in a chat shows a picture and a short description

## 0.7.0

- New table option: an ace counts 1 or 11, never both. Off by default
- Launch video in the README

## 0.6.4

- Clearer words in the curiosities: what each percentage means
- Tests also check that the scripts of the page load

## 0.6.3

- Animations start on for everyone; the menu turns them off

## 0.6.2

- Animations can be turned on or off in the menu; without a choice they follow the device setting

## 0.6.1

- Two cars drive along the road on the home screen

## 0.6.0

- Curiosities after a hand: how likely your cards were, your chances card by card, and a playing tip
- Fixed: with 9 players, Pass the Pips sometimes failed to deal
- Tests run on GitHub before each publication

## 0.5.0

- Every screen redesigned, phone first: new look, low to high scale, motion and sounds
- Table options in their own step, and a clear invitation for guests
- Wide layout for computers, with the leaderboard beside the table and keyboard shortcuts

## 0.4.0

- Computer players at online tables, easy or normal

## 0.3.0

- Game versions: Classic, Light, Four cards, Pass the Pips, and custom rules
- Tournament mode: out when your chips run out, last one wins, optional rising ante

## 0.2.0

- Host controls: pause, change the ante, remove a player
- Leaderboard and recent hands

## 0.1.0

- First playable version: online tables with a code, practice against the computer, English and Italian
- Limits on creating and joining tables, reactions, sounds, Home Screen install
