// Run only against a disposable local PostgreSQL cluster with no anon or
// authenticated roles. Example: node supabase/tests/resource-availability-concurrency.mjs 55433
// Creates and removes a test database and the fixture roles in that cluster.
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 5432) {
  throw new Error('Pass the non-default port of a disposable local cluster.');
}
const psql = process.env.WACRM_TEST_PSQL || 'psql';
const base = ['-X', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres'];
const db = `wacrm_availability_race_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const testDir = dirname(fileURLToPath(import.meta.url));
const tempDir = mkdtempSync(join(tmpdir(), 'wacrm-availability-race-'));
const args = (database, ...tail) => [...base, '-d', database, ...tail];
const execute = (database, sql) => {
  const result = spawnSync(psql, args(database, '-t', '-A', '-c', sql), { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || result.error?.message || 'psql failed');
  return result.stdout.trim();
};
const runAsync = (sql) => {
  const child = spawn(psql, args(db, '-c', sql), { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let stderr = '';
  child.stderr.setEncoding('utf8'); child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.stdout.resume();
  return new Promise((resolveResult, reject) => { child.on('error', reject); child.on('close', (status) => resolveResult({ status, stderr })); });
};
const waitForWriter = async () => {
  for (let i = 0; i < 40; i++) {
    if (execute('postgres', "SELECT count(*) FROM pg_stat_activity WHERE datname = '" + db + "' AND application_name = 'wacrm_availability_writer' AND wait_event = 'PgSleep'") === '1') return;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  throw new Error('Timed out waiting for the isolated test writer.');
};
const account = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const resource = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const appointment = `INSERT INTO appointments VALUES ('11111111-aaaa-4aaa-8aaa-bbbbbbbbbbbb','${account}','2030-01-07 12:00+00','2030-01-07 13:00+00','scheduled','${resource}')`;
const block = `INSERT INTO resource_blocks(account_id,resource_id,starts_at,ends_at) VALUES ('${account}','${resource}','2030-01-07 12:30+00','2030-01-07 13:30+00')`;
let created = false;
try {
  if (execute('postgres', "SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated')") !== '0') {
    throw new Error('Fixture roles already exist; use a dedicated empty local cluster.');
  }
  execute('postgres', `CREATE DATABASE "${db}"`); created = true;
  const regression = readFileSync(join(testDir, 'resource-availability-regression.sql'), 'utf8');
  let fixture = regression.slice(0, regression.indexOf('INSERT INTO accounts VALUES'));
  for (const migration of ['049_agenda_resources.sql', '050_resource_availability.sql']) {
    const path = resolve(testDir, '../migrations', migration).replaceAll('\\', '/').replaceAll("'", "''");
    fixture = fixture.replace(`\\ir ../migrations/${migration}`, `\\i '${path}'`);
  }
  fixture += `\nINSERT INTO accounts VALUES ('${account}');\nINSERT INTO business_resources(id,account_id,name) VALUES ('${resource}','${account}','Professional');\nCOMMIT;\n`;
  const fixturePath = join(tempDir, 'fixture.sql'); writeFileSync(fixturePath, fixture);
  const setup = spawnSync(psql, args(db, '-f', fixturePath), { encoding: 'utf8' });
  if (setup.status !== 0) throw new Error(setup.stderr || 'fixture failed');
  for (const [first, second, expected] of [[appointment, block, 'appointment conflicts with block'], [block, appointment, 'resource blocked']]) {
    const writer = runAsync(`SET application_name='wacrm_availability_writer'; BEGIN; ${first}; SELECT pg_sleep(4); COMMIT;`);
    await waitForWriter();
    const conflicting = await runAsync(second);
    const committed = await writer;
    if (committed.status !== 0 || conflicting.status === 0 || !conflicting.stderr.includes(expected)) {
      throw new Error(`Concurrency check failed: ${committed.stderr} ${conflicting.stderr}`);
    }
    execute(db, 'DELETE FROM appointments; DELETE FROM resource_blocks;');
  }
  process.stdout.write('Both appointment/block concurrency checks passed.\n');
} finally {
  if (created) {
    execute('postgres', `DROP DATABASE "${db}" WITH (FORCE)`);
    execute('postgres', 'DROP ROLE IF EXISTS anon, authenticated');
  }
  const fixturePath = join(tempDir, 'fixture.sql');
  if (existsSync(fixturePath)) unlinkSync(fixturePath);
  rmdirSync(tempDir);
}
