'use strict';

const assert = require('./../../assert');
const { Battle } = require('./../../../dist/sim/battle');
const { Teams } = require('./../../../dist/sim/teams');
const { PRNG } = require('./../../../dist/sim/prng');
const { snapshotBattle, teamIndex } = require('./../../../dist/sim/battle-state');

/**
 * Plays a seeded random battle, choosing a random legal move or switch for
 * each side, and calls `check` at every decision point (whenever the battle
 * waits for input) and once at the end.
 */
function playRandomBattle(formatid, seed, check) {
	const prng = new PRNG(seed);
	const battle = new Battle({ formatid, seed });
	battle.setPlayer('p1', { name: 'Player 1', team: Teams.generate(formatid, { seed: prng.getSeed() }) });
	prng.random();
	battle.setPlayer('p2', { name: 'Player 2', team: Teams.generate(formatid, { seed: prng.getSeed() }) });
	for (let i = 0; i < 1000 && !battle.ended; i++) {
		check(battle);
		for (const side of battle.sides) {
			const request = side.activeRequest;
			if (!request || request.wait) continue;
			if (!battle.choose(side.id, randomChoice(side, request, prng))) battle.choose(side.id, 'default');
		}
	}
	check(battle);
	return battle;
}

function randomChoice(side, request, prng) {
	if (request.forceSwitch) {
		const bench = side.pokemon
			.map((pokemon, i) => i)
			.filter(i => i >= side.active.length && !side.pokemon[i].fainted);
		if (!bench.length || side.active.length > 1) return 'default';
		return `switch ${prng.sample(bench) + 1}`;
	}
	if (request.active && side.active.length === 1) {
		const options = [];
		request.active[0].moves.forEach((move, i) => {
			if (!move.disabled) options.push(`move ${i + 1}`);
		});
		if (!request.active[0].trapped) {
			side.pokemon.forEach((pokemon, i) => {
				if (i >= side.active.length && !pokemon.fainted) options.push(`switch ${i + 1}`);
			});
		}
		if (options.length) return prng.sample(options);
	}
	return 'default';
}

function checkSnapshot(battle) {
	const state = snapshotBattle(battle);

	// plain JSON, so a game can store or send it as is
	assert.deepEqual(JSON.parse(JSON.stringify(state)), state);

	assert.equal(state.turn, battle.turn);
	assert.equal(state.ended, battle.ended);
	assert.equal(state.gen, battle.gen);
	assert.equal(state.field.weather?.id || '', battle.field.weather);
	assert.equal(state.field.weather?.duration, battle.field.weatherState.duration);
	assert.deepEqual(Object.keys(state.field.pseudoWeather), Object.keys(battle.field.pseudoWeather));

	for (const [s, side] of battle.sides.entries()) {
		const sideState = state.sides[s];
		assert.equal(sideState.id, side.id);
		assert.equal(sideState.pokemonLeft, side.pokemonLeft);
		assert.deepEqual(Object.keys(sideState.sideConditions), Object.keys(side.sideConditions));
		for (const id in side.sideConditions) {
			assert.equal(sideState.sideConditions[id].duration, side.sideConditions[id].duration);
			assert.equal(sideState.sideConditions[id].layers, side.sideConditions[id].layers);
		}
		assert.equal(sideState.pokemon.length, side.pokemon.length);
		assert.deepEqual(sideState.pokemon.map(p => p.index), side.pokemon.map((p, i) => i));
		assert.deepEqual(sideState.active, side.active.map(p => (p ? teamIndex(p) : null)));

		for (const pokemon of side.pokemon) {
			const p = sideState.pokemon[teamIndex(pokemon)];
			assert.equal(p.species, pokemon.species.name);
			assert.equal(p.hp, pokemon.hp);
			assert.equal(p.maxhp, pokemon.maxhp);
			assert.equal(p.fainted, pokemon.fainted);
			assert.equal(p.status, pokemon.status);
			if (pokemon.status === 'slp') assert.equal(p.statusState.time, pokemon.statusState.time);
			if (pokemon.status === 'tox') assert.equal(p.statusState.stage, pokemon.statusState.stage);
			assert.equal(p.item, pokemon.item);
			assert.equal(p.ability, pokemon.ability);
			assert.deepEqual(p.boosts, pokemon.boosts);
			assert.deepEqual(p.stats, pokemon.storedStats);
			assert.deepEqual(p.types, pokemon.getTypes());
			assert.deepEqual(p.moves.map(m => [m.id, m.pp, m.maxpp]), pokemon.moveSlots.map(m => [m.id, m.pp, m.maxpp]));
			assert.deepEqual(Object.keys(p.volatiles), Object.keys(pokemon.volatiles));
			for (const id in pokemon.volatiles) {
				assert.equal(p.volatiles[id].duration, pokemon.volatiles[id].duration);
			}
			if (pokemon.volatiles['substitute']) assert.equal(p.volatiles['substitute'].hp, pokemon.volatiles['substitute'].hp);
			assert.equal(p.slot, pokemon.isActive ? pokemon.position : null);
		}
	}
	return state;
}

describe('BattleState', () => {
	for (const formatid of ['gen1randombattle', 'gen2randombattle', 'gen9randombattle', 'gen9randomdoublesbattle']) {
		it(`should match the live battle at every decision point in ${formatid}`, function () {
			this.timeout(20000);
			for (let i = 1; i <= 5; i++) {
				playRandomBattle(formatid, [i, i * 7, i * 13, i * 31], checkSnapshot);
			}
		});
	}

	it('should be a copy that the battle does not change afterwards', () => {
		let before;
		let checks = 0;
		playRandomBattle('gen2randombattle', [1, 2, 3, 4], battle => {
			if (before) {
				// the previous snapshot must still read as it did when it was taken
				assert.deepEqual(before.state, JSON.parse(before.json));
				checks++;
			}
			const state = snapshotBattle(battle);
			before = { state, json: JSON.stringify(state) };
		});
		assert(checks > 5);
	});

	it('should identify Pokemon by their place in the submitted team, whatever the switch order', () => {
		const battle = new Battle({ formatid: 'gen2customgame' });
		battle.setPlayer('p1', { team: [
			{ species: 'Snorlax', moves: ['tackle'] },
			{ species: 'Skarmory', moves: ['tackle'] },
			{ species: 'Blissey', moves: ['tackle'] },
		] });
		battle.setPlayer('p2', { team: [{ species: 'Cloyster', moves: ['tackle'] }] });
		battle.makeChoices('switch 3', 'move 1');
		const state = snapshotBattle(battle);
		const side = state.sides[0];
		assert.deepEqual(side.pokemon.map(p => p.species), ['Snorlax', 'Skarmory', 'Blissey']);
		assert.deepEqual(side.active, [2]);
		assert.equal(side.pokemon[2].slot, 0);
		assert.equal(side.pokemon[0].slot, null);
	});
});
