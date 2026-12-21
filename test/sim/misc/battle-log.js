'use strict';

const assert = require('./../../assert');
const common = require('./../../common');
const { snapshotBattle } = require('./../../../dist/sim/battle-state');
const { BattleStream, getPlayerStreams } = require('./../../../dist/sim/battle-stream');
const { Teams } = require('./../../../dist/sim/teams');
const { State } = require('./../../../dist/sim/state');
const { playRandomBattle } = require('./../../random-player');

const BOOST_EVENTS = new Set([
	'-boost', '-unboost', '-setboost', '-swapboost', '-invertboost', '-clearboost', '-clearallboost',
	'-clearpositiveboost', '-clearnegativeboost', '-copyboost',
]);
const SWITCH_EVENTS = new Set(['switch', 'drag', 'replace']);

function isPokemon(value, side, index) {
	return value && typeof value === 'object' && value.side === side && value.index === index;
}

/** Events that name this Pokemon anywhere: as an argument or in kwargs */
function eventsAbout(events, side, index) {
	return events.filter(event => Object.values(event).some(v => isPokemon(v, side, index)) ||
		Object.values(event.kwargs).some(v => isPokemon(v, side, index)));
}

/**
 * Checks that every visible difference between a Log's start and end state
 * is shown by at least one of its events, so a frontend that plays the
 * events never shows a change that comes from nowhere.
 */
function checkExplained(log) {
	const { startState, endState, events } = log;
	const why = what => `step ${log.step} (turn ${log.turn}): ${what}\n` +
		events.map(e => JSON.stringify(e)).join('\n');

	if ((startState.field.weather?.id || '') !== (endState.field.weather?.id || '')) {
		assert(events.some(e => e.type === '-weather'), why('weather changed'));
	}
	for (const [s, side] of endState.sides.entries()) {
		const before = startState.sides[s];
		for (const id of new Set([...Object.keys(before.sideConditions), ...Object.keys(side.sideConditions)])) {
			const was = before.sideConditions[id];
			const is = side.sideConditions[id];
			if (!!was !== !!is || was?.layers !== is?.layers) {
				assert(events.some(e => (e.type === '-sidestart' || e.type === '-sideend') && e.side.side === side.id),
					why(`${side.id} side condition ${id} changed`));
			}
		}
		for (const [slot, index] of side.active.entries()) {
			if (index === null || index === before.active[slot]) continue;
			assert(events.some(e => SWITCH_EVENTS.has(e.type) && isPokemon(e.pokemon, side.id, index)),
				why(`${side.id} slot ${slot} now holds ${index}`));
		}
		for (const pokemon of side.pokemon) {
			const was = before.pokemon[pokemon.index];
			const about = eventsAbout(events, side.id, pokemon.index);
			const what = what => why(`${side.id} ${pokemon.name} (${pokemon.index}) ${what}`);

			// a faint (as from Explosion, which shows no damage to its user) leaves 0 HP
			const hpEvents = about.filter(e => isPokemon(e.pokemon, side.id, pokemon.index) && (e.hpStatus || e.type === 'faint'))
				.map(e => (e.type === 'faint' ? { hpStatus: { hp: 0 } } : e));
			// Regenerator heals a Pokemon silently as it leaves the field, as in the games
			const switchedOut = was.slot !== null && pokemon.slot === null;
			if (pokemon.hp !== was.hp && !switchedOut) assert(hpEvents.length, what(`HP ${was.hp} -> ${pokemon.hp} unseen`));
			if (hpEvents.length) {
				assert.equal(hpEvents[hpEvents.length - 1].hpStatus.hp, pokemon.hp, what('last HP shown is not its HP'));
			}
			if (pokemon.fainted && !was.fainted) {
				assert(about.some(e => e.type === 'faint'), what('fainted unseen'));
			}
			// in Gens 1-2, bad poison silently turns to regular poison as it leaves the field, as in the games
			const toxicEnded = switchedOut && was.status === 'tox' && pokemon.status === 'psn';
			if (pokemon.status !== was.status && !toxicEnded) {
				assert(about.some(e => ['-status', '-curestatus', 'faint'].includes(e.type) ||
					(e.hpStatus && e.hpStatus.status === pokemon.status)) ||
					events.some(e => e.type === '-cureteam' && e.pokemon.side === side.id),
				what(`status ${was.status} -> ${pokemon.status} unseen`));
			}
			if (pokemon.item !== was.item) {
				assert(about.some(e => ['-item', '-enditem'].includes(e.type)), what(`item ${was.item} -> ${pokemon.item} unseen`));
			}
			if (JSON.stringify(pokemon.boosts) !== JSON.stringify(was.boosts)) {
				// fainting or leaving the field clears stat stages
				assert(about.some(e => BOOST_EVENTS.has(e.type) || SWITCH_EVENTS.has(e.type) || e.type === 'faint') ||
					events.some(e => e.type === '-clearallboost') ||
					(was.slot !== null && events.some(e => SWITCH_EVENTS.has(e.type) && e.pokemon.side === side.id)),
				what('boosts changed unseen'));
			}
		}
	}
}

