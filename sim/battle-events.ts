/**
 * Battle Events
 * Pokemon Showdown - http://pokemonshowdown.com/
 *
 * Typed versions of the battle protocol messages (`sim/SIM-PROTOCOL.md`).
 *
 * Every protocol line the simulator writes becomes one BattleEvent: `type` is
 * the message name (`move`, `-damage`, `switch`...), each positional argument
 * gets the name SIM-PROTOCOL.md gives it, and the `[from]`, `[of]`, `[silent]`
 * ... tags become `kwargs`. Pokemon are given as PokemonRefs, so a frontend
 * can find them in a BattleState, and keep the name the protocol showed
 * (which, under Illusion, is the disguise).
 *
 * Events are visual cues. They carry the numbers needed to animate (the HP
 * a bar drains to), but a game keeps no state from them: the BattleState at
 * the end of each Log is the state.
 *
 * Events are omniscient: where Showdown writes a line twice (a `|split|`
 * line, exact for the side's own player and rounded for everyone else), the
 * event is made from the exact one.
 *
 * @license MIT
 */

import type { PokemonRef } from './battle-state';

/** A Pokemon as an event names it */
export interface EventPokemon extends PokemonRef {
	/** Active slot index when the protocol named one ("p2a" is slot 0) */
	slot?: number;
	/** Name the protocol showed: the disguise's name under Illusion */
	name: string;
}

/** Parsed `HP STATUS` argument, e.g. "238/317 par" or "0 fnt" */
export interface EventHP {
	hp: number;
	maxhp?: number;
	/** '' when healthy; 'fnt' when fainted */
	status: string;
}

/** Parsed `DETAILS` argument, e.g. "Snorlax, L63, M, shiny" */
export interface EventDetails {
	species: string;
	level: number;
	gender: GenderName;
	shiny: boolean;
	tera?: string;
}

/** Parsed `SIDE` argument, e.g. "p1: Player 1" */
export interface EventSide {
	side: SideID;
	name: string;
}

export type EventValue = string | EventPokemon | EventHP | EventDetails | EventSide;

export interface BattleEvent {
	/** Protocol message name, e.g. 'move', '-damage', 'switch', 'turn' */
	type: string;
	/** `[from]`, `[of]`, `[silent]`, `[miss]`... tags; flags without a value are `true` */
	kwargs: { [tag: string]: string | true | EventPokemon };
	/** Positional arguments past the ones the protocol names, in order */
	args?: string[];
	[arg: string]: unknown;
}

/**
 * Names of each message's positional arguments, after SIM-PROTOCOL.md.
 * Messages not listed keep their arguments in `args`.
 */
