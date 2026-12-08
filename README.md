# S.T.O.N.I. — Sudbina Te Odabrala, Nema Izgovora

Wheel draws + stats for office foosball (2v2, 4 teams, winners vs winners / losers vs losers).
Pure Python standard library, no installs.

## Run
Double-click `start.bat` (or `python server.py [port]`, default port 8765).
It prints the LAN address, e.g. `http://192.168.1.23:8765`. Open that on your phone (same Wi-Fi)
and use "Add to Home screen" to get an app icon.

## Accounts
- **First start:** the server window shows `Admin setup code: 123456`. Open the app, expand
  "First-time setup", enter your player name, that code and a password. You are now the admin.
- **Admin tab:** add players, tap a name to set/reset their password (a random one is suggested),
  make someone admin, remove a login. Hand each player their password; they can change it under **Me**.
- **Locked out?** Run `python server.py setup` — it prints a fresh setup code that lets you
  reclaim admin with a new password.
- Admin-only: managing players and deleting finished rounds. Everyone logged in can spin,
  lock teams, enter results and customize their own card.

- **Games that don't count:** on the result screen an admin can mark a game "doesn't count" (not played,
  no-show). It moves no Elo and gives no win or loss; a team whose deciding game doesn't count gets no place
  for that round. For a finished round: History → open the round → Edit result.
- **Missing game (admin):** a round that was played but never saved (e.g. the app went down mid-game) can be
  added afterwards: History → ✍️ Add past game (or Admin → Add past game). Pick when it was really played,
  the 4 teams, who sat out and the winners. It's slotted into the history at that time, so Elo, streaks and
  titles are worked out as if it had been saved then. It shows a ✍️ in the history; edit or delete it like any round.
- **Enter teams by hand (admin):** Play → ✍️ Enter teams by hand skips the wheel and starts a round now with
  teams you type in, e.g. the app died mid-tournament after the draw. Anyone ticked under "Who's playing?" who
  isn't in a team is marked as sat out. Then enter the result as usual.

## Forced roles (attack / defense)
Turn on **⚔️🛡️ Forced roles** on the Play screen before spinning: teams are drawn exactly the same way, and in each
team the first pick attacks (⚔️) and the second defends (🛡️) for the whole round. The roles show on the draw, the
result screen and in the history.
- **Role Elo (on the side):** every player also has an Attack and a Defense Elo (start 1500). Only games from
  forced-roles rounds count. A team's strength = average of its attacker's Attack and its defender's Defense Elo;
  then the usual Elo formula (K 40 for the first 10 games in that role, then 24) moves each player's rating for the
  role they played.
- **The main Elo is unchanged** and still counts every game (forced roles or not); it's what the win odds, titles
  and rankings use. See the role Elo under Stats → Players → ⚔️ Attack / 🛡️ Defense, on a player's sheet (Roles),
  and per round in History (Role ±).
- The admin forms (enter teams by hand, add past game) have the same switch: first player of a team = attack.

## Stats
- **Facts:** records (biggest upset, droughts, iron man, best day…), calendar (round length, busiest day, workday streak),
  luck & odds (how often Elo picks the winner, who beats their odds) and forced-roles facts. All worked out from saved rounds.
- **Today:** a recap of one play day: player of the day, Elo won/lost per player, upset/duo/spoon of the day and the
  day's rounds. ◀ ▶ browses earlier days.
- **Compare:** two players side by side, their record against each other and as teammates, and both Elo lines on one chart.
  Also reachable from a player's sheet ("⚖️ Compare with me").
- **Player sheet** (tap a player): Elo by day, best/toughest teammate, favourite opponent and nemesis, record per game
  (first game / winners' game / losers' game, as favourite / underdog) and their latest rounds from their side, with a
  link to all of them in History.

## Cards & badges
Each player customizes their card under **Me**: border style/colors/width, shape, background
(presets or an uploaded photo), name font, emoji and tagline. Badges are earned automatically
from results; pick up to 3 to show. Gold and Inferno borders unlock with the Champion and Hat-trick badges.
Where lots of cards share a screen (Play, the draw, the result) they keep their look but stand still, and on Play
they take turns animating (plus the one you tap or point at). A dozen animated cards at once made the app lag.

## If the phone can't connect
1. When Windows asks to allow Python on the network, allow it.
2. Or add a firewall rule once (admin PowerShell):
   `netsh advfirewall firewall add rule name="STONI" dir=in action=allow protocol=TCP localport=8765`
3. Some company Wi-Fi networks block device-to-device traffic (client isolation). If so, ask IT, or run it on a machine on the wired LAN.

## If the app "crashes"
Look at `server.log` (next to `server.py`). It keeps every save (who did what), every server error with
the full traceback, and JavaScript errors reported by phones. Send it along when asking for help.
- If another program holds `data.json` for a moment (antivirus scan, backup, an editor) the server retries
  for ~3 s; if it still can't save it says "Couldn't save just now - please try again" and undoes the change,
  so nothing is half-saved. Avoid opening `data.json` while people are playing.
- Restarting the server is safe: everything that was confirmed on a phone is already in `data.json`,
  and phones stay logged in.

## Data
Everything lives in `data.json` (previous version kept in `data.bak.json`), photos in `uploads/`.
Back both up if you care about history. Passwords are stored hashed (PBKDF2), never in plain text.
Note: it's plain HTTP on the local network, so this keeps colleagues out of each other's accounts —
it isn't bank-grade security. Don't reuse an important password here.
