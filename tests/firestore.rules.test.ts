/// <reference types="node" />
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'mehfooz-rules-test';

let testEnv: RulesTestEnvironment;

async function seedUser(
  uid: string,
  displayName: string,
  role: 'citizen' | 'guardian',
  inviteCode: string,
  email = `${uid}@example.com`,
) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', uid), {
      uid,
      displayName,
      email,
      role,
      inviteCode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'user_directory', uid), {
      uid,
      displayName,
      role,
      inviteCode,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'invite_codes', inviteCode), {
      code: inviteCode,
      uid,
      displayName,
      role,
      createdAt: serverTimestamp(),
    });
  });
}

async function seedLink(
  citizenId: string,
  citizenName: string,
  guardianId: string,
  guardianName: string,
  status: 'pending' | 'active' | 'revoked',
) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'guardian_links', `${citizenId}_${guardianId}`), {
      citizenId,
      citizenName,
      guardianId,
      guardianName,
      relationship: 'Family',
      status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
}

async function seedOfficial(uid: string) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'officials', uid), {
      uid,
      label: 'Test Official',
      createdAt: serverTimestamp(),
    });
  });
}

async function seedAdmin(uid: string) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins', uid), {
      uid,
      label: 'Test Admin',
      createdAt: serverTimestamp(),
    });
  });
}

async function seedIncident(reportId: string, reporterId: string, reporterName: string) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'incident_reports', reportId), {
      reporterId,
      reporterName,
      category: 'Poor Lighting',
      title: 'Broken street light',
      description: 'Street light near the corner has been out for three days.',
      area: 'Gulberg III',
      locationText: 'Corner park gate',
      lat: null,
      lng: null,
      locationSource: 'unavailable',
      severity: 'low',
      status: 'New',
      officialNote: '',
      isDemoData: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
}

before(async () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv.cleanup();
});

describe('invite_codes and user_directory', () => {
  it('allows owner to atomically create profile, directory entry, and invite code', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', 'alice'), {
      uid: 'alice',
      displayName: 'Alice',
      email: 'alice@example.com',
      role: 'citizen',
      inviteCode: 'MH-AAA222',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'user_directory', 'alice'), {
      uid: 'alice',
      displayName: 'Alice',
      role: 'citizen',
      inviteCode: 'MH-AAA222',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'invite_codes', 'MH-AAA222'), {
      code: 'MH-AAA222',
      uid: 'alice',
      displayName: 'Alice',
      role: 'citizen',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });

  it('allows signed-in get of invite_codes/{code} and user_directory/{uid}, denies list on both', async () => {
    await seedUser('guard1', 'Guard One', 'guardian', 'MH-GRD222');
    const aliceDb = testEnv.authenticatedContext('alice').firestore();

    const codeSnap = await assertSucceeds(getDoc(doc(aliceDb, 'invite_codes', 'MH-GRD222')));
    assert.equal(codeSnap.exists(), true);
    await assertSucceeds(getDoc(doc(aliceDb, 'user_directory', 'guard1')));

    await assertFails(getDocs(collection(aliceDb, 'invite_codes')));
    await assertFails(getDocs(collection(aliceDb, 'user_directory')));
    await assertFails(
      getDocs(query(collection(aliceDb, 'user_directory'), where('inviteCode', '==', 'MH-GRD222'))),
    );
  });

  it('denies spoofing, overwriting, updating, or deleting invite_codes', async () => {
    await seedUser('alice', 'Alice', 'citizen', 'MH-ALC222');
    await seedUser('mallory', 'Mallory', 'guardian', 'MH-MAL222');
    const malloryDb = testEnv.authenticatedContext('mallory').firestore();

    // Overwrite Alice's code
    await assertFails(
      setDoc(doc(malloryDb, 'invite_codes', 'MH-ALC222'), {
        code: 'MH-ALC222',
        uid: 'mallory',
        displayName: 'Mallory',
        role: 'guardian',
        createdAt: serverTimestamp(),
      }),
    );

    // Create code not matching Mallory's profile
    await assertFails(
      setDoc(doc(malloryDb, 'invite_codes', 'MH-FAKE99'), {
        code: 'MH-FAKE99',
        uid: 'mallory',
        displayName: 'Mallory',
        role: 'guardian',
        createdAt: serverTimestamp(),
      }),
    );

    // Update/delete own code
    await assertFails(
      updateDoc(doc(malloryDb, 'invite_codes', 'MH-MAL222'), {
        displayName: 'Renamed',
      }),
    );
    await assertFails(deleteDoc(doc(malloryDb, 'invite_codes', 'MH-MAL222')));
  });
});

