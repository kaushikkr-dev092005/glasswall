import { readFile } from 'node:fs/promises';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, Timestamp } from 'firebase/firestore';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { eventFor } from '../packages/telemetry/events';

let environment: RulesTestEnvironment;
beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId: 'demo-glasswall', firestore: { rules: await readFile('firebase/firestore.rules', 'utf8') },
  });
});
afterAll(async () => environment?.cleanup());

describe('Firestore telemetry ownership and shape', () => {
  it('lets a verified owner create, read, and delete their event only', async () => {
    const id = crypto.randomUUID();
    const path = `users/alice/events/${id}.validate`;
    const event = eventFor({ id, mode: 'live', stage: 'validate', elapsed: 4 });
    const data = { ...event, expireAt: Timestamp.fromMillis(event.at + 86_400_000) };
    const alice = environment.authenticatedContext('alice', { email_verified: true }).firestore();
    const bob = environment.authenticatedContext('bob', { email_verified: true }).firestore();
    const unverified = environment.authenticatedContext('alice', { email_verified: false }).firestore();
    const guest = environment.unauthenticatedContext().firestore();
    await assertSucceeds(setDoc(doc(alice, path), data));
    await assertSucceeds(getDoc(doc(alice, path)));
    await assertFails(getDoc(doc(bob, path)));
    await assertFails(getDoc(doc(unverified, path)));
    await assertFails(getDoc(doc(guest, path)));
    await assertFails(setDoc(doc(bob, path), data));
    await assertFails(deleteDoc(doc(bob, path)));
    await assertSucceeds(deleteDoc(doc(alice, path)));
  });

  it('rejects raw fields, encoded identifiers, invalid counts, long retention and demo values', async () => {
    const alice = environment.authenticatedContext('alice', { email_verified: true }).firestore();
    const id = crypto.randomUUID();
    const event = eventFor({ id, mode: 'live', stage: 'cloud', elapsed: 15, tokens: 28 });
    const data = { ...event, expireAt: Timestamp.fromMillis(event.at + 86_400_000) };
    const ref = doc(alice, `users/alice/events/${id}.cloud`);
    await assertFails(setDoc(ref, { ...data, raw: 'internal account name' }));
    await assertFails(setDoc(ref, { ...data, analysisId: 'internal-account' }));
    await assertFails(setDoc(ref, { ...data, secret: 2 }));
    await assertFails(setDoc(ref, { ...data, mode: 'demo' }));
    await assertFails(setDoc(ref, { ...data, expireAt: Timestamp.fromMillis(event.at + 86_400_000 * 365) }));
    await assertSucceeds(setDoc(ref, data));
    await assertFails(setDoc(ref, { ...data, tokens: 700 }));
    await assertSucceeds(setDoc(ref, data));
  });
});
