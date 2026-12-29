import test from 'node:test';
import assert from 'node:assert/strict';
import {
    getAllowedAdminTools,
    highlightToolLabel,
    resolveAdminToolTarget,
    searchAdminTools,
    suggestedAdminTools,
} from '../src/lib/adminTools.ts';

const CTO = { scope: 'admin', isCTO: true, permissions: [] };
const NO_PERMS = { scope: 'admin', isCTO: false, permissions: [] };
const STUDENT_VIEWER = { scope: 'admin', isCTO: false, permissions: ['students.view'] };

test('admin tool catalog respects role and permission access rules', () => {
    const ctoTools = getAllowedAdminTools(CTO, false);
    assert.ok(ctoTools.some(t => t.path === '/admins'));
    assert.ok(ctoTools.some(t => t.path === '/doomsday'));

    const basic = getAllowedAdminTools(NO_PERMS, false);
    assert.ok(basic.some(t => t.path === '/profile'));
    assert.ok(basic.some(t => t.path === '/team'));
    assert.ok(!basic.some(t => t.path === '/admins'));
    assert.ok(!basic.some(t => t.path === '/doomsday'));
    assert.ok(!basic.some(t => t.path === '/students'));

    const viewer = getAllowedAdminTools(STUDENT_VIEWER, false);
    assert.ok(viewer.some(t => t.path === '/students'));
    assert.ok(!viewer.some(t => t.path === '/admins'));

    const former = getAllowedAdminTools({ scope: 'former', isCTO: false, permissions: [] }, true);
    assert.deepEqual(former.map(t => t.path).sort(), ['/ex-core/settings', '/profile']);
    assert.deepEqual(getAllowedAdminTools({ scope: 'onboarding', isCTO: false, permissions: [] }, false), []);
});

test('resolveAdminToolTarget joins workspace base and paths cleanly', () => {
    assert.equal(resolveAdminToolTarget('/workspace', '/'), '/workspace');
    assert.equal(resolveAdminToolTarget('/workspace', '/events'), '/workspace/events');
    assert.equal(resolveAdminToolTarget('/workspace/', '/forms/new'), '/workspace/forms/new');
    assert.equal(resolveAdminToolTarget('', '/profile'), '/profile');
});

test('multi-term, keyword and fuzzy search rank relevant tools first', () => {
    const tools = getAllowedAdminTools(CTO, false);
    assert.deepEqual(searchAdminTools('   ', tools), []);

    const exact = searchAdminTools('dashboard', tools);
    assert.equal(exact[0].tool.path, '/');

    const alias = searchAdminTools('audit', tools);
    assert.ok(alias.some(r => r.tool.path === '/logs'));

    const multi = searchAdminTools('event reg', tools);
    assert.ok(multi.length > 0);
    assert.ok(multi.some(r => r.tool.path === '/events/registrations'));

    const fuzzy = searchAdminTools('mngadm', tools);
    assert.ok(fuzzy.some(r => r.tool.path === '/admins'));

    const limited = searchAdminTools('a', tools, 3);
    assert.ok(limited.length <= 3);

    assert.ok(suggestedAdminTools(tools, 4).length === 4);
});

test('label highlighting marks matched ranges and merges overlaps', () => {
    const parts = highlightToolLabel('Manage Admins', 'man ad');
    assert.equal(parts.map(p => p.text).join(''), 'Manage Admins');
    assert.ok(parts.some(p => p.match && p.text.toLowerCase().includes('man')));
    assert.deepEqual(highlightToolLabel('Events', ''), [{ text: 'Events', match: false }]);
});
