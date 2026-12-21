'use strict';

const assert = require('./../../assert');
const common = require('./../../common');
const { parseProtocolLine, formatProtocolLine, IGNORED_TYPES } = require('./../../../dist/sim/battle-events');
const { playRandomBattle } = require('./../../random-player');

/** Pokemon arguments, kwargs and the rest of an event, with any ident left as a string */
function unresolvedIdents(event) {
	return JSON.stringify(event).match(/"p[1-4][a-z]?: [^"]*"/g) || [];
}

/** The log's lines as events are made from them: the exact line of each split pair */
function eventLines(battle) {
	const lines = [];
	for (let i = 0; i < battle.log.length; i++) {
		if (battle.log[i].startsWith('|split|')) {
			lines.push([battle.log[i + 1], battle.logIdents[i + 1]]);
			i += 2;
		} else {
			lines.push([battle.log[i], battle.logIdents[i]]);
		}
	}
	return lines.filter(([line]) => !IGNORED_TYPES.has(line.slice(1).split('|')[0]));
}

describe('BattleEvents', () => {
	for (const formatid of ['gen1randombattle', 'gen2randombattle', 'gen9randombattle', 'gen9randomdoublesbattle']) {
		it(`should turn every protocol line into one event and back in ${formatid}`, function () {
			this.timeout(20000);
			for (let i = 1; i <= 5; i++) {
				const battle = playRandomBattle(formatid, [i, i * 7, i * 13, i * 31], () => {});
				const lines = eventLines(battle);
				const events = battle.getEvents();
				assert.equal(events.length, lines.length);
				for (const [j, [line, idents]] of lines.entries()) {
					const event = parseProtocolLine(line, idents);
					assert.deepEqual(events[j], event);
					assert.equal(formatProtocolLine(event), line);
					assert.deepEqual(unresolvedIdents(event), [], line);
				}
			}
		});
	}

	it('should name the Pokemon in kwargs, as for Aftermath', () => {
		const battle = common.createBattle([[
			{ species: 'galvantula', moves: ['lunge'] },
		], [
			{ species: 'shiftry', ability: 'aftermath', moves: ['sleeptalk'] },
		]]);
		const start = battle.log.length;
		battle.makeChoices();
		const attacker = battle.p1.active[0];
		const aftermath = battle.getEvents(start).find(e => e.type === '-damage' && e.kwargs.from === 'ability: Aftermath');
		assert.deepEqual(aftermath.pokemon, { side: 'p1', index: 0, slot: 0, name: 'Galvantula' });
		assert.deepEqual(aftermath.kwargs.of, { side: 'p2', index: 0, slot: 0, name: 'Shiftry' });
		assert.deepEqual(aftermath.hpStatus, { hp: attacker.hp, maxhp: attacker.maxhp, status: '' });
	});

	it('should give exact HP even where the shared log shows a percentage', () => {
		const battle = common.createBattle({ formatid: 'gen2ou' }, [[
			{ species: 'snorlax', moves: ['tackle'] },
		], [
			{ species: 'blissey', moves: ['tackle'] },
		]]);
		const start = battle.log.length;
		battle.makeChoices();
		const blissey = battle.p2.active[0];
		const damage = battle.getEvents(start).find(e => e.type === '-damage' && e.pokemon.side === 'p2');
		assert.deepEqual(damage.hpStatus, { hp: blissey.hp, maxhp: blissey.maxhp, status: '' });
		assert(battle.log.some(line => /^\|-damage\|p2a: Blissey\|\d+\/100$/.test(line)), 'shared line is a percentage');
	});

	it('should show an Illusion by its disguise name but point at the real Pokemon', () => {
		const battle = common.createBattle([[
			{ species: 'zoroark', ability: 'illusion', moves: ['tackle'] },
			{ species: 'blissey', moves: ['softboiled'] },
		], [
			{ species: 'snorlax', moves: ['tackle'] },
		]]);
		const switchIn = battle.getEvents().find(e => e.type === 'switch' && e.pokemon.side === 'p1');
		assert.deepEqual(switchIn.pokemon, { side: 'p1', index: 0, slot: 0, name: 'Blissey' });
		assert.equal(switchIn.details.species, 'Blissey');
	});

	it('should keep a retargeted move pointed at the new target', () => {
		const battle = common.createBattle({ gameType: 'doubles' }, [[
			{ species: 'pikachu', moves: ['thunderbolt'] },
			{ species: 'raichu', ability: 'lightningrod', moves: ['sleeptalk'] },
		], [
			{ species: 'magikarp', moves: ['splash'] },
			{ species: 'feebas', moves: ['splash'] },
		]]);
		const start = battle.log.length;
		battle.makeChoices('move thunderbolt 1, move sleeptalk', 'move splash, move splash');
		const move = battle.getEvents(start).find(e => e.type === 'move' && e.move === 'Thunderbolt');
		assert.deepEqual(move.target, { side: 'p1', index: 1, slot: 1, name: 'Raichu' });
	});
});
