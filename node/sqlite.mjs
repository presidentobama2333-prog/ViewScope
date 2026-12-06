import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

class BoundStatement {
  constructor(db, sql, values = []) {
    this.db = db;
    this.sql = sql;
    this.values = values;
  }

  bind(...values) { return new BoundStatement(this.db, this.sql, values); }

  async first(column) {
    const row = this.db.prepare(this.sql).get(...this.values);
    if (!row) return null;
    return column === undefined ? row : row[column];
  }

  async all() {
    return { results: this.db.prepare(this.sql).all(...this.values), success: true };
  }

  execute() {
    const result = this.db.prepare(this.sql).run(...this.values);
    return { meta: { changes: Number(result.changes) }, success: true };
  }

  async run() { return this.execute(); }
}

function transaction(db, callback) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const value = callback();
    db.exec('COMMIT');
    return value;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function openDatabase(path, directory = new URL('../db/migrations/', import.meta.url)) {
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON');
    db.exec('CREATE TABLE IF NOT EXISTS node_migrations (name TEXT PRIMARY KEY)');
    for (const name of readdirSync(directory).filter(n => /^\d+_.*\.sql$/.test(n)).sort()) {
      transaction(db, () => {
        if (db.prepare('SELECT 1 FROM node_migrations WHERE name=?').get(name)) return;
        db.exec(readFileSync(new URL(name, directory), 'utf8'));
        db.prepare('INSERT INTO node_migrations VALUES (?)').run(name);
      });
    }
  } catch (error) {
    db.close();
    throw error;
  }
  return {
    prepare: sql => new BoundStatement(db, sql),
    async batch(statements) {
      return transaction(db, () => statements.map(statement => {
        if (!(statement instanceof BoundStatement) || statement.db !== db) throw new TypeError('Invalid database batch');
        return statement.execute();
      }));
    },
    close: () => db.close()
  };
}
