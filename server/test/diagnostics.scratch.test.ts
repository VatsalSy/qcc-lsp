import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { URI } from 'vscode-uri';
import { defaultSettings, runDiagnostics } from '../src/diagnostics';

const runIfPosix = process.platform === 'win32' ? test.skip : test;

runIfPosix('stages diagnostic input privately and removes compiler intermediates', async () => {
  const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'qcc-lsp-scratch-test-'));
  const fixture = path.join(fixtureRoot, 'diagnostic-fixture');
  const recordFile = path.join(fixtureRoot, 'record.json');
  const sample = 'int sample(void) { return 0; }\n';

  try {
    fs.writeFileSync(fixture, `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const input = process.argv.at(-1);
const cwd = process.cwd();
fs.writeFileSync(path.join(cwd, 'generated-cpp.c'), 'int intermediate;');
fs.writeFileSync(${JSON.stringify(recordFile)}, JSON.stringify({
  cwd, basename: path.basename(input),
  directoryMode: fs.statSync(cwd).mode & 0o777,
  sourceMode: fs.statSync(input).mode & 0o777,
  content: fs.readFileSync(input, 'utf8')
}));
console.error(input + ':1:1: warning: expected diagnostic');
process.exitCode = 1;
`, { mode: 0o700 });

    const diagnostics = await runDiagnostics(
      URI.file(path.join(fixtureRoot, 'sample.c')).toString(),
      sample,
      { ...defaultSettings, qccPath: fixture }
    );
    const record = JSON.parse(fs.readFileSync(recordFile, 'utf8'));

    expect(diagnostics.map(entry => entry.message)).toEqual(['expected diagnostic']);
    expect(record.basename).toBe('basilisk_sample.c');
    expect(record.directoryMode).toBe(0o700);
    expect(record.sourceMode).toBe(0o600);
    expect(record.content).toBe(sample);
    expect(fs.existsSync(record.cwd)).toBe(false);
  } finally {
    fs.rmSync(fixtureRoot, { recursive: true, force: true });
  }
});
