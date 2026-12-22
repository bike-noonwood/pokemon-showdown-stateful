Stateful battle log
===================

Showdown's text protocol describes a battle as a stream of changes, and leaves it to the client to rebuild the state from them. This fork adds a stateful log, so a game can hand all battle state to the simulator: each time the battle waits for the players, it emits one `Log` with the complete state before, the complete state after, and the visual events in between.

There is no intermediate state. As far as the API is concerned, each step happens all at once. The events only let a frontend show how the battle got from one state to the other.

Getting Logs
------------

From a `BattleStream`, every Log arrives as a `log` message (`log\n<json>`) after the step's `update`. `getPlayerStreams()` collects them in `streams.logs`.

From a `Battle` directly, `battle.stateLogs` holds every Log so far.

`sim/examples/stateful-random-battle.ts` plays a seeded Gen 2 random battle between two random AIs and writes every Log to a JSON file:

    node build && node dist/sim/examples/stateful-random-battle out.json

The Log
-------

`sim/battle-log.ts`

| Field | What it holds |
| --- | --- |
| `step` | 0, 1, 2... in the battle |
| `turn` | The battle's turn when the step began (0 is the lead switch-ins) |
| `startState` | A `BattleState`, equal to the previous Log's `endState` |
| `endState` | A `BattleState`: the battle now |
| `events` | `BattleEvent[]`: the visual cues from start to end, in order |
| `requestState` | What the battle waits for: `move`, `switch`, `teampreview`, or `''` when it has ended |
| `requests` | Each side's request, as Showdown sends it in `\|request\|`: legal moves, who must switch, trapping |

A turn with no mid-turn choices is one Log. A Baton Pass, U-turn or faint that asks a player for a Pokémon before the turn can finish splits the turn into two Logs with the same `turn`.

BattleState
-----------

`sim/battle-state.ts`. A plain-JSON snapshot of the field, every side and every Pokémon on every team, reserve included. It has exact HP, PP, stats, stat stages, status counters (sleep `time`, Toxic `stage`), volatiles and conditions with their remaining `duration` and counters (Substitute `hp`, Spikes `layers`), items, abilities, types, IVs, EVs and nature.

Each team is listed in the order it was submitted. A Pokémon is identified everywhere by `{side, index}`, where `index` is its place in that order. This never changes, unlike Showdown's `side.pokemon` order, which is reshuffled on every switch.

States are omniscient: both teams are shown in full.

BattleEvent
-----------

`sim/battle-events.ts`. One event per protocol line from `SIM-PROTOCOL.md`. `type` is the message name. Positional arguments carry the protocol's names (`pokemon`, `move`, `target`, `hpStatus`, `details`...). `[from]`, `[of]` and other tags go in `kwargs`, and arguments past the named ones go in `args`.

    { "type": "-damage",
      "pokemon": { "side": "p1", "index": 0, "slot": 0, "name": "Galvantula" },
      "hpStatus": { "hp": 238, "maxhp": 317, "status": "" },
      "kwargs": { "from": "ability: Aftermath",
                  "of": { "side": "p2", "index": 0, "slot": 0, "name": "Shiftry" } } }

A Pokémon in an event has the same `index` as in a `BattleState`. It also keeps the name the protocol showed, which under Illusion is the disguise. HP is exact, even in formats that show percentages. `formatProtocolLine(event)` writes an event back as the identical protocol line.

Additions to Showdown's inputs and protocol
-------------------------------------------

These are small extensions a game needs that Showdown doesn't have.

- **Move PP in teams.** A set may give `ppUps` (0-3 per move slot, default 3) and `pp` (current PP per move slot at the start of the battle, default full, clamped to the max). In the packed format they are two more fields after Tera Type, with values separated by `/`, such as `|,,,,,,0/3/3/3,5/16/24/8`. JSON teams can just set the arrays.
- **Team positions in requests.** Each entry of a request's `side.pokemon` has `teamIndex`, the same `index` as in a `BattleState`. The list itself is still in Showdown's current order, which is the order `switch N` and `team` choices use, so N is the entry's place in that list plus one.
- **End-of-turn marker.** A `residual` event (protocol line `|residual|`) marks where the end-of-turn phase begins: weather, Leftovers, Future Sight and the like follow it, and `upkeep` ends it. In Gen 1-2, poison, burn and Leech Seed damage happen right after the Pokémon's own move instead, so they come before `residual`.

Guarantees
----------

The tests in `test/sim/misc/battle-log.js` check these on every Log of seeded random battles:

1. Each Log's `startState` equals the previous Log's `endState`.
2. The latest Log's `endState` equals the battle as it stands, and its `requests` equal what Showdown sends.
3. Every visible change between the two states is shown by an event: HP, fainting, status, held item, stat stages, switches, weather and side conditions. There are two exceptions, which the games also keep silent: Regenerator healing on switching out, and Gen 1-2 bad poison turning to regular poison on switching out.
