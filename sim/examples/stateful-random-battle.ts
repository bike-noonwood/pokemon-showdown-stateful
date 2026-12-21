/**
 * Stateful Random Battle
 * Pokemon Showdown - http://pokemonshowdown.com/
 *
 * Two random AIs play a seeded Gen 2 random battle over a BattleStream, and
 * every stateful Log the battle emits is written out as one JSON array: what a
 * game would receive if it handed all battle state to the simulator.
 *
 * Run it with `node build && node dist/sim/examples/stateful-random-battle [OUTPUT.json]`.
 * The seeds are fixed, so every run gives the same battle.
 *
 * @license MIT
 */

import * as fs from 'fs';
import { BattleStream, getPlayerStreams, Teams } from '..';
import type { Log } from '../battle-log';
import { RandomPlayerAI } from '../tools/random-player-ai';

const FORMAT = 'gen2randombattle';
const SEEDS = {
	battle: '1,2,3,4',
	p1team: '10,20,30,40',
	p2team: '50,60,70,80',
	p1ai: '11,12,13,14',
	p2ai: '21,22,23,24',
} as const;

async function main(output: string) {
	const streams = getPlayerStreams(new BattleStream());
	// mostly attack, sometimes switch, so the log shows both
	const p1 = new RandomPlayerAI(streams.p1, { move: 0.8, seed: SEEDS.p1ai });
	const p2 = new RandomPlayerAI(streams.p2, { move: 0.8, seed: SEEDS.p2ai });
	void p1.start();
	void p2.start();

	const spec = { formatid: FORMAT, seed: SEEDS.battle };
	const p1spec = { name: 'Red', team: Teams.pack(Teams.generate(FORMAT, { seed: SEEDS.p1team })) };
	const p2spec = { name: 'Gold', team: Teams.pack(Teams.generate(FORMAT, { seed: SEEDS.p2team })) };
	void streams.omniscient.write(`>start ${JSON.stringify(spec)}\n` +
		`>player p1 ${JSON.stringify(p1spec)}\n>player p2 ${JSON.stringify(p2spec)}`);

	const logs: Log[] = [];
	for await (const chunk of streams.logs) {
		const log: Log = JSON.parse(chunk);
		const previous = logs[logs.length - 1];
		if (previous && JSON.stringify(previous.endState) !== JSON.stringify(log.startState)) {
			throw new Error(`Log ${log.step} does not start where Log ${previous.step} ended`);
		}
		logs.push(log);
		if (log.requestState === '') break;
	}
	void streams.omniscient.writeEnd();

	fs.writeFileSync(output, JSON.stringify(logs, null, '\t') + '\n');
	const last = logs[logs.length - 1].endState;
	console.log(`${logs.length} Logs over ${last.turn} turns, won by ${last.winner || "no one (a tie)"}; written to ${output}`);
}

main(process.argv[2] || 'stateful-random-battle.json').catch(err => {
	console.error(err);
	process.exit(1);
});
