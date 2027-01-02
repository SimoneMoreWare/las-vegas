# How it works

The technical side of Las Vegas, from the short version to the details, with the reasons behind each choice.

## In 30 seconds

Las Vegas is a real-time multiplayer card game for 2 to 10 players in the browser. One Node.js process, with no
dependencies, owns every table: it shuffles, checks each move and runs the timers. Players send moves with normal
HTTP requests and get the new state at once through Server-Sent Events. The rules live in a single file that runs on
both the server and the page, so you can also play against the computer without the server taking part in the hand.

## The pieces

| File | What it does |
|---|---|
| `public/engine.js` | The rules: cards, betting, side pots, who wins, computer players, odds. No network, no page |
| `server.js` | Tables, seats, timers, limits, and serving the files |
| `public/app.js` | Draws the table, animations, sounds, connection |
| `public/text.js` | All the wording, in English and Italian |
| `public/index.html`, `public/style.css` | The page, its drawings and the look |

There is no framework, no build step and no database.

## What happens when you tap "Call"

```mermaid
sequenceDiagram
    participant A as Your phone
    participant S as Server
    participant B as Other phones
    A->>S: POST /api/act (code, token, turn number, "call")
    S->>S: Is this seat real? Is it this turn? Is the move legal?
    S->>S: The engine updates the hand, the next timer starts
    S-->>A: new state, seen from your seat
    S-->>B: new state, seen from each one's seat
```

1. The page sends the move. It never decides anything: it only asks.
2. The server finds the seat from its secret token and checks the **turn number**. If you tap twice, or your move
   arrives late, the number no longer matches and the move is refused instead of counting for the next turn.
3. The engine checks the rules and changes the state.
4. Every player gets the whole table again, but **their own version of it**.

## The hand as a state machine

A hand is always in exactly one phase, and each move is only valid in some of them.

```mermaid
stateDiagram-v2
    [*] --> lobby
    lobby --> pass: deal (Pass the Pips)
    lobby --> bet: deal
    pass --> bet: everyone has passed
    bet --> reveal: betting is over
    reveal --> bet: one card turned over
    bet --> end: last card done, or all others fold
    reveal --> reveal: two players left, no more betting
    reveal --> end: someone has no cards left
    end --> bet: next hand
```

If nobody is able to bet any more, for example after an all-in, the remaining cards are turned over one after the other.

## Main choices, and why

**The server decides everything.** The deck and the shuffle are on the server. Each player receives a view where
other people's cards and face-down cards are `null`. Opening the browser tools shows nothing useful, because the
hidden cards were never sent. (Against the computer the whole game runs in your own browser, so there this does not apply.)

**Server-Sent Events, not WebSocket.** SSE is a normal HTTP response that stays open, and the server writes to it
whenever something changes. It only goes one way, which is fine here: players act every few seconds, so a normal
POST is enough for moves. In return there is no library, and it is simpler than a WebSocket. A WebSocket would make
sense for an action game with many messages per second in both directions.

**The full state, not the changes.** After every move the whole view is sent. It is a little more data, but small,
and it makes reconnecting trivial: whoever comes back gets the current table and is up to date. Nothing can go out
of step.

**One rules engine for server and page.** The same `engine.js` is loaded by Node and by the browser. Online, the
server uses it to decide; against the computer, the page uses it directly. The rules are written and tested once.

**No dependencies.** Node already has an HTTP server, random numbers and a test runner. Nothing to update, no
third-party package to trust, and it starts right away.

**Tables in memory.** A game lasts an evening, so there is no database. The price: a restart closes the open tables,
and only one copy of the server can run.

## Interesting problems

**Side pots.** With an all-in you can only win up to what you put in. At the end the pot is cut into layers, one for
each different amount that the players still in have paid. Each layer is won only among those who reached it.
Example: A is all-in with 100, B and C put in 300 each. The main pot is 300, for everybody; the side pot is 400, only
for B and C. If nobody matched the last part of a bet, it goes back. Chips are whole numbers, and odd ones are handed
out one by one, so none appear or vanish.

**Dropped connections.** Phones lock and change network. The seat belongs to a random token saved on the phone, not
to the connection, so the page can open a new stream and take the same seat. Turns last 45 seconds.
When time is up the server checks if that is free, otherwise it folds.

**The computer stands in.** After 12 seconds without a connection, or two turns in a row that run out, the server plays
that seat with the normal computer player, which sees only what the seat itself could see. Reconnecting, or pressing
"I am back", gives the seat back at once. Whoever leaves for good is replaced until the hand ends, or until the
tournament ends. Their result is closed when they leave, with the chips already bet counted as lost: what the computer
wins or loses afterwards is scored apart, so the scores still add up to zero. Without a tournament, a seat is freed
after 10 minutes away.

**Two players left.** With two hands the high and the low usually go one each: in a simulation of 60,000 deals, 86% ended
with a split pot or a tie, so betting mostly moved chips back and forth. Inside a hand that started with more players, betting
therefore stops at two, except for one round when someone holds a single card. In a tournament the last two play one
final hand with everything in the pot. A table of only two people from the start plays with normal bets.

**The ante goes up with time.** In a tournament it follows 1, 2, 3, 5, 8, 12, 20 times the starting one, a step every
3 minutes and never more than one step per hand. In a simulation with five cautious players at the pace of real people, half of
the tournaments ended within 32 minutes, against 73 with a fixed increase every 5 minutes and over 2 hours with none. A fixed
increase counts for less and less, just when the game should be closing. Breaks do not count as time.

