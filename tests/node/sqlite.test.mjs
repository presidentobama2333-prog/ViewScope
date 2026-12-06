import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openDatabase } from '../../node/sqlite.mjs';

test('实际磁盘 SQLite 回滚、重复迁移、重启读回', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'viewscope-v13-'));
  const path = join(dir, 'site.db');
  try {
    let db = openDatabase(path);
    await db.prepare('CREATE TABLE probe(id TEXT PRIMARY KEY, value TEXT NOT NULL)').run();
    const insert = db.prepare('INSERT INTO probe VALUES(?,?)');
    await assert.rejects(db.batch([insert.bind('same', 'first'), insert.bind('same', 'duplicate')]));
    assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM probe').first('n'), 0);
    await insert.bind('saved', 'after-rollback').run();
    db.close();
    db = openDatabase(path);
    assert.equal(await db.prepare('SELECT value FROM probe WHERE id=?').bind('saved').first('value'), 'after-rollback');
    assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM node_migrations').first('n'), 7);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
