import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, Image as ImageIcon, Maximize2, RefreshCw, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePresence } from '../context/PresenceContext';
import { addDaysIsoWIB, formatDateTimeWIB, getTodayIsoWIB } from '../lib/date';
import { buildGoogleMapsUrl, formatAccuracy, formatCoords } from '../lib/geo';
import { getEvidenceSignedUrl } from '../lib/installerOps';
import {
  fetchAllStaffDirectory,
  fetchBasecamps,
  fetchEvidencePointsForMap,
  fetchLatestInstallerLocations,
  isLocationFresh,
} from '../lib/opsPrompt6';
import type {
  BasecampRecord,
  ContractorRecord,
  InstallerLastLocation,
  MapEvidencePoint,
  StaffDirectoryRecord,
} from '../types/app';

const DEFAULT_CENTER: [number, number] = [-6.2088, 106.8456];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LABEL_ZOOM_THRESHOLD = 15;

const POPUP_OPTIONS: L.PopupOptions = {
  className: 'mj-map-popup',
  minWidth: 220,
  maxWidth: 296,
  autoPan: true,
  autoPanPaddingTopLeft: [48, 28],
  autoPanPaddingBottomRight: [24, 28],
  closeButton: true,
};

type MarkerCategory =
  | 'installer-online'
  | 'installer-offline'
  | 'evidence-checkin'
  | 'evidence-other'
  | 'basecamp';

// Static inline SVG glyphs (no dynamic user input)
const ICON_PERSON_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>';

const ICON_IMAGE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-4.5-4.5L7 20"/></svg>';

const ICON_BUILDING_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-5h6v5"/><path d="M9 10h.01M15 10h.01"/></svg>';

const ICON_EXTERNAL_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';

