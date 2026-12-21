'use strict';

const assert = require('./../../assert');
const { Battle } = require('./../../../dist/sim/battle');
const { snapshotBattle, teamIndex } = require('./../../../dist/sim/battle-state');
const { playRandomBattle } = require('./../../random-player');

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
			assert.equal(p.status, pokemon.fainted ? 'fnt' : pokemon.status);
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
