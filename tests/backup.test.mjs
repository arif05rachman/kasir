import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

test('backup SQLite aktif utuh, terbatas aksesnya, dan tidak menimpa tujuan', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aka-backup-'));
  const source = join(dir, 'source.sqlite'), destination = join(dir, 'copy.sqlite');
  const db = new DatabaseSync(source);
  try {
    db.exec('PRAGMA journal_mode=WAL; CREATE TABLE test (id INTEGER PRIMARY KEY, value TEXT)');
    db.prepare('INSERT INTO test(value) VALUES (?)').run('transaksi aktif');
    const run = spawnSync(process.execPath, ['tools/backup.mjs', destination], { env: { ...process.env, DB_PATH: source }, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const copy = new DatabaseSync(destination, { readOnly: true });
    try {
      assert.equal(copy.prepare('SELECT value FROM test').get().value, 'transaksi aktif');
      assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    } finally { copy.close(); }
    assert.equal((await stat(destination)).mode & 0o777, 0o600);
    const again = spawnSync(process.execPath, ['tools/backup.mjs', destination], { env: { ...process.env, DB_PATH: source }, encoding: 'utf8' });
    assert.notEqual(again.status, 0, 'backup existing tidak boleh ditimpa');
  } finally { db.close(); await rm(dir, { recursive: true, force: true }); }
});
