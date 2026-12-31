import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from './helpers.js';
import { SessionStore, isValidSessionId, makeTitle } from '../src/sessions.js';

test('SessionStore creates, saves, reloads, lists and deletes sessions', () => {
  const dir = path.join(makeTempDir(), 'sessions');
  const store = new SessionStore(dir);
  assert.deepEqual(store.list(), []);

  const s = store.create({ title: 'First chat' });
  assert.ok(isValidSessionId(s.id));
  assert.equal(store.get(s.id).title, 'First chat');

  s.messages.push({ role: 'user', content: 'hello' });
  store.save(s);

  // A fresh store instance reads the same JSON from disk.
  const store2 = new SessionStore(dir);
  const loaded = store2.get(s.id);
  assert.equal(loaded.messages.length, 1);
  assert.equal(loaded.messages[0].content, 'hello');
  assert.equal(loaded.pending, null);

  const s2 = store2.create({ title: 'Second chat' });
  const list = store2.list();
  assert.equal(list.length, 2);
  assert.equal(list[0].id, s2.id); // most recently updated first
  assert.equal(list[0].messageCount, 0);
  assert.equal(list[1].messageCount, 1);

  assert.equal(store2.delete(s.id), true);
  assert.equal(store2.get(s.id), null);
  assert.equal(store2.delete(s.id), false);
  assert.equal(store2.list().length, 1);
});

test('SessionStore rejects invalid ids and path traversal', () => {
  const dir = path.join(makeTempDir(), 'sessions');
  const store = new SessionStore(dir);
  assert.equal(isValidSessionId('../evil'), false);
  assert.equal(isValidSessionId('a/b'), false);
  assert.equal(isValidSessionId(''), false);
  assert.equal(store.get('../../etc/passwd'), null);
  assert.equal(store.delete('../x'), false);
  // An invalid requested id falls back to a freshly generated safe id.
  const created = store.create({ id: '../evil' });
  assert.equal(isValidSessionId(created.id), true);
  assert.notEqual(created.id, '../evil');
});

test('makeTitle collapses whitespace and truncates long text', () => {
  assert.equal(makeTitle('  hello   world \n again '), 'hello world again');
  assert.equal(makeTitle(''), 'New chat');
  const long = makeTitle('a'.repeat(100), 20);
  assert.equal(long.length, 20);
  assert.ok(long.endsWith('…'));
});

test('sessions persist as pretty JSON files on disk', () => {
  const dir = path.join(makeTempDir(), 'sessions');
  const store = new SessionStore(dir);
  const s = store.create();
  const file = path.join(dir, `${s.id}.json`);
  assert.ok(fs.existsSync(file));
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(parsed.id, s.id);
  assert.deepEqual(parsed.messages, []);
});
