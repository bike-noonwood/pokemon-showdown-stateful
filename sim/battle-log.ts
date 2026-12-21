/**
 * Battle Log
 * Pokemon Showdown - http://pokemonshowdown.com/
 *
 * The stateful battle log: one `Log` each time the battle stops to wait for
 * the players (a "decision point"), and one when it ends.
 *
 * A Log holds the complete state when the previous decision point was
 * reached, the complete state now, and the visual events in between. From the
 * API's point of view the step happened all at once; the events only let a
 * frontend show how the battle got from one state to the other. There is no
 * intermediate state.
 *
 * A turn with no mid-turn choices is exactly one Log. A turn where a player
 * must choose a Pokemon to send in before it can finish (a faint, U-turn,
 * Baton Pass...) is split into a Log before and a Log after that choice,
 * both with the same `turn`.
 *
 * Logs are plain JSON. `Log[n].endState` always equals `Log[n + 1].startState`.
 *
 * @license MIT
 */

import type { Battle, RequestState } from './battle';
import type { BattleEvent } from './battle-events';
import { type BattleState, snapshotBattle } from './battle-state';
import type { ChoiceRequest } from './side';

export interface Log {
	/** Which Log of the battle this is, from 0 */
	step: number;
	/** The battle's turn when this step began (0 is the lead switch-ins) */
	turn: number;
	startState: BattleState;
	endState: BattleState;
	/** Ordered visual cues from startState to endState */
	events: BattleEvent[];
	/** What the battle now waits for: 'move', 'switch', 'teampreview', or '' when it has ended */
	requestState: RequestState;
	/**
	 * Each side's request, exactly as Showdown sends it (`|request|`): which
	 * moves can be chosen, who must switch, trapping... Empty when it has ended.
	 */
	requests: { [side: string]: ChoiceRequest | null };
}

export class LogBuilder {
	readonly battle: Battle;
	readonly logs: Log[];
	/** Start of the current step: its state and its first line in `battle.log` */
	startState: BattleState | null;
	startLine: number;
	startTurn: number;

	constructor(battle: Battle) {
		this.battle = battle;
		this.logs = [];
		this.startState = null;
		this.startLine = 0;
		this.startTurn = 0;
	}

	/** The battle starts: its first step begins from the teams as brought */
	begin() {
		this.startState = snapshotBattle(this.battle);
		// the first step includes the lines written as players joined
		this.startLine = 0;
		this.startTurn = this.battle.turn;
	}

	/** A decision point (or the end) is reached: closes the current step and begins the next */
	close(): Log | null {
		const battle = this.battle;
		if (!this.startState) return null;
		const endState = snapshotBattle(battle);
		const requests: Log['requests'] = {};
		for (const side of battle.sides) {
			requests[side.id] = side.activeRequest ? JSON.parse(JSON.stringify(side.activeRequest)) : null;
		}
		const log: Log = {
			step: this.logs.length,
			turn: this.startTurn,
			startState: this.startState,
			endState,
			events: battle.getEvents(this.startLine),
			requestState: battle.ended ? '' : battle.requestState,
			requests,
		};
		this.logs.push(log);

		// the next step starts from an independent copy, so no two Logs share objects
		this.startState = battle.ended ? null : JSON.parse(JSON.stringify(endState));
		this.startLine = battle.log.length;
		this.startTurn = battle.turn;
		return log;
	}
}
