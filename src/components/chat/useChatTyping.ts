import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { subscribeWoTypingBroadcast, type TypingBroadcastHandle } from '../../lib/chatOps';
import {
  applyTypingEvent,
  canRoleBroadcastTyping,
  pruneExpiredTypers,
  TYPING_EXPIRE_MS,
  TYPING_THROTTLE_MS,
  type ActiveTyperEntry,
} from '../../lib/chatTyping';
import type { UserProfile } from '../../types/app';

interface UseChatTypingParams {
  woId: string;
  user: UserProfile | null;
}

export function useChatTyping({ woId, user }: UseChatTypingParams) {
  const [typersById, setTypersById] = useState<Record<string, ActiveTyperEntry>>({});
  const handleRef = useRef<TypingBroadcastHandle | null>(null);
  const lastEmitMsRef = useRef(0);
  const localStopTimerRef = useRef<number | null>(null);
  const expireTimerRef = useRef<number | null>(null);
  const isLocalTypingRef = useRef(false);

  const userId = user?.id ?? null;
  const userName = user?.fullName || user?.email || 'Pengguna';
  const userRole = user?.role ?? null;
  const canEmit = canRoleBroadcastTyping(userRole);

  const clearLocalStopTimer = useCallback(() => {
    if (localStopTimerRef.current !== null) {
      window.clearTimeout(localStopTimerRef.current);
      localStopTimerRef.current = null;
    }
  }, []);

  const stopTyping = useCallback(() => {
    clearLocalStopTimer();
    if (isLocalTypingRef.current) {
      isLocalTypingRef.current = false;
      lastEmitMsRef.current = 0;
      handleRef.current?.sendTyping(false);
    }
  }, [clearLocalStopTimer]);

  const notifyDraftChanged = useCallback(
    (nextValue: string) => {
      if (!canEmit || !woId) return;
      const hasText = nextValue.trim().length > 0;
      if (!hasText) {
        stopTyping();
        return;
      }

      const now = Date.now();
      if (!isLocalTypingRef.current || now - lastEmitMsRef.current >= TYPING_THROTTLE_MS) {
        isLocalTypingRef.current = true;
        lastEmitMsRef.current = now;
        handleRef.current?.sendTyping(true);
      }

      clearLocalStopTimer();
      localStopTimerRef.current = window.setTimeout(() => {
        localStopTimerRef.current = null;
        if (isLocalTypingRef.current) {
          isLocalTypingRef.current = false;
          handleRef.current?.sendTyping(false);
        }
      }, TYPING_EXPIRE_MS);
    },
    [canEmit, clearLocalStopTimer, stopTyping, woId],
  );

  // Subscribe ke broadcast typing per WO
  useEffect(() => {
    setTypersById({});
    lastEmitMsRef.current = 0;
    isLocalTypingRef.current = false;
    clearLocalStopTimer();

    if (!woId) return;
    const handle = subscribeWoTypingBroadcast({
      woId,
      currentUserId: userId,
      currentUserName: userName,
      currentUserRole: userRole,
      onTypingEvent: (payload) => {
        setTypersById((prev) => applyTypingEvent(prev, payload, Date.now()));
      },
    });
    handleRef.current = handle;

    return () => {
      if (isLocalTypingRef.current) {
        isLocalTypingRef.current = false;
        handle.sendTyping(false);
      }
      clearLocalStopTimer();
      handle.unsubscribe();
      if (handleRef.current === handle) {
        handleRef.current = null;
      }
    };
  }, [woId, userId, userName, userRole, clearLocalStopTimer]);

  // Auto-expire indikator mengetik penerima menggunakan satu timeout dinamis
  useEffect(() => {
    if (expireTimerRef.current !== null) {
      window.clearTimeout(expireTimerRef.current);
      expireTimerRef.current = null;
    }

    const entries = Object.values(typersById);
    if (entries.length === 0) return;

    const earliestExpire = Math.min(...entries.map((e) => e.expiresAtMs));
    const waitMs = Math.max(50, earliestExpire - Date.now() + 20);
    expireTimerRef.current = window.setTimeout(() => {
      expireTimerRef.current = null;
      setTypersById((prev) => pruneExpiredTypers(prev, Date.now()));
    }, waitMs);

    return () => {
      if (expireTimerRef.current !== null) {
        window.clearTimeout(expireTimerRef.current);
        expireTimerRef.current = null;
      }
    };
  }, [typersById]);

  const activeTypers = useMemo(() => Object.values(typersById), [typersById]);

  return { activeTypers, notifyDraftChanged, stopTyping };
}
