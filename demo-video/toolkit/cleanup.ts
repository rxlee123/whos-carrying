// Delete the groups the recording created (cascades to members, tasks, evidence, activity).
// Run with bun from this folder, on the machine whose database the app used.
import { db } from '../../src/db.ts';
const ids: string[] = JSON.parse(await Bun.file('created.json').text());
const del = db.query('DELETE FROM groups WHERE id = ?');
for (const id of ids) del.run(id);
const n = (t: string) => (db.query(`SELECT COUNT(*) c FROM ${t}`).get() as { c: number }).c;
console.log('deleted', ids.length, '| left: groups', n('groups'), 'members', n('members'), 'tasks', n('tasks'), 'activity', n('activity'), 'evidence', n('evidence'));
