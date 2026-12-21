/**
 * Battle State
 * Pokemon Showdown - http://pokemonshowdown.com/
 *
 * A complete, plain-JSON snapshot of a battle at one moment: the field,
 * every side, and every Pokemon on every team (reserve included), with the
 * exact numbers the simulator itself uses (HP, PP, stat stages, status
 * counters, condition durations).
 *
 * Snapshots are built from the live Battle objects and never mutate them.
 * They share no references with the battle or with each other, so a game can
 * keep one as its whole model of the battle.
 *
 * Unlike `sim/state.ts`, which serializes a Battle so it can be restored
 * (PRNG, action queue, internal caches), this is the public description of
 * the battle that a frontend renders.
 *
 * @license MIT
 */

import type { Battle } from './battle';
import type { Field } from './field';
import type { EffectState, Pokemon } from './pokemon';
import type { Side } from './side';

/**
 * Identifies a Pokemon across the whole battle. `index` is the Pokemon's
 * place in the team as submitted, which never changes, unlike Showdown's
 * `side.pokemon` order, which is reshuffled on every switch.
 */
export interface PokemonRef {
	side: SideID;
	index: number;
}

/**
 * A condition on a Pokemon, side, slot or the field (a volatile, status,
 * side condition, weather...), with its remaining `duration` in turns when it
 * has one, and any counters the condition keeps (`layers` for Spikes, `hp` for
 * Substitute, `stage` for Toxic, `time` for sleep, ...), named as Showdown's
 * own condition code names them in `effectState`.
 */
export interface ConditionState {
	id: ID;
	duration?: number;
	/** The Pokemon that caused it, when there is one */
	source?: PokemonRef;
	[counter: string]: unknown;
}

export interface MoveSlotState {
	id: ID;
	/** Display name, e.g. "Hidden Power Ice" */
	move: string;
	pp: number;
	maxpp: number;
	disabled: boolean;
	/** True when this slot was copied in by Mimic, Transform or similar */
	virtual: boolean;
}

export interface PokemonState {
	/** Place in the team as submitted; see PokemonRef */
	index: number;
	name: string;
	/** Species now (changes with forme changes and Transform) */
	species: string;
	/** Species the Pokemon was brought as */
	baseSpecies: string;
	level: number;
	gender: GenderName;
	shiny: boolean;
	happiness: number;
	hp: number;
	maxhp: number;
	fainted: boolean;
	/** Slot index on the field while active, otherwise null */
	slot: number | null;
	/** '' when healthy, 'fnt' when fainted */
	status: ID;
	/** The status's counters, e.g. `time` left asleep, Toxic `stage` */
	statusState: ConditionState | null;
	/** Current stats, before stat stages and other modifiers */
	stats: StatsExceptHPTable;
	boosts: BoostsTable;
	types: string[];
	ability: ID;
	baseAbility: ID;
	/** '' when holding nothing */
	item: ID;
	/** The last item it held, for items consumed or knocked off */
	lastItem: ID;
	moves: MoveSlotState[];
	volatiles: { [id: string]: ConditionState };
	transformed: boolean;
	/** Hidden Power's type (and in Gen 2-5, its power) */
	hpType: string;
	hpPower: number;
	teraType: string;
	terastallized: string | null;
	ivs: StatsTable;
	evs: StatsTable;
	nature: string;
}

export interface SideState {
	id: SideID;
	name: string;
	/** Team index of the Pokemon in each active slot, or null for an empty slot */
	active: (number | null)[];
	pokemonLeft: number;
	totalFainted: number;
	sideConditions: { [id: string]: ConditionState };
	/** Conditions on each active slot (Wish, Healing Wish, ...) */
	slotConditions: { [id: string]: ConditionState }[];
	/** Whole team in submitted order, reserve included */
	pokemon: PokemonState[];
}

export interface FieldState {
	weather: ConditionState | null;
	terrain: ConditionState | null;
	pseudoWeather: { [id: string]: ConditionState };
}

export interface BattleState {
	formatid: ID;
	gen: number;
	gameType: GameType;
	turn: number;
	ended: boolean;
	/** Name of the winning side; '' for a tie; undefined while the battle goes on */
	winner?: string;
	field: FieldState;
	sides: SideState[];
}

/** Effect state keys that are bookkeeping or are already given elsewhere */
const SKIPPED_EFFECT_STATE_KEYS = new Set(['id', 'effectOrder', 'target', 'sourceSlot']);

export function pokemonRef(pokemon: Pokemon): PokemonRef {
	return { side: pokemon.side.id, index: teamIndex(pokemon) };
}

/** A Pokemon's place in its team as submitted */
export function teamIndex(pokemon: Pokemon): number {
	const index = pokemon.side.team.indexOf(pokemon.set);
	// Pokemon added after the battle started (not possible in standard formats)
	return index >= 0 ? index : pokemon.side.team.length + pokemon.side.pokemon.indexOf(pokemon);
}