/** At a decision point: the latest Log ends at the battle as it stands, with its requests */
function checkLatestLog(battle) {
	const logs = battle.stateLogs;
	if (!battle.started) return;
	const last = logs[logs.length - 1];
	assert.deepEqual(last.endState, snapshotBattle(battle));
	if (battle.ended) {
		assert.equal(last.requestState, '');
		assert.equal(last.endState.winner, battle.winner);
	} else {
		assert.equal(last.requestState, battle.requestState);
		for (const side of battle.sides) {
			assert.deepEqual(last.requests[side.id], JSON.parse(JSON.stringify(side.activeRequest)));
		}
	}
}

/** After the battle: the Logs chain, and each one's events show its changes */
function checkAllLogs(battle) {
	const logs = battle.stateLogs;
	assert(logs.length > 0);
	for (const [i, log] of logs.entries()) {
		assert.equal(log.step, i);
		// one Log's end is the next one's start
		if (i > 0) assert.deepEqual(log.startState, logs[i - 1].endState);
		checkExplained(log);
	}
}

describe('Battle Logs', () => {
	for (const formatid of ['gen1randombattle', 'gen2randombattle', 'gen9randombattle', 'gen9randomdoublesbattle']) {
		it(`should hold at every decision point of ${formatid}`, function () {
			this.timeout(30000);
			for (let i = 1; i <= 5; i++) {
				const battle = playRandomBattle(formatid, [i, i * 7, i * 13, i * 31], checkLatestLog);
				assert(battle.ended);
				checkAllLogs(battle);
			}
		});
	}

	it('should be one Log per decision point, splitting a turn at a mid-turn switch', () => {
		const battle = common.gen(2).createBattle([[
			{ species: 'jolteon', moves: ['batonpass', 'agility'] },
			{ species: 'snorlax', moves: ['bodyslam'] },
		], [
			{ species: 'cloyster', moves: ['spikes'] },
		]]);
		battle.makeChoices('move agility', 'move spikes');
		battle.makeChoices('move batonpass', 'move spikes');
		const logs = battle.stateLogs;
		// leads, turn 1, turn 2 until Baton Pass asks for a Pokemon
		assert.equal(logs.length, 3);
		assert.equal(logs[2].turn, 2);
		assert.equal(logs[2].requestState, 'switch');
		assert(logs[2].requests.p1.forceSwitch);
		battle.makeChoices('switch 2', '');
		assert.equal(logs.length, 4);
		// the rest of turn 2, the same turn
		assert.equal(logs[3].turn, 2);
		assert.equal(logs[3].requestState, 'move');
		assert.deepEqual(logs[3].events.map(e => e.type).slice(0, 1), ['switch']);
		assert.equal(logs[3].endState.sides[0].pokemon[1].boosts.spe, 2, 'Baton Pass passed the Speed');
	});

	it('should carry on across a save and restore of the battle', () => {
		let battle = common.gen(2).createBattle([[
			{ species: 'snorlax', moves: ['bodyslam'] },
		], [
			{ species: 'blissey', moves: ['seismictoss'] },
		]]);
		battle.makeChoices();
		battle = State.deserializeBattle(JSON.stringify(battle.toJSON()));
		battle.makeChoices();
		const logs = battle.stateLogs;
		assert.equal(logs.length, 3);
		assert.deepEqual(logs[2].startState, logs[1].endState);
		assert.deepEqual(logs[2].endState, snapshotBattle(battle));
		assert(logs[2].events.some(e => e.type === 'move' && e.move === 'Body Slam'));
	});

	it('should send every Log on the battle stream', async () => {
		const streams = getPlayerStreams(new BattleStream());
		const spec = { formatid: 'gen2randombattle', seed: [1, 2, 3, 4] };
		void streams.omniscient.write(`>start ${JSON.stringify(spec)}\n` +
			`>player p1 ${JSON.stringify({ name: 'A', team: Teams.pack(Teams.generate('gen2randombattle', { seed: [1, 1, 1, 1] })) })}\n` +
			`>player p2 ${JSON.stringify({ name: 'B', team: Teams.pack(Teams.generate('gen2randombattle', { seed: [2, 2, 2, 2] })) })}`);
		const { value } = await streams.logs.next();
		const log = JSON.parse(value);
		assert.equal(log.step, 0);
		assert.equal(log.requestState, 'move');
		assert.equal(log.endState.sides[0].pokemon.length, 6);
		assert(log.events.some(e => e.type === 'switch'));
		void streams.omniscient.writeEnd();
	});
});
