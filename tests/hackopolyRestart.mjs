// Standalone restart drill: keep Firestore running, lose the web process across
// expiry, and recover the same persisted winning bid without a browser.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { rules } from './hackopoly.fixture.mjs';

export async function verifyAuctionRestart({ origin, secret, stopServer, startServer }) {
    assert.equal(new URL(origin).origin, 'http://127.0.0.1:3428');
    assert.ok(secret.length >= 32);
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8197';
    process.env.METADATA_SERVER_DETECTION = 'none';
    const app = initializeApp({ projectId: 'demo-relu' }, `restart-${randomUUID()}`);
    const db = getFirestore(app, 'demo-db');
    const ref = db.collection('hackopoly').doc(`restart-${randomUUID()}`);
    const room = ref.collection('auctionDomains').doc('drill');
    try {
        const bidAt = Date.now();
        const deadline = bidAt + 10_000;
        const batch = db.batch();
        batch.set(ref, { schemaVersion: 1, code: 'RESTART-DRILL', rehearsal: true, status: 'published', outcome: null, stage: 'released', operationId: null,
            rules: { ...rules, liveAuction: true, startingPoints: 100, maxPurchases: 1, domains: ['drill', 'design', 'systems', 'web'].map(id => ({ id, name: id, description: '' })) } });
        batch.set(ref.collection('teams').doc('winner'), { label: 'RT-001', name: 'Synthetic Restart Team', domainId: 'drill', status: 'active',
            wallet: 100, board: 0, initialWallet: 100, initialBoard: 0, revision: 0, purchaseCount: 0 });
        batch.set(room, { order: [{ id: 'case', title: 'Synthetic restart statement', code: 'S1', capacity: 1, remaining: 1 }], pass: 1,
            cursor: 0, sequence: 1, complete: false, commitment: 'drill-not-for-matching', seed: null, presentation: false, revision: 1,
            round: { id: 'p1-0', statementId: 'case', slots: 1, bids: [{ teamId: 'winner', alias: 'RT-001', amount: 20, seq: 1 }], deadline, pausedMs: null, settled: false } });
        await batch.commit();
        await stopServer();
        assert.ok(Date.now() < deadline, 'Web process did not stop before expiry');
        const settle = () => fetch(`${origin}/api/cron/hackopoly-auction?rehearsal=${ref.id}`, { method: 'POST', headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(20000) });
        await assert.rejects(settle, 'Scheduler should see an unavailable listener while the web process is down');
        await delay(Math.max(0, deadline - Date.now() + 80));
        await startServer();
        const responses = await Promise.all([settle(), settle()]);
        for (const response of responses) assert.equal(response.status, 200);
        const data = await Promise.all(responses.map(response => response.json()));
        const [team, state, ledger, purchases] = await Promise.all([ref.collection('teams').doc('winner').get(), room.get(), ref.collection('ledger').get(), ref.collection('purchases').get()]);
        assert.equal(data.reduce((sum, item) => sum + item.settled, 0), 1);
        assert.equal(team.get('wallet'), 80);
        assert.equal(state.get('round.settled'), true);
        assert.equal(state.get('order')[0].remaining, 0);
        assert.equal(ledger.size, 1);
        assert.equal(ledger.docs[0].get('amount'), -20);
        assert.equal(purchases.size, 1);
        console.log('Standalone restart: stopped before expiry, observed endpoint outage, restarted, then recovered one winning debit with concurrent scheduler requests.');
    } finally {
        await db.recursiveDelete(ref);
        await db.terminate();
        await deleteApp(app);
    }
}
