'use strict';

const assert = require('./../../assert');
const common = require('./../../common');
const { Teams } = require('./../../../dist/sim/teams');

describe('Stateful fork inputs and markers', () => {
	afterEach(() => {
		common.battle?.destroy?.();
	});

	it('should pack and unpack per-move PP Ups and current PP', () => {
		const team = [
			{ species: 'Snorlax', moves: ['bodyslam', 'rest'], ppUps: [0, 3], pp: [5, 1] },
			{ species: 'Blissey', moves: ['seismictoss'] },
		];
		const unpacked = Teams.unpack(Teams.pack(team));
		assert.deepEqual(unpacked[0].ppUps, [0, 3]);
		assert.deepEqual(unpacked[0].pp, [5, 1]);
		assert.equal(unpacked[1].ppUps, undefined);
		assert.equal(unpacked[1].pp, undefined);
		// JSON teams go through pack too
		const fromJSON = Teams.unpack(JSON.stringify(team));
		assert.deepEqual(fromJSON[0].ppUps, [0, 3]);
		assert.deepEqual(fromJSON[0].pp, [5, 1]);
	});

	it('should start moves with the PP Ups and PP a team gives', () => {
		const battle = common.gen(2).createBattle([[
			// Body Slam 15 base PP, Rest 10, Struggle-like noPPBoosts moves stay at base
			{ species: 'snorlax', moves: ['bodyslam', 'rest', 'curse'], ppUps: [0, 3, 1], pp: [4, 99] },
		], [
			{ species: 'blissey', moves: ['seismictoss'] },
		]]);
		const slots = battle.p1.active[0].moveSlots;
		assert.deepEqual(slots.map(s => s.maxpp), [15, 16, 12]);
		// 4 is kept, 99 is clamped to max, a missing entry means full
		assert.deepEqual(slots.map(s => s.pp), [4, 16, 12]);
		const log = battle.stateLogs[0];
		const moves = log.endState.sides[0].pokemon[0].moves;
		assert.deepEqual(moves.map(m => [m.pp, m.maxpp]), [[4, 15], [16, 16], [12, 12]]);
		assert.deepEqual(log.requests.p1.active[0].moves.map(m => [m.pp, m.maxpp]),
			[[4, 15], [16, 16], [12, 12]]);
	});

	it('should default to 3 PP Ups and full PP', () => {
		const battle = common.gen(2).createBattle([[
			{ species: 'snorlax', moves: ['bodyslam'] },
		], [
			{ species: 'blissey', moves: ['seismictoss'] },
		]]);
		assert.deepEqual(battle.p1.active[0].moveSlots.map(s => [s.pp, s.maxpp]), [[24, 24]]);
	});

	it('should give each Pokemon its submitted team position in requests', () => {
		const battle = common.gen(2).createBattle([[
			{ species: 'snorlax', moves: ['bodyslam'] },
			{ species: 'gengar', moves: ['thunderbolt'] },
			{ species: 'starmie', moves: ['surf'] },
		], [
			{ species: 'blissey', moves: ['seismictoss'] },
		]]);
		battle.makeChoices('switch 3', 'move seismictoss');
		const request = battle.stateLogs[battle.stateLogs.length - 1].requests.p1;
		assert.deepEqual(request.side.pokemon.map(p => p.ident), ['p1: Starmie', 'p1: Gengar', 'p1: Snorlax']);
		assert.deepEqual(request.side.pokemon.map(p => p.teamIndex), [2, 1, 0]);
	});

	it('should mark where the end-of-turn phase begins', () => {
		const battle = common.gen(2).createBattle([[
			{ species: 'snorlax', item: 'leftovers', moves: ['bodyslam'] },
		], [
			{ species: 'blissey', moves: ['toxic'] },
		]]);
		battle.makeChoices();
		const events = battle.stateLogs[battle.stateLogs.length - 1].events;
		const types = events.map(e => e.type);
		const residual = types.indexOf('residual');
		assert(residual > types.lastIndexOf('move'), types.join(' '));
		assert(residual < types.indexOf('upkeep'), types.join(' '));
		// Leftovers heals in the end-of-turn phase; in Gen 1-2, poison
		// damage comes right after the poisoned Pokemon's own move instead
		const after = events.slice(residual);
		assert(after.some(e => e.type === '-heal' && e.kwargs.from === 'item: Leftovers'), types.join(' '));
		assert(!after.some(e => e.type === '-damage' && e.kwargs.from === 'psn'), types.join(' '));
		assert.equal(types.filter(t => t === 'residual').length, 1);
	});
});
