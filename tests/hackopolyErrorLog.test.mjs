import assert from 'node:assert/strict';
import test from 'node:test';
import { safeErrorDetails } from '../src/lib/hackopoly/errorLog.ts';

test('reports Firebase code and known failure without document paths or credentials', () => {
    const error = Object.assign(new Error('PERMISSION_DENIED projects/private/databases/private/documents/admins/private; token=secret'), { code: 7 });
    error.stack = `${error.message}\n    at read (C:\\private-home\\project\\editions.ts:83:19)`;
    assert.deepEqual(safeErrorDetails(error), { code: 7, message: 'PERMISSION_DENIED', stack: ['editions.ts:83:19'] });
});

test('reports code-less exceptions without logging arbitrary provider text', () => {
    const error = new TypeError("Cannot read properties of undefined (reading 'private-value')");
    assert.equal(safeErrorDetails(error).code, 'TypeError');
    assert.equal(safeErrorDetails(error).message, 'Cannot read properties of undefined');
    assert.equal(safeErrorDetails(new Error('token=secret')).message, '[unrecognized exception message withheld]');
});
