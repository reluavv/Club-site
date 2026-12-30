import { registrationRoster, registrationStatus, rosterIssues, registrationConflicts } from '../src/lib/hackopoly/adminPresentation.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { bannerState, capacityState, nextStage, participantKind, price, rank, scoreResult, windowState } from '../src/lib/hackopoly/logic.ts';
import { decodeEdition, rulesSchema } from '../src/lib/hackopoly/model.ts';
import { hackopolyReturn } from '../src/lib/hackopoly/returnPath.ts';

import { rules } from './hackopoly.fixture.mjs';

test('bounded configuration, versioned pricing and compatible schema reads', () => {
    assert.ok(rulesSchema.safeParse(rules).success);
    for (const change of [{ priceCap: 201 }, { teamMinSize: 5 }, { priceStep: 1.5 }, { weights: { idea: 20, final: 65, board: 14 } }, { allowExternal: false, invitesEnabled: true }])
        assert.equal(rulesSchema.safeParse({ ...rules, ...change }).success, false);
    assert.deepEqual([1, 3, 8].map(count => price(100, count, rules)), [100, 140, 200]);
    assert.equal(decodeEdition({ schemaVersion: 2 }), null);
    assert.deepEqual(decodeEdition({ schemaVersion: 1 }), { schemaVersion: 1 });
});
test('stage order, exact deadline and pause', () => {
    const state = { stage: 'purchase', stageEndsAt: 500, pausedRemainingMs: null, purchasesClosed: false };
    assert.equal(nextStage('interest_closed', 'purchase'), true);
    assert.equal(nextStage('released', 'purchase'), false);
    assert.equal(windowState(state, 'purchase', 499), 'open');
    assert.equal(windowState(state, 'purchase', 500), 'WINDOW_CLOSED');
    assert.equal(windowState({ ...state, pausedRemainingMs: 1 }, 'purchase', 499), 'PAUSED');
    assert.equal(windowState({ ...state, purchasesClosed: true }, 'purchase', 499), 'WINDOW_CLOSED');
});
test('verified eligibility, shared ranks, bounded score and strict returns', () => {
    assert.equal(participantKind('one@example.com', true, false, rules), 'external');
    assert.equal(participantKind('one@example.com', true, false, { ...rules, allowExternal: false }), null);
    assert.equal(participantKind('one@av.students.amrita.edu', true, true, rules), null);
    assert.equal(participantKind('one@AV.STUDENTS.AMRITA.EDU', true, false, rules), 'student');
    assert.deepEqual(rank([0, 20, 20, -1].map(points => ({ points }))).map(row => row.rank), [1, 1, 3, 4]);
    assert.deepEqual(scoreResult(100, 100, 5, 5, 5, rules.weights), { boardComponent: 15, total: 100 });
    assert.equal(scoreResult(50, 50, 10, 0, 20, rules.weights).total, 50);
    assert.equal(hackopolyReturn('/hackopoly/editions/2027-A/dashboard'), '/hackopoly/editions/2027-A/dashboard');
    for (const view of ['statements', 'leaderboard']) {
        const path = `/hackopoly/editions/2027-A/${view}`;
        assert.equal(hackopolyReturn(path), path);
        assert.equal(hackopolyReturn(`${path}?next=//invalid.example`), null);
    }
    for (const path of ['//example.com', '/hackopoly/editions/X/dashboard?next=/evil', '/hackopoly/editions/%2e%2e/dashboard', '/hackopoly/editions/X/dashboard/..']) assert.equal(hackopolyReturn(path), null);
});
test('homepage announcement follows edition visibility, window, stage, and authoritative capacity', () => {
    const edition = { code: '2027-A', name: 'Hackopoly', eventId: 'linked-id', venue: 'Rehearsal hall', startsAt: 1500, timezone: 'Asia/Kolkata',
        rehearsal: false, status: 'published', outcome: null, stage: 'setup', pausedRemainingMs: null };
    const event = { publication: 'published', registrationStatus: 'open', registrationOpensAt: 1000, registrationClosesAt: 1200, maxTeamSize: 4, minTeamSize: 2, maxTeams: 1 };
    assert.equal(bannerState(edition, event, 999, []).state, 'upcoming');
    const open = bannerState(edition, event, 1000, []);
    assert.equal(open.state, 'open');
    assert.equal(open.action, '/events?event=linked-id');
    assert.equal(bannerState(edition, event, 1200, []).state, 'closed');
    assert.equal(bannerState(edition, event, 1100).state, 'check');
    assert.equal(bannerState(edition, event, 1100, [{ status: 'forming', teamName: 'Synthetic' }]).state, 'full');
    assert.equal(capacityState({ ...event, maxTeams: null, maxParticipants: 3 }, [{ status: 'registered', participantIds: ['a', 'b'] }]), 'full');
    assert.equal(bannerState(edition, event, 1100, [{ status: 'waitlisted', teamName: 'Synthetic' }]).state, 'open');
    assert.equal(bannerState({ ...edition, stage: 'interest' }, event, 1100, []).state, 'live');
    assert.equal(bannerState({ ...edition, stage: 'purchase', pausedRemainingMs: 50 }, event, 1100, []).state, 'paused');
    for (const change of [{ rehearsal: true }, { status: 'draft' }, { status: 'archived' }, { stage: 'completed' }, { outcome: 'cancelled' }, { eventId: null }])
        assert.equal(bannerState({ ...edition, ...change }, event, 1100, []), null);
    assert.equal(bannerState(edition, null, 1100), null);
    assert.equal(bannerState(edition, { ...event, publication: 'draft' }, 1100), null);
});