export const ARG_NAMES: { [type: string]: readonly string[] } = {
	// battle start
	'player': ['player', 'username', 'avatar', 'rating'],
	'teamsize': ['player', 'number'],
	'gametype': ['gametype'],
	'gen': ['gen'],
	'tier': ['format'],
	'rated': ['message'],
	'rule': ['rule'],
	'clearpoke': [],
	'poke': ['player', 'details', 'item'],
	'teampreview': ['number'],
	'start': [],
	// battle progress
	/** stateful fork: the end-of-turn (residual) phase begins; `upkeep` ends it */
	'residual': [],
	'upkeep': [],
	'turn': ['number'],
	'win': ['user'],
	'tie': [],
	// major actions
	'move': ['pokemon', 'move', 'target'],
	'switch': ['pokemon', 'details', 'hpStatus'],
	'drag': ['pokemon', 'details', 'hpStatus'],
	'detailschange': ['pokemon', 'details', 'hpStatus'],
	'replace': ['pokemon', 'details', 'hpStatus'],
	'swap': ['pokemon', 'position'],
	'cant': ['pokemon', 'reason', 'move'],
	'faint': ['pokemon'],
	// minor actions
	'-formechange': ['pokemon', 'species', 'hpStatus'],
	'-fail': ['pokemon', 'action'],
	'-block': ['pokemon', 'effect', 'move', 'attacker'],
	'-notarget': ['pokemon'],
	'-miss': ['source', 'target'],
	'-damage': ['pokemon', 'hpStatus'],
	'-heal': ['pokemon', 'hpStatus'],
	'-sethp': ['pokemon', 'hpStatus'],
	'-status': ['pokemon', 'status'],
	'-curestatus': ['pokemon', 'status'],
	'-cureteam': ['pokemon'],
	'-boost': ['pokemon', 'stat', 'amount'],
	'-unboost': ['pokemon', 'stat', 'amount'],
	'-setboost': ['pokemon', 'stat', 'amount'],
	'-swapboost': ['source', 'target', 'stats'],
	'-invertboost': ['pokemon'],
	'-clearboost': ['pokemon'],
	'-clearallboost': [],
	'-clearpositiveboost': ['target', 'pokemon', 'effect'],
	'-clearnegativeboost': ['pokemon'],
	'-copyboost': ['source', 'target'],
	'-weather': ['weather'],
	'-fieldstart': ['condition'],
	'-fieldend': ['condition'],
	'-fieldactivate': ['condition'],
	'-sidestart': ['side', 'condition'],
	'-sideend': ['side', 'condition'],
	'-swapsideconditions': [],
	'-start': ['pokemon', 'effect'],
	'-end': ['pokemon', 'effect'],
	'-crit': ['pokemon'],
	'-supereffective': ['pokemon'],
	'-resisted': ['pokemon'],
	'-immune': ['pokemon'],
	'-item': ['pokemon', 'item'],
	'-enditem': ['pokemon', 'item'],
	'-ability': ['pokemon', 'ability'],
	'-endability': ['pokemon'],
	'-transform': ['pokemon', 'target'],
	'-mega': ['pokemon', 'species', 'megastone'],
	'-primal': ['pokemon'],
	'-burst': ['pokemon', 'species', 'item'],
	'-zpower': ['pokemon'],
	'-zbroken': ['pokemon'],
	'-activate': ['pokemon', 'effect'],
	'-hint': ['message'],
	'-center': [],
	'-message': ['message'],
	'message': ['message'],
	'-combine': [],
	'-waiting': ['source', 'target'],
	'-prepare': ['attacker', 'move', 'defender'],
	'-mustrecharge': ['pokemon'],
	'-nothing': [],
	'-hitcount': ['pokemon', 'number'],
	'-singlemove': ['pokemon', 'move'],
	'-singleturn': ['pokemon', 'move'],
	'-anim': ['pokemon', 'move', 'target'],
	'-ohko': [],
	'-terastallize': ['pokemon', 'type'],
	'-candynamax': ['side'],
};

/** Argument names whose value is a Pokemon */
const POKEMON_ARGS = new Set(['pokemon', 'source', 'target', 'attacker', 'defender']);

/**
 * Lines that are not part of the battle: timestamps, blank separators, debug
 * output and chat-era hints. They produce no event.
 */
export const IGNORED_TYPES = new Set([
	'', 't:', 'debug', '-hint', 'inactive', 'inactiveoff', 'html', 'uhtml', 'raw', 'c', 'chat', 'bigerror',
]);

/** `p2a: Shiftry` or `p2: Shiftry` */
const IDENT = /^(p[1-4])([a-z])?: (.+)$/;

/** Map from a line's Pokemon idents (as written) to the Pokemon they mean */
export type IdentMap = { [ident: string]: PokemonRef };

export function parseIdent(ident: string, idents: IdentMap | null): EventPokemon | null {
	const match = IDENT.exec(ident);
	if (!match) return null;
	const ref = idents?.[ident];
	if (!ref) return null;
	const pokemon: EventPokemon = { side: ref.side, index: ref.index, name: match[3] };
	if (match[2]) pokemon.slot = match[2].charCodeAt(0) - 97;
	return pokemon;
}

export function formatIdent(pokemon: EventPokemon) {
	const slot = pokemon.slot === undefined ? '' : String.fromCharCode(97 + pokemon.slot);
	return `${pokemon.side}${slot}: ${pokemon.name}`;
}

const HP_STATUS = /^(\d+)(?:\/(\d+))?(?: ([a-z]+))?$/;

export function parseHP(text: string): EventHP | null {
	const match = HP_STATUS.exec(text);
	if (!match) return null;
	const hp: EventHP = { hp: Number(match[1]), status: match[3] || '' };
	if (match[2] !== undefined) hp.maxhp = Number(match[2]);
	return hp;
}

export function formatHP(hp: EventHP) {
	return `${hp.hp}${hp.maxhp === undefined ? '' : `/${hp.maxhp}`}${hp.status ? ` ${hp.status}` : ''}`;
}

export function parseDetails(text: string): EventDetails | null {
	const [species, ...tokens] = text.split(', ');
	const details: EventDetails = { species, level: 100, gender: '', shiny: false };
	let order = 0;
	for (const token of tokens) {
		// tokens come in Showdown's order: level, gender, shiny, tera
		if (/^L\d+$/.test(token) && order < 1) {
			details.level = Number(token.slice(1));
			order = 1;
		} else if ((token === 'M' || token === 'F' || token === 'N') && order < 2) {
			details.gender = token;
			order = 2;
		} else if (token === 'shiny' && order < 3) {
			details.shiny = true;
			order = 3;
		} else if (token.startsWith('tera:') && order < 4) {
			details.tera = token.slice(5);
			order = 4;
		} else {
			return null;
		}
	}
	return details;
}

