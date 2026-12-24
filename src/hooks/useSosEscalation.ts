import { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { SOS_ESCALATION_SECONDS, type EmergencyEvent } from '../types/mehfooz';

/**
 * Tracks a live 1-second clock for active unescalated SOS events and automatically
 * marks them escalated once 60 seconds have passed without acknowledgement.
 *
 * Runs only while the citizen app is open in the browser.
 */
export function useSosEscalation(
  events: EmergencyEvent[],
  pendingEventIds: Set<string>,
  citizenUid?: string,
) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const attemptingRef = useRef<Set<string>>(new Set());
  const retryAfterRef = useRef<Map<string, number>>(new Map());

  const activeUnescalated = events.filter(
    (ev) =>
      ev.status === 'active' &&
      !ev.escalated &&
      !ev.escalatedAt &&
      !pendingEventIds.has(ev.id) &&
      typeof ev.createdAt?.toMillis === 'function',
  );
  const hasWaitingEvent = activeUnescalated.length > 0;

  useEffect(() => {
    if (!hasWaitingEvent) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasWaitingEvent]);

  useEffect(() => {
    if (!citizenUid || activeUnescalated.length === 0) return;

    for (const ev of activeUnescalated) {
      if (ev.citizenId !== citizenUid) continue;
      const createdMs = ev.createdAt?.toMillis?.();
      if (!createdMs) continue;
      const elapsedSec = (nowMs - createdMs) / 1000;
      if (elapsedSec < SOS_ESCALATION_SECONDS) continue;

      if (attemptingRef.current.has(ev.id)) continue;
      const nextRetry = retryAfterRef.current.get(ev.id) ?? 0;
      if (nowMs < nextRetry) continue;

      attemptingRef.current.add(ev.id);
      void updateDoc(doc(db, 'emergency_events', ev.id), {
        escalated: true,
        escalatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
        .then(() => {
          retryAfterRef.current.delete(ev.id);
        })
        .catch(() => {
          // Client clock may be slightly ahead of Firestore server time; retry in 5s.
          retryAfterRef.current.set(ev.id, Date.now() + 5000);
        })
        .finally(() => {
          attemptingRef.current.delete(ev.id);
        });
    }
  }, [activeUnescalated, citizenUid, nowMs]);

  return nowMs;
}