test('admin roster combines all registered members with batched profile contacts and preserves snapshots', () => {
    const data = { userId: 'captain', participantIds: ['captain', 'member', 'extra'], userDetails: { name: 'Original captain', rollNo: 'C01' },
        teamMembers: [{ userId: 'member', name: 'Original member', rollNo: 'M02' }] };
    const profiles = new Map([['captain', { displayName: 'Changed name', email: 'captain@example.test', rollNo: 'changed' }],
        ['member', { email: 'member@example.test', class: 'CSE' }], ['extra', { displayName: 'Extra member' }]]);
    const { members, memberCount, inconsistent } = registrationRoster(data, profiles);
    assert.equal(memberCount, 3);
    assert.equal(inconsistent, false);
    assert.deepEqual(members.map(m => [m.name, m.email, m.rollNo, m.captain]), [
        ['Original captain', 'captain@example.test', 'C01', true], ['Original member', 'member@example.test', 'M02', false], ['Extra member', null, null, false],
    ]);
});

test('admin roster tolerates historical snapshots and flags incomplete or conflicting records', () => {
    const legacy = registrationRoster({ userDetails: { name: 'Historical captain' }, teamMembers: [{ name: 'Historical member' }] });
    assert.equal(legacy.memberCount, 2);
    assert.equal(legacy.members[0].captain, true);
    assert.deepEqual(rosterIssues(legacy.memberCount, 3, 4, false, legacy.inconsistent), ['Incomplete roster: needs 1 more member', 'Captain not linked to an account']);
    const mismatch = registrationRoster({ userId: 'captain', participantIds: ['captain', 'captain'], teamMembers: [{ userId: 'former' }] });
    assert.ok(mismatch.inconsistent);
    assert.ok(rosterIssues(5, 1, 4, true, false).includes('Roster exceeds the 4-member limit'));
    const conflicts = registrationConflicts([
        { id: 'first', name: 'Example', status: 'registered', members: mismatch.members },
        { id: 'second', name: ' example ', status: 'waitlisted', members: mismatch.members },
        { id: 'third', name: 'Example', status: 'cancelled', members: mismatch.members },
    ]);
    assert.equal(conflicts.get('first').size, 2);
    assert.equal(conflicts.has('third'), false);
    assert.equal(registrationStatus('registered', 'pending'), 'Pending review');
    assert.equal(registrationStatus('registered', null), 'Registered');
    assert.equal(registrationStatus('registered', 'approved'), 'Approved');
    assert.equal(registrationStatus('waitlisted', 'pending'), 'Waitlisted');
});
