// Globals that the simulator's data reads when they are present.
// Showdown's server used to declare these (server/global-variables.d.ts);
// without the server, the test harness or the embedding game sets them.
import type { Dex as DexType } from './dex';
import type { Teams as TeamsType } from './teams';

declare global {
	var Dex: typeof DexType;
	var toID: typeof DexType.toID;
	var Teams: typeof TeamsType;
	/** Optional host settings read by a few formats (Pokemon of the Day, Super Staff Bros). */
	var Config: { [k: string]: any };
}
