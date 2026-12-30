import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptBid, auctionCapacities, auctionProgress, distribute, maxPreferences, multiplier, bidBase } from '../src/lib/hackopoly/auctionLogic.ts';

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

const roundFixture = () => ({ id: 'p1-0', statementId: 'x', bids: [], slots: 3, pausedMs: null, deadline: 10000, settled: false });

test('fixed opening price and first-come opening slots before competitive bids', () => {
    const round = roundFixture();
    const bid = (amount, wallet = 100) => acceptBid(round, { teamId: 'A', alias: 'A', amount, seq: 1 }, wallet, 100);
    assert.equal(bidBase(round), 9);
    assert.equal(bid(10).highestBid, 10);
    for (const amount of [11, 12, 13, 14]) assert.equal(bid(amount), null);
    for (const amount of [9, 15, 10.5, 101]) assert.equal(bid(amount), null);
    assert.equal(bid(10, 9), null);
    const open = bid(10);
    const claim = (state, teamId, seq) => acceptBid(state, { teamId, alias: teamId, amount: 10, seq }, 100, 200, true);
    assert.equal(claim(open, 'A', 2), null);
    const second = claim(open, 'B', 2);
    assert.deepEqual(second.bids.map(item => item.teamId), ['A', 'B']);
    const competing = acceptBid(second, { teamId: 'C', alias: 'C', amount: 11, seq: 3 }, 100, 300);
    assert.equal(claim(competing, 'D', 4), null);
});

test('top distinct bidders, reservation replacement, displacement and the exact idle boundary', () => {
    let round = roundFixture();
    const bid = (teamId, amount, seq, now, wallet = 100) => acceptBid(round, { teamId, alias: teamId, amount, seq }, wallet, now);
    round = bid('A', 10, 1, 100);
    assert.equal(bid('B', 10, 2, 200), null, 'Ties lose even with vacant slots');
    round = bid('B', 13, 2, 200);
    round = bid('C', 18, 3, 300);
    round = bid('A', 19, 4, 400, 19);
    assert.deepEqual(round.bids.map(r => r.teamId), ['A', 'C', 'B']);
    round = bid('D', 20, 5, 500);
    assert.deepEqual(round.bids.map(r => r.teamId), ['D', 'A', 'C']);
    assert.equal(round.deadline, 10500);
    assert.equal(bid('A', 26, 6, 501), null);
    assert.equal(bid('A', 21, 6, 10500), null);
    round = bid('A', 21, 6, 10499);
    assert.equal(round.deadline, 20499);
    assert.deepEqual(round.bids.map(r => r.amount), [21, 20, 18]);
    assert.equal(bidBase({ ...round, bids: round.bids.slice(1) }), 21, 'Withdrawing the highest bidder does not lower the price');
    const configured = auctionCapacities([{ id: 'A', title: 'A', code: 'A', configuredSlots: 5 }, { id: 'B', title: 'B', code: 'B' }], 9, null);
    assert.deepEqual(configured.map(slot => slot.capacity), [5, 4]);
    assert.deepEqual(auctionCapacities([{ id: 'A', title: 'A', code: 'A', configuredSlots: 5 }, { id: 'B', title: 'B', code: 'B' }], 4, 3).map(slot => slot.capacity), [5, 3]);
    assert.deepEqual(maxPreferences([["y"]], ["x", "y", "z"]), ["y"]);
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
