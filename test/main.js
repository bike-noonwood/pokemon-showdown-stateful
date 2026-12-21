'use strict';

require('child_process').execSync('node "' + __dirname + '/../build"');

// Preload the globals the server used to set, so sim tests have access to them ASAP
const { Dex } = require('../dist/sim/dex');
const { Teams } = require('../dist/sim/teams');
global.Dex = Dex;
global.toID = Dex.toID;
global.Teams = Teams;
