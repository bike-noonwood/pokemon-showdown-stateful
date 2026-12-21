'use strict';

const { Battle } = require('./../dist/sim/battle');
const { Teams } = require('./../dist/sim/teams');
const { PRNG } = require('./../dist/sim/prng');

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

module.exports = { playRandomBattle, randomChoice };