function makeMarkerIcon(label: string, category: MarkerCategory): L.DivIcon {
  const safeLabel = escapeHtml(label);
  const isInstaller = category === 'installer-online' || category === 'installer-offline';

  let categoryClass = 'mj-map-pin--evidence is-other';
  let glyphSvg = ICON_IMAGE_SVG;

  if (isInstaller) {
    categoryClass = `mj-map-pin--installer ${category === 'installer-online' ? 'is-online' : 'is-offline'}`;
    glyphSvg = ICON_PERSON_SVG;
  } else if (category === 'evidence-checkin') {
    categoryClass = 'mj-map-pin--evidence is-checkin';
    glyphSvg = ICON_IMAGE_SVG;
  } else if (category === 'basecamp') {
    categoryClass = 'mj-map-pin--basecamp';
    glyphSvg = ICON_BUILDING_SVG;
  }

  const accentEl = isInstaller
    ? '<span class="mj-map-pin-status-dot" aria-hidden="true"></span>'
    : '';
  const stemEl = isInstaller ? '' : '<span class="mj-map-pin-stem" aria-hidden="true"></span>';

  return L.divIcon({
    className: 'mj-map-div-icon',
    html: `<div class="mj-map-pin ${categoryClass}">${accentEl}<div class="mj-map-pin-shell"><span class="mj-map-pin-core"><span class="mj-map-pin-glyph">${glyphSvg}</span></span></div>${stemEl}<span class="mj-map-pin-label">${safeLabel}</span></div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -40],
  });
}

function slotLabel(slot: string, kind: string): string {
  if (kind === 'checkin' || slot === 'customer_house') return 'Rumah';
  if (slot === 'fat_pole') return 'FAT';
  if (slot === 'fat_attenuation') return 'Redaman';
  if (slot === 'fat_port') return 'Port FAT';
  if (slot === 'customer_install') return 'Instalasi';
  if (slot === 'barcode_sn') return 'SN/Barcode';
  if (slot === 'opm') return 'OPM';
  if (slot === 'speedtest') return 'Speedtest';
  if (slot === 'kendala') return 'Kendala';
  return slot || 'Foto';
}

export function MapPage() {
  const { user, accessToken, isPreviewMode } = useAuth();
  const { onlineUserIds } = usePresence();

  const mapSurfaceRef = useRef<HTMLDivElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const markerBaseZRef = useRef<Map<string, number>>(new Map());
  const activeMarkerKeyRef = useRef<string | null>(null);
  const updateLabelVisibilityRef = useRef<() => void>(() => {});

  const [showInstallers, setShowInstallers] = useState(true);
  const [showPhotos, setShowPhotos] = useState(true);
  const [showBasecamps, setShowBasecamps] = useState(true);

  const [dateFrom, setDateFrom] = useState(() => addDaysIsoWIB(getTodayIsoWIB(), -7));
  const [dateTo, setDateTo] = useState(() => getTodayIsoWIB());
  const [contractorFilter, setContractorFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [installerFilter, setInstallerFilter] = useState('');
  const [search, setSearch] = useState('');
  const [listTab, setListTab] = useState<'installer' | 'photo' | 'basecamp'>('installer');

  const [contractors, setContractors] = useState<ContractorRecord[]>([]);
  const [staffList, setStaffList] = useState<StaffDirectoryRecord[]>([]);
  const [locationsMap, setLocationsMap] = useState<Map<string, InstallerLastLocation>>(
    () => new Map(),
  );
  const [evidencePoints, setEvidencePoints] = useState<MapEvidencePoint[]>([]);
  const [basecamps, setBasecamps] = useState<BasecampRecord[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{
    title: string;
    subtitle: string;
    url: string;
    gmapsUrl: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    if (!user || isPreviewMode) return;
    setLoading(true);
    setError(null);

    try {
      const [staffRes, locRes, evRes, bcRes] = await Promise.all([
        fetchAllStaffDirectory(user, accessToken),
        fetchLatestInstallerLocations(600),
        fetchEvidencePointsForMap({ dateFrom, dateTo, limit: 350 }),
        fetchBasecamps(user),
      ]);

      setStaffList(staffRes.staff);
      setContractors(bcRes.contractors.length > 0 ? bcRes.contractors : staffRes.contractors);
      setLocationsMap(locRes.byStaffId);
      setEvidencePoints(evRes.points);
      setBasecamps(bcRes.basecamps);

      const errs = [staffRes.error, locRes.error, evRes.error, bcRes.error].filter(Boolean);
      if (errs.length > 0) setError(errs[0] ?? null);
    } finally {
      setLoading(false);
    }
  }, [accessToken, dateFrom, dateTo, isPreviewMode, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const installerItems = useMemo(() => {
    const nowMs = Date.now();
    const out: Array<{
      id: string;
      staff: StaffDirectoryRecord;
      loc: InstallerLastLocation;
      isOnline: boolean;
      presenceOnline: boolean;
      locationOnline: boolean;
    }> = [];

    for (const staff of staffList) {
      const loc = locationsMap.get(staff.id);
      if (!loc) continue;
      const presenceOnline = onlineUserIds.has(staff.id);
      const locationOnline = isLocationFresh(loc, nowMs);
      out.push({
        id: `inst:${staff.id}`,
        staff,
        loc,
        isOnline: presenceOnline || locationOnline,
        presenceOnline,
        locationOnline,
      });
    }

    return out.sort((a, b) => Number(b.isOnline) - Number(a.isOnline));
  }, [locationsMap, onlineUserIds, staffList]);

  const areaOptions = useMemo(() => {
    const set = new Set<string>();
    for (const bc of basecamps) if (bc.area) set.add(bc.area);
    for (const pt of evidencePoints) if (pt.area) set.add(pt.area);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [basecamps, evidencePoints]);

  const installerOptions = useMemo(() => {
    return staffList
      .filter((s) => s.role === 'installer')
      .sort((a, b) => (a.fullName || a.email).localeCompare(b.fullName || b.email, 'id'));
  }, [staffList]);

  const filteredInstallers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const selectedContractorName =
      contractors.find((c) => c.id === contractorFilter)?.name.toLowerCase() ?? '';
    return installerItems.filter((item) => {
      if (contractorFilter && item.staff.contractorId !== contractorFilter) {
        if (!selectedContractorName || item.staff.contractorName?.toLowerCase() !== selectedContractorName) {
          return false;
        }
      }
      if (installerFilter && item.staff.id !== installerFilter) return false;
      if (q) {
        const hay = `${item.staff.fullName ?? ''} ${item.staff.email} ${item.staff.contractorName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contractorFilter, contractors, installerFilter, installerItems, search]);

  const filteredPhotos = useMemo(() => {
    const q = search.trim().toLowerCase();
    const selectedContractor = contractors.find((c) => c.id === contractorFilter);
    const ctName = selectedContractor?.name.toLowerCase() ?? '';
    const instObj = staffList.find((s) => s.id === installerFilter);
    const instName = (instObj?.fullName ?? '').toLowerCase();
    const instEmail = (instObj?.email ?? '').toLowerCase();

    return evidencePoints.filter((pt) => {
      if (contractorFilter) {
        const ptCt = pt.contractor.toLowerCase();
        if (ptCt !== contractorFilter.toLowerCase() && (!ctName || ptCt !== ctName)) return false;
      }
      if (areaFilter && pt.area.toLowerCase() !== areaFilter.toLowerCase()) return false;
      if (installerFilter) {
        const matchId = pt.installerId && pt.installerId === installerFilter;
        const ptInst = pt.installerName.toLowerCase();
        const matchName = (instName && ptInst === instName) || (instEmail && ptInst === instEmail);
        if (!matchId && !matchName) return false;
      }
      if (q) {
        const hay = `${pt.woNumber} ${pt.customerName} ${pt.installerName} ${pt.contractor} ${pt.area} ${slotLabel(pt.slot, pt.kind)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [areaFilter, contractorFilter, contractors, evidencePoints, installerFilter, search, staffList]);

  const filteredBasecamps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return basecamps.filter((bc) => {
      if (bc.lat === null || bc.lng === null || !bc.active) return false;
      if (contractorFilter && bc.contractorId !== contractorFilter) return false;
      if (areaFilter && bc.area.toLowerCase() !== areaFilter.toLowerCase()) return false;
      if (q) {
        const hay = `${bc.name} ${bc.contractorName ?? ''} ${bc.area} ${bc.address}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [areaFilter, basecamps, contractorFilter, search]);

  const openPhotoModal = useCallback(async (pt: MapEvidencePoint) => {
    const url = await getEvidenceSignedUrl(pt.storagePath);
    if (!url) {
      setError('Foto bukti tidak dapat dimuat dari penyimpanan.');
      return;
    }
    setPhotoPreview({
      title: `${slotLabel(pt.slot, pt.kind)} · WO ${pt.woNumber}`,
      subtitle: `${pt.installerName || 'Installer'} · ${formatDateTimeWIB(pt.createdAt)} · ${formatCoords(pt.lat, pt.lng)}`,
      url,
      gmapsUrl: buildGoogleMapsUrl({ lat: pt.lat, lng: pt.lng }),
    });
  }, []);

  // Init Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      attributionControl: true,
    }).setView(DEFAULT_CENTER, 11);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const updateLabelVisibility = () => {
      const surface = mapSurfaceRef.current;
      if (!surface) return;
      const showZoomLabels = map.getZoom() >= LABEL_ZOOM_THRESHOLD;
      surface.classList.toggle('mj-map-zoom-labels', showZoomLabels);

      const entries = Array.from(markersByIdRef.current.entries());
      if (!showZoomLabels) {
        for (const [, m] of entries) {
          m.getElement()?.querySelector('.mj-map-pin')?.classList.remove('is-label-collided');
        }
        return;
      }

      // Active marker always wins label visibility
      const activeKey = activeMarkerKeyRef.current;
      entries.sort((a, b) => {
        if (a[0] === activeKey) return -1;
        if (b[0] === activeKey) return 1;
        return 0;
      });

      const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      const halfW = 60;
      const labelH = 22;

      for (const [key, m] of entries) {
        const pin = m.getElement()?.querySelector('.mj-map-pin');
        if (!pin) continue;

        if (key === activeKey) {
          pin.classList.remove('is-label-collided');
          const pt = map.latLngToContainerPoint(m.getLatLng());
          placed.push({ x1: pt.x - halfW, y1: pt.y + 2, x2: pt.x + halfW, y2: pt.y + 2 + labelH });
          continue;
        }

        const pt = map.latLngToContainerPoint(m.getLatLng());
        const rect = { x1: pt.x - halfW, y1: pt.y + 2, x2: pt.x + halfW, y2: pt.y + 2 + labelH };
        const collides = placed.some(
          (r) => rect.x1 < r.x2 && rect.x2 > r.x1 && rect.y1 < r.y2 && rect.y2 > r.y1,
        );

        pin.classList.toggle('is-label-collided', collides);
        if (!collides) placed.push(rect);
      }
    };

    updateLabelVisibilityRef.current = updateLabelVisibility;
    map.on('zoomend moveend', updateLabelVisibility);
    updateLabelVisibility();

    const timer = window.setTimeout(() => {
      map.invalidateSize();
      updateLabelVisibility();
    }, 150);

    return () => {
      window.clearTimeout(timer);
      map.off('zoomend moveend', updateLabelVisibility);
      updateLabelVisibilityRef.current = () => {};
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  const fitAllVisible = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const coords: L.LatLngExpression[] = [];

    if (showInstallers) {
      for (const it of filteredInstallers) coords.push([it.loc.lat, it.loc.lng]);
    }
    if (showPhotos) {
      for (const pt of filteredPhotos) coords.push([pt.lat, pt.lng]);
    }
    if (showBasecamps) {
      for (const bc of filteredBasecamps) {
        if (bc.lat !== null && bc.lng !== null) coords.push([bc.lat, bc.lng]);
      }
    }

    if (coords.length === 0) return;
    if (coords.length === 1) {
      map.setView(coords[0], 16);
    } else {
      map.fitBounds(L.latLngBounds(coords), { padding: [40, 40], maxZoom: 17 });
    }
  }, [filteredBasecamps, filteredInstallers, filteredPhotos, showBasecamps, showInstallers, showPhotos]);

  // Sync markers whenever filters/layers change
  useEffect(() => {
    const layerGroup = layerGroupRef.current;
    if (!layerGroup) return;
    layerGroup.clearLayers();
    markersByIdRef.current.clear();
    markerBaseZRef.current.clear();

    const syncActiveClass = (activeKey: string | null) => {
      for (const [k, m] of markersByIdRef.current.entries()) {
        const isActive = k === activeKey;
        m.getElement()?.querySelector('.mj-map-pin')?.classList.toggle('is-active', isActive);
        m.setZIndexOffset(isActive ? 1000 : markerBaseZRef.current.get(k) ?? 0);
      }
    };

    const registerMarker = (
      key: string,
      marker: L.Marker,
      ariaLabel: string,
      baseZOffset: number,
    ) => {
      markerBaseZRef.current.set(key, baseZOffset);
      marker.setZIndexOffset(baseZOffset);

      marker.on('add', () => {
        const el = marker.getElement();
        if (el) {
          el.setAttribute('aria-label', ariaLabel);
          el.setAttribute('title', ariaLabel);
          if (activeMarkerKeyRef.current === key) {
            el.querySelector('.mj-map-pin')?.classList.add('is-active');
          }
        }
      });

      marker.on('popupopen', (ev) => {
        activeMarkerKeyRef.current = key;
        syncActiveClass(key);
        const closeBtn = ev.popup.getElement()?.querySelector('a.leaflet-popup-close-button');
        if (closeBtn) {
          closeBtn.setAttribute('aria-label', 'Tutup detail titik peta');
          closeBtn.setAttribute('title', 'Tutup');
        }
        updateLabelVisibilityRef.current();
      });

      marker.on('popupclose', () => {
        if (activeMarkerKeyRef.current === key) {
          activeMarkerKeyRef.current = null;
          syncActiveClass(null);
          updateLabelVisibilityRef.current();
        }
      });

      marker.addTo(layerGroup);
      markersByIdRef.current.set(key, marker);
    };

    if (showBasecamps) {
      for (const bc of filteredBasecamps) {
        if (bc.lat === null || bc.lng === null) continue;
        const gmapsUrl = buildGoogleMapsUrl({ lat: bc.lat, lng: bc.lng });
        const metaText = `${bc.contractorName || 'Umum'}${bc.area ? ` · ${bc.area}` : ''}`;
        const popupHtml = `
          <div class="mj-map-popup-card">
            <div class="mj-map-popup-header">
              <div class="mj-map-popup-kicker mj-map-popup-kicker--basecamp">${ICON_BUILDING_SVG}<span>Basecamp</span></div>
              <div class="mj-map-popup-title">${escapeHtml(bc.name)}</div>
            </div>
            <div class="mj-map-popup-meta">${escapeHtml(metaText)}</div>
            ${bc.address ? `<div class="mj-map-popup-address">${escapeHtml(bc.address)}</div>` : ''}
            <div class="mj-map-popup-tech">
              <div class="mj-map-popup-coords">${escapeHtml(formatCoords(bc.lat, bc.lng))}</div>
            </div>
            <div class="mj-map-popup-actions">
              <a class="mj-map-btn-secondary" href="${escapeHtml(gmapsUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Buka lokasi basecamp ${escapeHtml(bc.name)} di Google Maps">
                ${ICON_EXTERNAL_SVG}<span>Buka di Google Maps</span>
              </a>
            </div>
          </div>
        `;
        const ariaLabel = `Basecamp ${bc.name}${bc.area ? `, ${bc.area}` : ''}`;
        const marker = L.marker([bc.lat, bc.lng], {
          icon: makeMarkerIcon(`BC · ${bc.name}`, 'basecamp'),
          title: ariaLabel,
          alt: ariaLabel,
        }).bindPopup(popupHtml, POPUP_OPTIONS);
        registerMarker(`bc:${bc.id}`, marker, ariaLabel, 200);
      }
    }

    if (showPhotos) {
      for (const pt of filteredPhotos) {
        const gmapsUrl = buildGoogleMapsUrl({ lat: pt.lat, lng: pt.lng });
        const lbl = slotLabel(pt.slot, pt.kind);
        const isCheckin = pt.kind === 'checkin';
        const metaText = `${pt.installerName || 'Installer'}${pt.area ? ` · ${pt.area}` : ''}`;

        const popupEl = document.createElement('div');
        popupEl.className = 'mj-map-popup-card';
        popupEl.innerHTML = `
          <div class="mj-map-popup-header">
            <div class="mj-map-popup-kicker mj-map-popup-kicker--evidence ${isCheckin ? '' : 'is-other'}">${ICON_IMAGE_SVG}<span>Bukti Foto · ${escapeHtml(lbl)}</span></div>
            <div class="mj-map-popup-title">WO ${escapeHtml(pt.woNumber)}</div>
          </div>
          <div class="mj-map-popup-meta">${escapeHtml(metaText)}</div>
          <div class="mj-map-popup-tech">
            <div class="mj-map-popup-coords">${escapeHtml(formatCoords(pt.lat, pt.lng))} (${escapeHtml(formatAccuracy(pt.accuracyM))})</div>
            <div class="mj-map-popup-time">${escapeHtml(formatDateTimeWIB(pt.createdAt))}</div>
          </div>
        `;
        const actions = document.createElement('div');
        actions.className = 'mj-map-popup-actions';

        const previewBtn = document.createElement('button');
        previewBtn.type = 'button';
        previewBtn.className = 'mj-map-btn-primary';
        previewBtn.setAttribute('aria-label', `Lihat foto bukti ${lbl} untuk WO ${pt.woNumber}`);
        previewBtn.innerHTML = `${ICON_IMAGE_SVG}<span>Lihat Foto</span>`;
        previewBtn.onclick = () => void openPhotoModal(pt);

        const link = document.createElement('a');
        link.href = gmapsUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.className = 'mj-map-btn-secondary';
        link.setAttribute('aria-label', `Buka lokasi bukti foto WO ${pt.woNumber} di Google Maps`);
        link.innerHTML = `${ICON_EXTERNAL_SVG}<span>Google Maps</span>`;

        actions.appendChild(previewBtn);
        actions.appendChild(link);
        popupEl.appendChild(actions);

        const ariaLabel = `Bukti Foto ${lbl}, WO ${pt.woNumber}`;
        const marker = L.marker([pt.lat, pt.lng], {
          icon: makeMarkerIcon(lbl, isCheckin ? 'evidence-checkin' : 'evidence-other'),
          title: ariaLabel,
          alt: ariaLabel,
        }).bindPopup(popupEl, POPUP_OPTIONS);
        registerMarker(`ev:${pt.id}`, marker, ariaLabel, isCheckin ? 150 : 100);
      }
    }

    if (showInstallers) {
      for (const item of filteredInstallers) {
        const displayName = item.staff.fullName || item.staff.email || item.staff.id;
        const shortName = displayName.split(' ').slice(0, 2).join(' ');
        const gmapsUrl = buildGoogleMapsUrl({ lat: item.loc.lat, lng: item.loc.lng });
        const statusText = item.isOnline ? 'Online' : 'Offline';
        const signals = [
          item.presenceOnline ? 'Presence' : null,
          item.locationOnline ? 'GPS ≤5m' : null,
        ]
          .filter(Boolean)
          .join(' + ');

        const popupHtml = `
          <div class="mj-map-popup-card">
            <div class="mj-map-popup-header">
              <div class="mj-map-popup-kicker mj-map-popup-kicker--installer ${item.isOnline ? 'is-online' : ''}">${ICON_PERSON_SVG}<span>Installer</span></div>
              <div class="mj-map-popup-title">${escapeHtml(displayName)}</div>
            </div>
            <div class="mj-map-popup-status-row">
              <span class="mj-map-popup-status-text ${item.isOnline ? 'is-online' : ''}">
                <span class="mj-map-popup-status-dot" aria-hidden="true"></span>
                <span>${escapeHtml(statusText)}</span>
              </span>
              ${signals ? `<span class="mj-map-popup-signal">· ${escapeHtml(signals)}</span>` : ''}
            </div>
            <div class="mj-map-popup-meta">${escapeHtml(item.staff.contractorName || 'Internal')}</div>
            <div class="mj-map-popup-tech">
              <div class="mj-map-popup-coords">${escapeHtml(formatCoords(item.loc.lat, item.loc.lng))} (${escapeHtml(formatAccuracy(item.loc.accuracyM))})</div>
              <div class="mj-map-popup-time">Update: ${escapeHtml(formatDateTimeWIB(item.loc.recordedAt))}</div>
            </div>
            <div class="mj-map-popup-actions">
              <a class="mj-map-btn-secondary" href="${escapeHtml(gmapsUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Buka lokasi installer ${escapeHtml(displayName)} di Google Maps">
                ${ICON_EXTERNAL_SVG}<span>Buka di Google Maps</span>
              </a>
            </div>
          </div>
        `;
        const ariaLabel = `Installer ${displayName}, ${statusText}`;
        const marker = L.marker([item.loc.lat, item.loc.lng], {
          icon: makeMarkerIcon(shortName, item.isOnline ? 'installer-online' : 'installer-offline'),
          title: ariaLabel,
          alt: ariaLabel,
        }).bindPopup(popupHtml, POPUP_OPTIONS);
        registerMarker(`inst:${item.staff.id}`, marker, ariaLabel, item.isOnline ? 400 : 250);
      }
    }

    if (activeMarkerKeyRef.current && !markersByIdRef.current.has(activeMarkerKeyRef.current)) {
      activeMarkerKeyRef.current = null;
    }

    fitAllVisible();
    updateLabelVisibilityRef.current();
  }, [
    filteredBasecamps,
    filteredInstallers,
    filteredPhotos,
    fitAllVisible,
    openPhotoModal,
    showBasecamps,
    showInstallers,
    showPhotos,
  ]);

  const focusMarker = (key: string, lat: number, lng: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { duration: 0.45 });
    const marker = markersByIdRef.current.get(key);
    if (marker) {
      window.setTimeout(() => marker.openPopup(), 260);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 lg:h-[calc(100dvh-96px)]">
      {/* Panel Filter & Daftar */}
      <aside className="w-full lg:w-[330px] shrink-0 bg-white border border-border rounded-[6px] flex flex-col overflow-hidden lg:h-full">
        <div className="p-3 border-b border-border space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-ink">Filter Peta</h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={fitAllVisible}
                title="Fit semua titik"
                className="h-7 px-2 border border-border bg-white hover:bg-hover rounded-[4px] text-[11px] font-medium text-ink-secondary inline-flex items-center gap-1 cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" strokeWidth={1.75} />
                <span>Fit</span>
              </button>
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={loading}
                className="h-7 px-2 border border-border bg-white hover:bg-hover rounded-[4px] text-[11px] font-medium text-ink-secondary inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                <span>Muat</span>
              </button>
            </div>
          </div>

          {/* Toggle 3 Layer */}
          <div className="space-y-1.5 text-[12px]">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={showInstallers}
                  onChange={(e) => setShowInstallers(e.target.checked)}
                />
                <span className="inline-block w-2.5 h-2.5 rounded-[3px] bg-status-done" aria-hidden="true" />
                <span>Posisi Installer</span>
              </span>
              <span className="text-ink-muted tabular-nums">{filteredInstallers.length}</span>
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={showPhotos}
                  onChange={(e) => setShowPhotos(e.target.checked)}
                />
                <span className="inline-block w-2.5 h-2.5 rounded-[3px] bg-primary" aria-hidden="true" />
                <span>Lokasi Foto Bukti</span>
              </span>
              <span className="text-ink-muted tabular-nums">{filteredPhotos.length}</span>
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={showBasecamps}
                  onChange={(e) => setShowBasecamps(e.target.checked)}
                />
                <span className="inline-block w-2.5 h-2.5 rounded-[3px] bg-status-pending" aria-hidden="true" />
                <span>Basecamp</span>
              </span>
              <span className="text-ink-muted tabular-nums">{filteredBasecamps.length}</span>
            </label>
          </div>

          <div className="neu-input-search-wrap relative">
            <Search
              className="neu-input-search-icon w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
              strokeWidth={1.75}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari WO, installer, basecamp..."
              className="neu-input w-full h-8 pl-8 pr-2.5 text-[12px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Filter kontraktor"
              value={contractorFilter}
              onChange={(e) => setContractorFilter(e.target.value)}
              className="neu-input h-8 px-2 text-[12px]"
            >
              <option value="">Semua Kontraktor</option>
              {contractors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter area"
              value={areaFilter}
              onChange={(e) => setAreaFilter(e.target.value)}
              className="neu-input h-8 px-2 text-[12px]"
            >
              <option value="">Semua Area</option>
              {areaOptions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <select
            aria-label="Filter installer"
            value={installerFilter}
            onChange={(e) => setInstallerFilter(e.target.value)}
            className="neu-input w-full h-8 px-2 text-[12px]"
          >
            <option value="">Semua Installer</option>
            {installerOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName || s.email || s.id}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <span className="text-[11px] text-ink-muted">Foto Dari</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="neu-input w-full h-8 px-2 text-[11px] tabular-nums"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[11px] text-ink-muted">Foto Sampai</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="neu-input w-full h-8 px-2 text-[11px] tabular-nums"
              />
            </label>
          </div>

          {error && (
            <div className="text-[11px] text-status-cancel bg-status-cancel-bg border border-status-cancel-border rounded-[4px] px-2.5 py-1.5">
              {error}
            </div>
          )}
        </div>

        {/* Tab daftar sisi kiri */}
        <div className="grid grid-cols-3 border-b border-border bg-secondary text-[11px] font-medium shrink-0">
          {(
            [
              ['installer', `Installer (${filteredInstallers.length})`],
              ['photo', `Foto (${filteredPhotos.length})`],
              ['basecamp', `BC (${filteredBasecamps.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setListTab(id)}
              className={`py-2 text-center border-b-2 cursor-pointer whitespace-nowrap ${
                listTab === id
                  ? 'border-primary text-primary bg-white'
                  : 'border-transparent text-ink-secondary hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-border max-h-[300px] lg:max-h-none">
          {listTab === 'installer' &&
            (filteredInstallers.length === 0 ? (
              <div className="px-3 py-6 text-center text-[12px] text-ink-muted">
                {isPreviewMode
                  ? 'Mode pratinjau: hubungkan Supabase untuk melihat posisi installer.'
                  : 'Belum ada koordinat installer terakhir.'}
              </div>
            ) : (
              filteredInstallers.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => focusMarker(`inst:${it.staff.id}`, it.loc.lat, it.loc.lng)}
                  className="w-full text-left px-3 py-2.5 hover:bg-hover cursor-pointer block"
                >
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-medium text-ink truncate">
                      {it.staff.fullName || it.staff.email}
                    </span>
                    <span className={it.isOnline ? 'text-status-done font-medium shrink-0' : 'text-ink-muted shrink-0'}>
                      {it.isOnline ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <div className="text-[11px] text-ink-muted tabular-nums mt-0.5">
                    {it.staff.contractorName || 'Internal'} · {formatDateTimeWIB(it.loc.recordedAt)}
                  </div>
                </button>
              ))
            ))}

          {listTab === 'photo' &&
            (filteredPhotos.length === 0 ? (
              <div className="px-3 py-6 text-center text-[12px] text-ink-muted">
                Belum ada titik foto bukti GPS pada rentang tanggal ini.
              </div>
            ) : (
              filteredPhotos.map((pt) => (
                <div
                  key={pt.id}
                  className="px-3 py-2.5 hover:bg-hover flex items-start justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => focusMarker(`ev:${pt.id}`, pt.lat, pt.lng)}
                    className="min-w-0 text-left flex-1 cursor-pointer"
                  >
                    <div className="text-[12px] font-medium text-ink truncate">
                      {slotLabel(pt.slot, pt.kind)} · WO {pt.woNumber}
                    </div>
                    <div className="text-[11px] text-ink-muted truncate tabular-nums">
                      {pt.installerName || 'Installer'} · {formatDateTimeWIB(pt.createdAt)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void openPhotoModal(pt)}
                    title="Lihat foto bukti"
                    className="p-1 text-primary hover:bg-secondary rounded-[4px] shrink-0 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              ))
            ))}

          {listTab === 'basecamp' &&
            (filteredBasecamps.length === 0 ? (
              <div className="px-3 py-6 text-center text-[12px] text-ink-muted">
                Belum ada basecamp aktif berkoordinat.
              </div>
            ) : (
              filteredBasecamps.map((bc) => (
                <button
                  key={bc.id}
                  type="button"
                  onClick={() => {
                    if (bc.lat !== null && bc.lng !== null) {
                      focusMarker(`bc:${bc.id}`, bc.lat, bc.lng);
                    }
                  }}
                  className="w-full text-left px-3 py-2.5 hover:bg-hover cursor-pointer block"
                >
                  <div className="text-[12px] font-medium text-ink truncate">{bc.name}</div>
                  <div className="text-[11px] text-ink-muted truncate">
                    {bc.contractorName || 'Umum'}
                    {bc.area ? ` · ${bc.area}` : ''}
                  </div>
                </button>
              ))
            ))}
        </div>
      </aside>

      {/* Area Peta Leaflet */}
      <div
        ref={mapSurfaceRef}
        className="mj-map-surface isolate flex-1 min-w-0 bg-white border border-border rounded-[6px] overflow-hidden min-h-[360px] sm:min-h-[460px] lg:h-full relative"
      >
        <div
          ref={mapContainerRef}
          aria-label="Peta operasional Leaflet MoraJaws"
          className="w-full h-full min-h-[360px] sm:min-h-[460px] relative z-0"
        />
      </div>

      {/* Modal Preview Foto Bukti */}
      {photoPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={photoPreview.title}
          className="fixed inset-0 z-lightbox bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPhotoPreview(null)}
        >
          <div
            className="bg-white border border-border rounded-[6px] max-w-lg w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-ink truncate">
                  {photoPreview.title}
                </div>
                <div className="text-[11px] text-ink-muted truncate tabular-nums">
                  {photoPreview.subtitle}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPhotoPreview(null)}
                aria-label="Tutup foto"
                className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="bg-ink">
              <img
                src={photoPreview.url}
                alt={photoPreview.title}
                referrerPolicy="no-referrer"
                className="w-full max-h-[65dvh] object-contain"
              />
            </div>
            <div className="px-4 py-2.5 border-t border-border flex justify-end">
              <a
                href={photoPreview.gmapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[12px] font-medium text-primary hover:underline inline-flex items-center gap-1"
              >
                <span>Buka di Google Maps</span>
                <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
