export interface FloatingMenuPosition {
  left: number;
  width: number;
  maxHeight: number;
  openDirection: 'up' | 'down';
  bottom?: number;
  top?: number;
}

const MIN_MENU_HEIGHT_UP = 112;
const PREFERRED_MENU_HEIGHT = 276;
const MIN_MENU_WIDTH = 256;
const EDGE_MARGIN = 10;
const MENU_GAP = 8;

export function computeDropupPosition(triggerEl: HTMLElement): FloatingMenuPosition {
  const rect = triggerEl.getBoundingClientRect();
  const vv = window.visualViewport;
  const vvTop = vv ? vv.offsetTop : 0;
  const vvHeight = vv ? vv.height : window.innerHeight;
  const vvLeft = vv ? vv.offsetLeft : 0;
  const vvWidth = vv ? vv.width : window.innerWidth;
  const vvBottom = vvTop + vvHeight;

  const spaceAbove = Math.max(0, rect.top - vvTop - EDGE_MARGIN - MENU_GAP);
  const spaceBelow = Math.max(0, vvBottom - rect.bottom - EDGE_MARGIN - MENU_GAP);

  const openUpward = spaceAbove >= MIN_MENU_HEIGHT_UP || spaceAbove >= spaceBelow;
  const availableSpace = openUpward ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(96, Math.min(PREFERRED_MENU_HEIGHT, Math.floor(availableSpace)));

  const desiredWidth = Math.max(rect.width, MIN_MENU_WIDTH);
  const width = Math.min(desiredWidth, Math.max(192, vvWidth - EDGE_MARGIN * 2));
  const maxLeft = vvLeft + vvWidth - width - EDGE_MARGIN;
  const left = Math.max(vvLeft + EDGE_MARGIN, Math.min(rect.left, maxLeft));

  if (openUpward) {
    const bottom = Math.max(EDGE_MARGIN, window.innerHeight - rect.top + MENU_GAP);
    return { left, width, maxHeight, openDirection: 'up', bottom };
  }

  const top = Math.max(vvTop + EDGE_MARGIN, rect.bottom + MENU_GAP);
  return { left, width, maxHeight, openDirection: 'down', top };
}