export function formatDetails(details: EventDetails) {
	return details.species +
		(details.level === 100 ? '' : `, L${details.level}`) +
		(details.gender ? `, ${details.gender}` : '') +
		(details.shiny ? ', shiny' : '') +
		(details.tera ? `, tera:${details.tera}` : '');
}

/**
 * Turns one protocol line into an event. `idents` says which Pokemon each
 * ident in the line meant when the line was written (see Battle#logIdents).
 */
export function parseProtocolLine(line: string, idents: IdentMap | null): BattleEvent | null {
	if (!line.startsWith('|')) return null;
	const parts = line.slice(1).split('|');
	const type = parts[0];
	if (IGNORED_TYPES.has(type) || type === 'split') return null;

	const event: BattleEvent = { type, kwargs: {} };
	const positional: string[] = [];
	for (const part of parts.slice(1)) {
		const tag = /^\[([a-zA-Z]+)\](?: ?(.*))?$/.exec(part);
		if (tag && isTagPosition(positional, type)) {
			const value = tag[2];
			if (value === undefined) {
				event.kwargs[tag[1]] = true;
			} else {
				event.kwargs[tag[1]] = parseIdent(value, idents) ?? value;
			}
			continue;
		}
		if (Object.keys(event.kwargs).length) {
			// a positional argument after a tag: not something the protocol does
			return { type, kwargs: {}, args: parts.slice(1) };
		}
		positional.push(part);
	}

	const names = ARG_NAMES[type];
	if (!names) {
		if (positional.length) event.args = positional;
		return event;
	}
	for (const [i, value] of positional.entries()) {
		const name = names[i];
		if (!name) {
			(event.args ??= []).push(value);
			continue;
		}
		event[name] = parseArg(name, value, idents);
	}
	return event;
}

/** Tags only follow the positional arguments; `[still]` etc. never start a message */
function isTagPosition(positional: string[], type: string) {
	return positional.length > 0 || !ARG_NAMES[type]?.length;
}

function parseArg(name: string, value: string, idents: IdentMap | null): EventValue {
	if (POKEMON_ARGS.has(name)) return parseIdent(value, idents) ?? value;
	if (name === 'hpStatus') return parseHP(value) ?? value;
	if (name === 'details') return parseDetails(value) ?? value;
	if (name === 'side') return parseSide(value) ?? value;
	return value;
}

export function parseSide(text: string): EventSide | null {
	const match = /^(p[1-4]): (.*)$/.exec(text);
	return match ? { side: match[1] as SideID, name: match[2] } : null;
}

function formatArg(value: unknown): string {
	if (typeof value === 'string') return value;
	const object = value as AnyObject;
	if ('index' in object) return formatIdent(object as EventPokemon);
	if ('hp' in object) return formatHP(object as EventHP);
	if ('species' in object) return formatDetails(object as EventDetails);
	if ('side' in object) return `${object.side}: ${object.name}`;
	throw new Error(`Unknown event value ${JSON.stringify(value)}`);
}

/** Writes an event back as the protocol line it came from */
export function formatProtocolLine(event: BattleEvent): string {
	const parts = [event.type];
	const names = ARG_NAMES[event.type] || [];
	let last = -1;
	names.forEach((name, i) => {
		if (event[name] !== undefined) last = i;
	});
	for (let i = 0; i <= last; i++) {
		const value = event[names[i]];
		parts.push(value === undefined ? '' : formatArg(value));
	}
	if (event.args) parts.push(...event.args);
	for (const tag in event.kwargs) {
		const value = event.kwargs[tag];
		parts.push(value === true ? `[${tag}]` : `[${tag}] ${formatArg(value)}`);
	}
	return `|${parts.join('|')}`;
}

/**
 * Events for a run of protocol lines. Of a `|split|` pair, only the exact
 * (first) line is used.
 */
export function parseProtocolLines(lines: readonly string[], idents: readonly (IdentMap | null)[]): BattleEvent[] {
	const events: BattleEvent[] = [];
	for (let i = 0; i < lines.length; i++) {
		if (lines[i].startsWith('|split|')) {
			const event = parseProtocolLine(lines[i + 1], idents[i + 1]);
			if (event) events.push(event);
			i += 2;
			continue;
		}
		const event = parseProtocolLine(lines[i], idents[i]);
		if (event) events.push(event);
	}
	return events;
}