describe('guardian_links', () => {
  it('allows citizen get on nonexistent {citizenId}_{guardianId} link, denies others', async () => {
    await seedUser('c1', 'Citizen One', 'citizen', 'MH-CIT001');
    await seedUser('g1', 'Guardian One', 'guardian', 'MH-GRD001');
    await seedUser('other', 'Other User', 'guardian', 'MH-OTH001');

    const c1Db = testEnv.authenticatedContext('c1').firestore();
    const g1Db = testEnv.authenticatedContext('g1').firestore();
    const otherDb = testEnv.authenticatedContext('other').firestore();

    const snap = await assertSucceeds(getDoc(doc(c1Db, 'guardian_links', 'c1_g1')));
    assert.equal(snap.exists(), false);
    await assertFails(getDoc(doc(g1Db, 'guardian_links', 'c1_g1')));
    await assertFails(getDoc(doc(otherDb, 'guardian_links', 'c1_g1')));
  });

  it('allows deterministic ID create with pending status and matching names, denies random ID or spoofed names', async () => {
    await seedUser('c1', 'Citizen One', 'citizen', 'MH-CIT001');
    await seedUser('g1', 'Guardian One', 'guardian', 'MH-GRD001');
    const c1Db = testEnv.authenticatedContext('c1').firestore();

    // Random ID denied
    await assertFails(
      setDoc(doc(c1Db, 'guardian_links', 'randomLinkId123'), {
        citizenId: 'c1',
        citizenName: 'Citizen One',
        guardianId: 'g1',
        guardianName: 'Guardian One',
        relationship: 'Parent',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Spoofed citizenName denied
    await assertFails(
      setDoc(doc(c1Db, 'guardian_links', 'c1_g1'), {
        citizenId: 'c1',
        citizenName: 'Fake Name',
        guardianId: 'g1',
        guardianName: 'Guardian One',
        relationship: 'Parent',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Valid deterministic create + guardian_request notification in one batch
    const batch = writeBatch(c1Db);
    batch.set(doc(c1Db, 'guardian_links', 'c1_g1'), {
      citizenId: 'c1',
      citizenName: 'Citizen One',
      guardianId: 'g1',
      guardianName: 'Guardian One',
      relationship: 'Parent',
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(c1Db, 'notifications', 'n_req_1'), {
      recipientId: 'g1',
      senderId: 'c1',
      senderName: 'Citizen One',
      type: 'guardian_request',
      title: 'Link request',
      body: 'Please be my guardian.',
      relatedId: 'c1_g1',
      read: false,
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });

  it('allows only that guardian to transition pending -> active (denies citizen, stranger, and admin)', async () => {
    await seedUser('c1', 'Citizen One', 'citizen', 'MH-CIT001');
    await seedUser('g1', 'Guardian One', 'guardian', 'MH-GRD001');
    await seedUser('other', 'Other User', 'guardian', 'MH-OTH001');
    await seedUser('admin1', 'Admin User', 'guardian', 'MH-ADM001');
    await seedAdmin('admin1');
    await seedLink('c1', 'Citizen One', 'g1', 'Guardian One', 'pending');

    const c1Db = testEnv.authenticatedContext('c1').firestore();
    const otherDb = testEnv.authenticatedContext('other').firestore();
    const adminDb = testEnv.authenticatedContext('admin1').firestore();
    const g1Db = testEnv.authenticatedContext('g1').firestore();

    await assertFails(
      updateDoc(doc(c1Db, 'guardian_links', 'c1_g1'), {
        status: 'active',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(otherDb, 'guardian_links', 'c1_g1'), {
        status: 'active',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(adminDb, 'guardian_links', 'c1_g1'), {
        status: 'active',
        updatedAt: serverTimestamp(),
      }),
    );

    const acceptBatch = writeBatch(g1Db);
    acceptBatch.update(doc(g1Db, 'guardian_links', 'c1_g1'), {
      status: 'active',
      updatedAt: serverTimestamp(),
    });
    acceptBatch.set(doc(g1Db, 'notifications', 'n_acc_1'), {
      recipientId: 'c1',
      senderId: 'g1',
      senderName: 'Guardian One',
      type: 'guardian_accepted',
      title: 'Accepted',
      body: 'Guardian accepted your request.',
      relatedId: 'c1_g1',
      read: false,
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(acceptBatch.commit());
  });
});

describe('emergency_events and notifications', () => {
  it('allows SOS batch with 5 active guardians + 5 sos_alert notifications within rule doc-access limits', async () => {
    await seedUser('c1', 'Citizen One', 'citizen', 'MH-CIT001');
    const guardianIds = ['g1', 'g2', 'g3', 'g4', 'g5'];
    for (let i = 0; i < guardianIds.length; i++) {
      const gid = guardianIds[i];
      await seedUser(gid, `Guardian ${i + 1}`, 'guardian', `MH-GRD00${i + 1}`);
      await seedLink('c1', 'Citizen One', gid, `Guardian ${i + 1}`, 'active');
    }

    const c1Db = testEnv.authenticatedContext('c1').firestore();
    const batch = writeBatch(c1Db);
    batch.set(doc(c1Db, 'emergency_events', 'ev_five'), {
      citizenId: 'c1',
      citizenName: 'Citizen One',
      guardianIds,
      status: 'active',
      lat: null,
      lng: null,
      locationSource: 'unavailable',
      locationText: 'Location unavailable',
      note: 'Test 5 guardians',
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    for (const gid of guardianIds) {
      batch.set(doc(c1Db, 'notifications', `n_${gid}`), {
        recipientId: gid,
        senderId: 'c1',
        senderName: 'Citizen One',
        type: 'sos_alert',
        title: 'SOS Alert',
        body: 'In-app demo SOS triggered.',
        relatedId: 'ev_five',
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await assertSucceeds(batch.commit());
  });

  it('denies >5 guardians, inactive/unlinked guardians, and spoofed citizenName/acknowledgedByName', async () => {
    await seedUser('c1', 'Citizen One', 'citizen', 'MH-CIT001');
    for (let i = 1; i <= 6; i++) {
      await seedUser(`g${i}`, `Guardian ${i}`, 'guardian', `MH-GRD00${i}`);
      await seedLink('c1', 'Citizen One', `g${i}`, `Guardian ${i}`, i === 6 ? 'pending' : 'active');
    }
    await seedUser('stranger', 'Stranger', 'guardian', 'MH-STR001');
    await seedLink('c1', 'Citizen One', 'stranger', 'Stranger', 'revoked');

    const c1Db = testEnv.authenticatedContext('c1').firestore();

    // 6 guardians exceeds max 5
    await assertFails(
      setDoc(doc(c1Db, 'emergency_events', 'ev_six'), {
        citizenId: 'c1',
        citizenName: 'Citizen One',
        guardianIds: ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'],
        status: 'active',
        lat: null,
        lng: null,
        locationSource: 'unavailable',
        locationText: 'Test',
        note: '',
        isDemo: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Revoked guardian in guardianIds[4] denied
    await assertFails(
      setDoc(doc(c1Db, 'emergency_events', 'ev_revoked'), {
        citizenId: 'c1',
        citizenName: 'Citizen One',
        guardianIds: ['g1', 'g2', 'g3', 'g4', 'stranger'],
        status: 'active',
        lat: null,
        lng: null,
        locationSource: 'unavailable',
        locationText: 'Test',
        note: '',
        isDemo: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Spoofed citizenName denied
    await assertFails(
      setDoc(doc(c1Db, 'emergency_events', 'ev_spoof'), {
        citizenId: 'c1',
        citizenName: 'Not Citizen One',
        guardianIds: ['g1'],
        status: 'active',
        lat: null,
        lng: null,
        locationSource: 'unavailable',
        locationText: 'Test',
        note: '',
        isDemo: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Create valid event then test acknowledge with spoofed name vs valid name
    await assertSucceeds(
      setDoc(doc(c1Db, 'emergency_events', 'ev_ok'), {
        citizenId: 'c1',
        citizenName: 'Citizen One',
        guardianIds: ['g1'],
        status: 'active',
        lat: null,
        lng: null,
        locationSource: 'unavailable',
        locationText: 'Test',
        note: '',
        isDemo: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    const g1Db = testEnv.authenticatedContext('g1').firestore();
    await assertFails(
      updateDoc(doc(g1Db, 'emergency_events', 'ev_ok'), {
        status: 'acknowledged',
        acknowledgedById: 'g1',
        acknowledgedByName: 'Spoofed Guardian',
        acknowledgedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    const ackBatch = writeBatch(g1Db);
    ackBatch.update(doc(g1Db, 'emergency_events', 'ev_ok'), {
      status: 'acknowledged',
      acknowledgedById: 'g1',
      acknowledgedByName: 'Guardian 1',
      acknowledgedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    ackBatch.set(doc(g1Db, 'notifications', 'n_ack_ev'), {
      recipientId: 'c1',
      senderId: 'g1',
      senderName: 'Guardian 1',
      type: 'sos_acknowledged',
      title: 'SOS Acknowledged',
      body: 'Guardian 1 acknowledged your SOS.',
      relatedId: 'ev_ok',
      read: false,
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(ackBatch.commit());
  });

  it('denies forged notifications and enforces official-only incident_update', async () => {
    await seedUser('c1', 'Citizen One', 'citizen', 'MH-CIT001');
    await seedUser('g1', 'Guardian One', 'guardian', 'MH-GRD001');
    await seedUser('off1', 'Official One', 'citizen', 'MH-OFF001');
    await seedOfficial('off1');
    await seedLink('c1', 'Citizen One', 'g1', 'Guardian One', 'active');
    await seedIncident('rep1', 'c1', 'Citizen One');

    const c1Db = testEnv.authenticatedContext('c1').firestore();
    const g1Db = testEnv.authenticatedContext('g1').firestore();
    const off1Db = testEnv.authenticatedContext('off1').firestore();

    // Fake sos_alert with nonexistent event
    await assertFails(
      setDoc(doc(c1Db, 'notifications', 'n_fake_sos'), {
        recipientId: 'g1',
        senderId: 'c1',
        senderName: 'Citizen One',
        type: 'sos_alert',
        title: 'Fake SOS',
        body: 'No event exists.',
        relatedId: 'missing_ev',
        read: false,
        createdAt: serverTimestamp(),
      }),
    );

    // Wrong direction: guardian sending guardian_request to citizen on active link
    await assertFails(
      setDoc(doc(g1Db, 'notifications', 'n_wrong_dir'), {
        recipientId: 'c1',
        senderId: 'g1',
        senderName: 'Guardian One',
        type: 'guardian_request',
        title: 'Fake request',
        body: 'Wrong direction.',
        relatedId: 'c1_g1',
        read: false,
        createdAt: serverTimestamp(),
      }),
    );

    // Spoofed senderName
    await assertFails(
      setDoc(doc(g1Db, 'notifications', 'n_spoof_name'), {
        recipientId: 'c1',
        senderId: 'g1',
        senderName: 'Police Chief',
        type: 'guardian_accepted',
        title: 'Accepted',
        body: 'Spoofed sender name.',
        relatedId: 'c1_g1',
        read: false,
        createdAt: serverTimestamp(),
      }),
    );

    // Non-official sending incident_update denied
    await assertFails(
      setDoc(doc(g1Db, 'notifications', 'n_inc_denied'), {
        recipientId: 'c1',
        senderId: 'g1',
        senderName: 'Guardian One',
        type: 'incident_update',
        title: 'Report Updated',
        body: 'Fake official note.',
        relatedId: 'rep1',
        read: false,
        createdAt: serverTimestamp(),
      }),
    );

    // Official sending incident_update to wrong recipient denied
    await assertFails(
      setDoc(doc(off1Db, 'notifications', 'n_inc_wrong_recip'), {
        recipientId: 'g1',
        senderId: 'off1',
        senderName: 'Official One',
        type: 'incident_update',
        title: 'Report Updated',
        body: 'Wrong recipient.',
        relatedId: 'rep1',
        read: false,
        createdAt: serverTimestamp(),
      }),
    );

    // Official sending incident_update to actual reporter allowed
    await assertSucceeds(
      setDoc(doc(off1Db, 'notifications', 'n_inc_ok'), {
        recipientId: 'c1',
        senderId: 'off1',
        senderName: 'Official One',
        type: 'incident_update',
        title: 'Report Updated',
        body: 'Your report is under review.',
        relatedId: 'rep1',
        read: false,
        createdAt: serverTimestamp(),
      }),
    );
  });

  it('allows only linked guardians to record delivered/seen once and blocks early or guardian escalation', async () => {
    await seedUser('c1', 'Citizen One', 'citizen', 'MH-CIT001');
    await seedUser('g1', 'Guardian One', 'guardian', 'MH-GRD001');
    await seedUser('stranger', 'Stranger', 'guardian', 'MH-STR001');
    await seedLink('c1', 'Citizen One', 'g1', 'Guardian One', 'active');

    const c1Db = testEnv.authenticatedContext('c1').firestore();
    const g1Db = testEnv.authenticatedContext('g1').firestore();
    const strangerDb = testEnv.authenticatedContext('stranger').firestore();

    await assertSucceeds(
      setDoc(doc(c1Db, 'emergency_events', 'ev_timeline'), {
        citizenId: 'c1',
        citizenName: 'Citizen One',
        guardianIds: ['g1'],
        status: 'active',
        lat: null,
        lng: null,
        locationSource: 'unavailable',
        locationText: 'Test timeline',
        note: '',
        isDemo: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Citizen and stranger cannot set delivered/seen
    await assertFails(
      updateDoc(doc(c1Db, 'emergency_events', 'ev_timeline'), {
        deliveredAt: serverTimestamp(),
        deliveredById: 'c1',
        deliveredByName: 'Citizen One',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(strangerDb, 'emergency_events', 'ev_timeline'), {
        deliveredAt: serverTimestamp(),
        deliveredById: 'stranger',
        deliveredByName: 'Stranger',
        updatedAt: serverTimestamp(),
      }),
    );

    // Linked guardian cannot spoof deliveredByName
    await assertFails(
      updateDoc(doc(g1Db, 'emergency_events', 'ev_timeline'), {
        deliveredAt: serverTimestamp(),
        deliveredById: 'g1',
        deliveredByName: 'Fake Guardian',
        updatedAt: serverTimestamp(),
      }),
    );

    // Linked guardian records delivered & seen
    await assertSucceeds(
      updateDoc(doc(g1Db, 'emergency_events', 'ev_timeline'), {
        deliveredAt: serverTimestamp(),
        deliveredById: 'g1',
        deliveredByName: 'Guardian One',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(g1Db, 'emergency_events', 'ev_timeline'), {
        seenAt: serverTimestamp(),
        seenById: 'g1',
        seenByName: 'Guardian One',
        updatedAt: serverTimestamp(),
      }),
    );

    // Overwriting deliveredAt once set is denied
    await assertFails(
      updateDoc(doc(g1Db, 'emergency_events', 'ev_timeline'), {
        deliveredAt: serverTimestamp(),
        deliveredById: 'g1',
        deliveredByName: 'Guardian One',
        updatedAt: serverTimestamp(),
      }),
    );

    // Escalation denied before 60s and denied for guardian
    await assertFails(
      updateDoc(doc(c1Db, 'emergency_events', 'ev_timeline'), {
        escalated: true,
        escalatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(g1Db, 'emergency_events', 'ev_timeline'), {
        escalated: true,
        escalatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });
});