export function snapshotBattle(battle: Battle): BattleState {
	const state: BattleState = {
		formatid: battle.format.id,
		gen: battle.gen,
		gameType: battle.gameType,
		turn: battle.turn,
		ended: battle.ended,
		field: snapshotField(battle.field),
		sides: battle.sides.map(snapshotSide),
	};
	if (battle.ended) state.winner = battle.winner ?? '';
	return state;
}

export function snapshotField(field: Field): FieldState {
	return {
		weather: field.weather ? snapshotCondition(field.weather, field.weatherState) : null,
		terrain: field.terrain ? snapshotCondition(field.terrain, field.terrainState) : null,
		pseudoWeather: snapshotConditions(field.pseudoWeather),
	};
}

export function snapshotSide(side: Side): SideState {
	const pokemon = side.pokemon.map(snapshotPokemon).sort((a, b) => a.index - b.index);
	return {
		id: side.id,
		name: side.name,
		active: side.active.map(p => (p ? teamIndex(p) : null)),
		pokemonLeft: side.pokemonLeft,
		totalFainted: side.totalFainted,
		sideConditions: snapshotConditions(side.sideConditions),
		slotConditions: side.slotConditions.map(snapshotConditions),
		pokemon,
	};
}

export function snapshotPokemon(pokemon: Pokemon): PokemonState {
	const set = pokemon.set;
	return {
		index: teamIndex(pokemon),
		name: pokemon.name,
		species: pokemon.species.name,
		baseSpecies: pokemon.baseSpecies.name,
		level: pokemon.level,
		gender: pokemon.gender,
		shiny: !!set.shiny,
		happiness: pokemon.happiness,
		hp: pokemon.hp,
		maxhp: pokemon.maxhp,
		fainted: pokemon.fainted,
		slot: pokemon.isActive ? pokemon.position : null,
		// Showdown clears a fainted Pokemon's 'fnt' status when it leaves the field;
		// a snapshot keeps showing it as fainted, as the protocol does ("0 fnt")
		status: pokemon.fainted ? 'fnt' as ID : pokemon.status,
		statusState: pokemon.status && !pokemon.fainted ? snapshotCondition(pokemon.status, pokemon.statusState) : null,
		stats: { ...pokemon.storedStats },
		boosts: { ...pokemon.boosts },
		types: [...pokemon.getTypes()],
		ability: pokemon.ability,
		baseAbility: pokemon.baseAbility,
		item: pokemon.item,
		lastItem: pokemon.lastItem,
		moves: pokemon.moveSlots.map(slot => ({
			id: slot.id,
			move: slot.move,
			pp: slot.pp,
			maxpp: slot.maxpp,
			disabled: !!slot.disabled,
			virtual: !!slot.virtual,
		})),
		volatiles: snapshotConditions(pokemon.volatiles),
		transformed: pokemon.transformed,
		hpType: pokemon.hpType,
		hpPower: pokemon.hpPower,
		teraType: pokemon.teraType,
		terastallized: pokemon.terastallized ?? null,
		ivs: { ...set.ivs },
		evs: { ...set.evs },
		nature: set.nature || '',
	};
}

export function snapshotConditions(conditions: { [id: string]: EffectState }) {
	const result: { [id: string]: ConditionState } = {};
	for (const id in conditions) {
		result[id] = snapshotCondition(id, conditions[id]);
	}
	return result;
}

export function snapshotCondition(id: string, effectState: EffectState): ConditionState {
	const result: ConditionState = { id: id as ID };
	for (const key in effectState) {
		if (SKIPPED_EFFECT_STATE_KEYS.has(key)) continue;
		const value = toPlain(effectState[key], 0);
		if (value !== undefined) result[key] = value;
	}
	return result;
}

/**
 * Copies an effect state value as plain JSON: Pokemon become PokemonRefs,
 * Sides their id, effects (moves, items, abilities, conditions) their id.
 * Functions and the battle itself are left out.
 */
function toPlain(value: unknown, depth: number): unknown {
	if (value === null) return null;
	switch (typeof value) {
	case 'string': case 'boolean': return value;
	case 'number': return Number.isFinite(value) ? value : undefined;
	case 'object': break;
	default: return undefined;
	}
	if (depth > 4) return undefined;
	const object = value as AnyObject;
	if (isPokemon(object)) return pokemonRef(object as Pokemon);
	if (isSide(object)) return object.id;
	if (typeof object.effectType === 'string') return object.id;
	if (object.constructor?.name === 'Battle' || object.constructor?.name === 'Field') return undefined;
	if (Array.isArray(object)) {
		return object.map(v => toPlain(v, depth + 1)).filter(v => v !== undefined);
	}
	if (object instanceof Set) return [...object].map(v => toPlain(v, depth + 1)).filter(v => v !== undefined);
	if (Object.getPrototypeOf(object) !== Object.prototype && Object.getPrototypeOf(object) !== null) return undefined;
	const result: AnyObject = {};
	for (const key in object) {
		const v = toPlain(object[key], depth + 1);
		if (v !== undefined) result[key] = v;
	}
	return result;
}

function isPokemon(object: AnyObject) {
	return 'side' in object && 'moveSlots' in object && 'species' in object;
}

function isSide(object: AnyObject) {
	return 'pokemon' in object && 'active' in object && 'sideConditions' in object;
}
