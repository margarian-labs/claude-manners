#!/usr/bin/env node
import path from 'node:path';
import { Stop, boot, fail, has, one, parseArgs } from './lib/cli.mjs';
import { save } from './lib/state.mjs';
import { cmdBootstrap, cmdRollback, cmdSteps, cmdValues, cmdVerify, cmdVersions } from './lib/cmd-misc.mjs';
import { cmdCatalog, cmdInstall, cmdUpdate } from './lib/cmd-install.mjs';
import { cmdStatus, cmdUninstall } from './lib/cmd-remove.mjs';
import { cmdOffers } from './lib/cmd-offers.mjs';

const COMMANDS = {
  bootstrap: cmdBootstrap,
  catalog: cmdCatalog,
  install: cmdInstall,
  update: cmdUpdate,
  uninstall: cmdUninstall,
  status: cmdStatus,
  rollback: cmdRollback,
  versions: cmdVersions,
  values: cmdValues,
  verify: cmdVerify,
  steps: cmdSteps,
  offers: cmdOffers,
};
const NO_CLONE = new Set(['status', 'uninstall', 'steps']);

function main(argv) {
  let json = argv.includes('--json');
  let result;
  try {
    const a = parseArgs(argv);
    json = has(a, 'json');
    if (!a.cmd || !COMMANDS[a.cmd]) {
      const usage = `usage: sync.mjs <${Object.keys(COMMANDS).join('|')}> [--json] [options]`;
      result = { ...fail(usage), code: 2 };
    } else {
      const b = boot(a, { repo: !NO_CLONE.has(a.cmd) });
      if (a.cmd === 'status') b.repo = one(a, 'repo') ? path.resolve(one(a, 'repo')) : b.state.repo.path;
      try {
        result = COMMANDS[a.cmd](b);
      } finally {
        if (JSON.stringify(b.state.facts) !== b.facts0) save(b.state, b.cfg);
      }
    }
  } catch (e) {
    result = e instanceof Stop ? e.result : fail(e.message);
  }
  process.stdout.write(json ? `${JSON.stringify(result.data)}\n` : `${result.lines.join('\n')}\n`);
  process.exitCode = result.code;
}

delete process.env.MSYS_NO_PATHCONV;
main(process.argv.slice(2));
