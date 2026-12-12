import type { AppSnapshot, OutboxItem } from '../types/gramcare';

/**
 * Merges a freshly fetched server snapshot with any locally preserved offline
 * changes so un-synced patient intake, symptoms, vitals, visits, messages,
 * Q&A replies, care plans, and dose adherence are never overwritten.
 */
export function mergeServerWithLocalOutbox(
  serverData: AppSnapshot,
  localSnap: AppSnapshot,
  outbox: OutboxItem[],
): AppSnapshot {
  if (outbox.length === 0) {
    return serverData;
  }

  const pendingPatientIds = new Set(
    outbox.filter((o) => o.kind === 'triage').map((o) => o.patientId),
  );

  const mergedPatients = serverData.patients.map((sp) => {
    if (pendingPatientIds.has(sp.id)) {
      return localSnap.patients.find((lp) => lp.id === sp.id) || sp;
    }
    return sp;
  });

  for (const lp of localSnap.patients) {
    if (
      (pendingPatientIds.has(lp.id) || lp.syncStatus === 'pending') &&
      !mergedPatients.some((mp) => mp.id === lp.id)
    ) {
      mergedPatients.unshift(lp);
    }
  }

  const serverVisitIds = new Set(serverData.visits.map((v) => v.id));
  const localPendingVisits = localSnap.visits.filter(
    (lv) => pendingPatientIds.has(lv.patientId) && !serverVisitIds.has(lv.id),
  );
  const mergedVisits = [...localPendingVisits, ...serverData.visits];

  const pendingMsgIds = new Set(outbox.filter((o) => o.kind === 'message').map((o) => o.id));
  const mergedMessages = serverData.messages.map((sm) => {
    const localMatch = localSnap.messages.find((lm) => lm.id === sm.id);
    if (
      localMatch &&
      (localMatch.syncStatus === 'pending' ||
        pendingMsgIds.has(`ob-qa-${sm.id}`) ||
        (localMatch.answerText && !sm.answerText))
    ) {
      return localMatch;
    }
    return sm;
  });
  for (const lm of localSnap.messages) {
    if (
      (lm.syncStatus === 'pending' || pendingMsgIds.has(lm.id)) &&
      !mergedMessages.some((m) => m.id === lm.id)
    ) {
      mergedMessages.push(lm);
    }
  }

  const pendingPlanPatientIds = new Set(
    outbox
      .filter((o) => o.kind === 'care_plan' || o.kind === 'adherence')
      .map((o) => o.patientId),
  );
  const mergedCarePlans = serverData.carePlans.map((sc) => {
    if (pendingPlanPatientIds.has(sc.patientId)) {
      return localSnap.carePlans.find((lc) => lc.patientId === sc.patientId) || sc;
    }
    return sc;
  });
  for (const lc of localSnap.carePlans) {
    if (
      pendingPlanPatientIds.has(lc.patientId) &&
      !mergedCarePlans.some((c) => c.patientId === lc.patientId)
    ) {
      mergedCarePlans.unshift(lc);
    }
  }

  return {
    patients: mergedPatients,
    visits: mergedVisits,
    messages: mergedMessages,
    carePlans: mergedCarePlans,
  };
}
