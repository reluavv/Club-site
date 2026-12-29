import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptBid, auctionProgress, distribute, maxPreferences, multiplier, minimum } from '../src/lib/hackopoly/auctionLogic.ts';

test('the host advances remaining rounds before fallback and never advances a live round', () => {
    const order = distribute(['A', 'B', 'C', 'D'].map(id => ({ id, code: id, title: id })), 2);
    const state = { order, pass: 1, cursor: -1, round: null, complete: false };
    assert.deepEqual(auctionProgress(state), { next: { pass: 1, cursor: 0 }, canAllocate: false });
    assert.deepEqual(auctionProgress({ ...state, cursor: 0, round: { settled: false } }), { next: null, canAllocate: false });
    assert.deepEqual(auctionProgress({ ...state, cursor: 0, round: { settled: true } }), { next: { pass: 1, cursor: 1 }, canAllocate: false });
    assert.deepEqual(auctionProgress({ ...state, cursor: 1, round: { settled: true } }), { next: { pass: 2, cursor: 0 }, canAllocate: false });
    assert.deepEqual(auctionProgress({ ...state, pass: 2, cursor: 1, round: { settled: true } }), { next: null, canAllocate: true });
    assert.deepEqual(auctionProgress({ ...state, order: order.map(slot => ({ ...slot, remaining: 0 })) }), { next: null, canAllocate: true });
    assert.deepEqual(auctionProgress({ ...state, complete: true }), { next: null, canAllocate: false });
});

test('top slots, FIFO ties, displacement, full reservation replacement and exact idle boundary', () => {
    let round = { id: 'p1-0', statementId: 'x', bids: [], slots: 3, pausedMs: null, deadline: 5000, settled: false };
    const bid = (teamId, amount, seq, now) => acceptBid(round, { teamId, alias: teamId, amount, seq }, 100, now);
    assert.equal(bid('A', 9, 1, 100), null);
    assert.equal(bid('A', 101, 1, 100), null);
    assert.equal(bid('A', 20.2, 1, 100), null);
    round = bid('A', 20, 1, 100);
    round = bid('B', 19, 2, 200);
    round = bid('C', 18, 3, 300);
    assert.equal(minimum(round), 19);
    assert.equal(bid('D', 18, 4, 400), null);
    round = bid('D', 21, 4, 400);
    round = bid('C', 20, 5, 500);
    assert.deepEqual(round.bids.map(r => r.teamId), ['D', 'A', 'C']);
    assert.equal(round.deadline, 5500);
    assert.equal(bid('A', 20, 6, 501), null);
    assert.equal(bid('A', 100, 6, 5500), null);
    round = bid('A', 100, 6, 5499);
    assert.equal(round.deadline, 10499);
    assert.deepEqual(round.bids.map(r => r.amount), [100, 21, 20]);
    assert.equal(multiplier(100), 1.2);
    assert.equal(multiplier(15), 1.05);
});
test('capacity and deterministic maximum-preference matching', () => {
    const statements = ['A', 'B', 'C', 'D'].map(id => ({ id, code: id, title: id }));
    assert.deepEqual(distribute(statements, 14).map(slot => slot.capacity), [4, 4, 3, 3]);
    assert.deepEqual(distribute(statements, 1).map(slot => slot.capacity), [1, 0, 0, 0]);
    const preferences = [['A', 'B', 'C', 'D'], ['A', 'D', 'C', 'B'], [], ['A', 'B', 'C', 'D']];
    const result = maxPreferences(preferences, ['A', 'A', 'B', 'C']);
    assert.equal(result[1], 'A');
    assert.equal(result[2], 'C');
    assert.deepEqual([...result].sort(), ['A', 'A', 'B', 'C']);
    assert.deepEqual(maxPreferences(preferences, ['A', 'A', 'B', 'C']), result);
});
