import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeSite } from '../../engine/model.js';
import { createProject } from '../../studio/js/project.js';
import { memoryDb } from '../../studio/js/storage.js';

const site = () => normalizeSite({ pages: [{ id: 'home', title: 'Home', sections: [{ type: 'text', id: 's1', heading: 'Secret', body: 'words', access: 'members' }] }] });

test('what is locked stays out of what is saved, is kept on this device, and comes back when the project is opened', async () => {
  // A studio address that is not a web address cannot say where the site lives, so links are written from the root.
  const db = memoryDb();
  const project = createProject({ db, fetch: async () => ({ ok: false }), studioBase: 'not a web address' });
  await project.save(site());
  assert.ok(!JSON.stringify(await db.get('project')).includes('words'));
  assert.equal((await project.members.vault())['s-s1'].section.body, 'words');
  assert.equal((await project.saved()).pages[0].sections[0].body, 'words');
  // Words brought back from the server are added to what is held.
  await project.members.remember({ 's-other': { kind: 'section', section: { type: 'text' } } });
  assert.deepEqual(Object.keys(await project.members.vault()).sort(), ['s-other', 's-s1']);
});
