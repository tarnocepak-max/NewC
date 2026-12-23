import { useCallback, useLayoutEffect, useRef, useState } from 'react';

const NEAR_BOTTOM_THRESHOLD_PX = 96;

interface ScrollAnchorSnapshot {
  scrollHeight: number;
  scrollTop: number;
}

export function useChatScrollAnchor(
  messageCount: number,
  loading: boolean,
  onReachedBottom?: () => void,
) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const forceScrollRef = useRef(true);
  const pendingAnchorRef = useRef<ScrollAnchorSnapshot | null>(null);
  const prevCountRef = useRef(0);
  const [hasUnseenBelow, setHasUnseenBelow] = useState(false);

  const onReachedBottomRef = useRef(onReachedBottom);
  onReachedBottomRef.current = onReachedBottom;

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    const wasNearBottom = isNearBottomRef.current;
    isNearBottomRef.current = true;
    setHasUnseenBelow(false);
    if (!wasNearBottom) {
      onReachedBottomRef.current?.();
    }
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_THRESHOLD_PX;
    const wasNearBottom = isNearBottomRef.current;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setHasUnseenBelow(false);
      if (!wasNearBottom) {
        onReachedBottomRef.current?.();
      }
    }
  }, []);

  const capturePrependAnchor = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    pendingAnchorRef.current = {
      scrollHeight: el.scrollHeight,
      scrollTop: el.scrollTop,
    };
  }, []);

  const clearPrependAnchor = useCallback(() => {
    pendingAnchorRef.current = null;
  }, []);

  const resetForThread = useCallback(() => {
    forceScrollRef.current = true;
    isNearBottomRef.current = true;
    pendingAnchorRef.current = null;
    prevCountRef.current = 0;
    setHasUnseenBelow(false);
  }, []);

  const requestForceScrollBottom = useCallback(() => {
    forceScrollRef.current = true;
  }, []);

  useLayoutEffect(() => {
    if (loading) return;
    const el = scrollContainerRef.current;
    const anchor = pendingAnchorRef.current;

    if (anchor && el) {
      pendingAnchorRef.current = null;
      const heightDiff = el.scrollHeight - anchor.scrollHeight;
      el.scrollTop = anchor.scrollTop + heightDiff;
      prevCountRef.current = messageCount;
      return;
    }

    const grew = messageCount > prevCountRef.current;
    prevCountRef.current = messageCount;

    if (forceScrollRef.current) {
      forceScrollRef.current = false;
      requestAnimationFrame(() => scrollToBottom('auto'));
      return;
    }

    if (grew) {
      if (isNearBottomRef.current) {
        requestAnimationFrame(() => scrollToBottom('smooth'));
      } else {
        setHasUnseenBelow(true);
      }
    }
  }, [messageCount, loading, scrollToBottom]);

  return {
    scrollContainerRef,
    isNearBottomRef,
    hasUnseenBelow,
    scrollToBottom,
    handleScroll,
    capturePrependAnchor,
    clearPrependAnchor,
    resetForThread,
    requestForceScrollBottom,
  };
}