**An ace worth 1 or 11, but not both** (table option). Whoever would win high and low with the same ace must give up
one. The engine tries both values and keeps the one that pays that player more. An ace keeps one value across all
side pots, and a choice can change who else wins, so it repeats until nobody wins both ways with an ace.

**Fair shuffling.** Fisher-Yates, which makes every order equally likely, with random numbers from `crypto` and not
from `Math.random`, which can be predicted.

## How the computer plays

Before each move it runs a **Monte Carlo simulation**:

1. It takes only what a real player would see: its own cards and the ones face up.
2. It deals the unknown cards at random **250 times**, plays each hand to the end, and counts the average share of the
   pot it would win.
3. It compares that share with the price. Calling 20 to win a pot that becomes 100 needs more than 20%. This is known
   as *pot odds*.
4. Clearly better than average: it sometimes raises. Worth the price: it calls. Otherwise it folds.

Now and then it raises with nothing, so it is not predictable. The easy level adds an error to its estimate, rarely
raises and calls too often. It assumes that opponents hold random cards: it does not read their bets.

The odds shown after a hand use the same idea with 3,000 deals. The chance of a Las Vegas is not simulated but
counted exactly, going through every combination of ranks still to come and remembering the ones already solved
(recursion with *memoization*).

## Security

- **Seats**: 24 random bytes per seat. The 4-letter code only lets you join.
- **Guessing codes**: after 20 wrong codes in 10 minutes an address is stopped. Creating and joining are limited too.
- **No hints**: a wrong token gets the same answer whether or not the table exists.
- **Input**: requests over 2,000 characters are refused, rules and bets are checked again on the server, and names are
  escaped before they are shown, so a name cannot inject code into other people's page (XSS).
- **Files**: the server only serves a fixed list, so asking for `../` leads nowhere.
- **Uninvited players**: the host can lock the table or change its code. Seats are recognised by their own key, so a
  phone that was offline during the change still comes back.
- **Who is the host**: whoever made the table. Every host command is checked against the seat's key. If the host is away
  for 30 seconds the first connected player takes over, and the maker gets the role back on return.
- **The host has no power over people**: there is no command to remove a person, so it cannot be abused, for example
  against whoever is winning. In a tournament the ante cannot be changed and computer players cannot be removed either.
  Breaks are limited to one per hand, and after 20 seconds without the host anyone can deal or resume.
- **Reactions**: a fixed set, no free text, five in ten seconds at most, and each player can hide them.
- **Browser rules**: a Content-Security-Policy lets the page load only our own files, so even an injected script would not
  run. Other sites cannot show the game in a frame or create tables through a visitor's browser.
- **Flooding**: per address, 300 requests in 10 seconds and 60 open streams; per seat, 4 streams. A phone that stops
  reading is cut off. A table nobody opens is deleted after 2 minutes, or sooner if the server is full.
- **Visitor address**: it comes from a header set by Cloudflare, which refuses requests that bring their own.
- **Privacy**: no outside fonts, scripts or statistics.
- **Not prevented**: two friends telling each other their cards, or one person taking two seats. A large attack from many addresses is left to the host.

## Tests

`npm test` runs all of them in a few seconds, with Node's own test runner. Besides the normal examples there are:

- **Property tests**: 3,000 random hands, and more with random rules. After each one the chips must add up and no card
  may be lost. They find cases nobody would think of writing by hand.
- **Security tests**: hostile input on every route, flooding, and a check of every view sent in random hands for cards
  that player should not see.
- **Server tests**: a real server is started and used through HTTP: limits, host powers, a whole tournament.

## From commit to live

1. A push to `main` starts the tests on GitHub Actions, along with CodeQL, which looks for security problems.
2. Render publishes the new version only if the checks pass.
3. If the changelog has a new version, another workflow creates the tag and the release.

## Limits, and what would come next

| Limit | What it would take |
|---|---|
| A restart closes the tables | Save the state to a database or to Redis after each move, and load it at start |
| One server only | Shared state, plus sending each table's players to the same copy |
| The first visit can be slow | The free host sleeps when unused; a paid one does not |
| No accounts | A database, logins, and the privacy duties that come with them |
| The computer does not read bets | Give opponents likelier hands depending on how they bet |

## Questions you may get

**How do you stop cheating?** The server holds the deck and checks every move; hidden cards are never sent.

**Why not React?** One screen, redrawn from one state object. `render(state)` does what React would do, without a
build step. With many screens or more people on the code, a framework would be worth it.

**Why not WebSocket?** Only the server needs to push. See above.

**What if two moves arrive together?** Node runs one piece of JavaScript at a time, so each move is applied completely
before the next. The second one then has an old turn number and is refused.

**How many players can it hold?** At most 500 tables, by choice. It has not been load tested, so there is no honest
number for what the free host can take.

**What was the hardest part?** Side pots mixed with a high and a low winner, and then the single-value ace on top.
The random tests are what make it possible to change that code without fear.

## Words worth knowing

- **SSE**: a response that never ends, used by the server to push messages
- **Authoritative server**: the server holds the truth, the clients only ask and show
- **State machine**: a fixed set of phases and allowed steps between them
- **Monte Carlo**: estimating by trying many random cases
- **Memoization**: remembering results already worked out
- **Rate limiting**: a maximum number of requests per address in a period
- **CI/CD**: every change is tested, and published, automatically
