import React, { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, ExternalLink, Maximize2, Navigation } from 'lucide-react';

export interface MapStationItem {
  seq: number;
  station_code: string;
  station_name: string;
  day_num: number;
  scheduled_arrival: string | null;
  scheduled_departure: string | null;
  distance_km: number;
}

export interface MapLiveUpdate {
  sequence: number;
  stationCode: string;
  stationName: string;
  status: string;
  expectedArrival: string | null;
  expectedDeparture: string | null;
  delayArrival: number | null;
  platform: string | null;
  distanceKm: number | null;
}

export interface LiveTrainMapProps {
  liveAvailable: boolean;
  trainNumber: string;
  trainName: string;
  currentStationCode: string;
  currentStationName: string;
  previousStationCode: string;
  nextStationCode: string;
  nextStationName: string;
  statusText: string;
  delayMinutes: number;
  platform: string;
  speedKmh: number | null;
  distanceTravelledKm: number;
  distanceRemainingKm: number;
  rawLat: number | null;
  rawLng: number | null;
  gpsAvailable: boolean;
  stations: MapStationItem[];
  liveUpdates: MapLiveUpdate[];
  focusedStationCode: string | null;
}

// Verified geographic coordinates [lat, lng] for Train 13352 (Alappuzha -> Dhanbad) route & halts
export const STATION_COORDS: Record<string, [number, number]> = {
  // Kerala
  ALLP: [9.4932, 76.3189],
  MAKM: [9.6054, 76.3324],
  SRTL: [9.6929, 76.3347],
  TUVR: [9.7847, 76.3193],
  KUMM: [9.8981, 76.3168],
  ERS: [9.9698, 76.2912],
  ERN: [9.9912, 76.2909],
  AWY: [10.1076, 76.3574],
  AFK: [10.1932, 76.3863],
  CKI: [10.3056, 76.3361],
  IJK: [10.3547, 76.2654],
  TCR: [10.5153, 76.2084],
  WKI: [10.6592, 76.2356],
  SRR: [10.7592, 76.2711],
  OTP: [10.7725, 76.3775],
  PGT: [10.8051, 76.6416],
  // Tamil Nadu
  CBE: [10.9967, 76.9669],
  TUP: [11.1085, 77.3411],
  ED: [11.3282, 77.7273],
  SGE: [11.4822, 77.8781],
  SA: [11.6693, 78.1132],
  MAP: [12.1182, 78.3879],
  BQI: [11.9892, 78.2484],
  JTJ: [12.5672, 78.5736],
  VN: [12.6819, 78.6209],
  AB: [12.7903, 78.7166],
  KPD: [12.9718, 79.1376],
  WJR: [12.9714, 79.3652],
  AJJ: [13.0816, 79.6708],
  TRL: [13.1185, 79.9142],
  PER: [13.1076, 80.2446],
  MAS: [13.0827, 80.2755],
  SPE: [13.7024, 80.0209],
  NYP: [13.9045, 79.8989],
  // Andhra Pradesh
  GDR: [14.1489, 79.8458],
  NLR: [14.4426, 79.9865],
  KVZ: [14.9132, 79.9929],
  OGL: [15.5057, 80.0499],
  CLX: [15.8239, 80.3522],
  BPP: [15.9044, 80.4675],
  TEL: [16.2430, 80.6400],
  BZA: [16.5186, 80.6199],
  EE: [16.7150, 81.1112],
  TDD: [16.8145, 81.5269],
  NDD: [16.9056, 81.6717],
  RJY: [16.9834, 81.7879],
  SLO: [17.0493, 82.1765],
  ANV: [17.2836, 82.4050],
  TUNI: [17.3574, 82.5484],
  YLM: [17.5473, 82.8529],
  AKP: [17.6913, 83.0039],
  DVD: [17.7016, 83.1492],
  VSKP: [17.7215, 83.2898],
  SCM: [17.7797, 83.2225],
  KTV: [17.8935, 83.1859],
  VZM: [18.1067, 83.4090],
  BBL: [18.5734, 83.3563],
  PVP: [18.7824, 83.4253],
  // Odisha
  RGDA: [19.1667, 83.4167],
  MNGD: [19.6272, 83.4958],
  KSNG: [20.1972, 83.2305],
  TIG: [20.2892, 83.1539],
  BLGR: [20.7011, 83.4846],
  BRGA: [21.3358, 83.6212],
  SBP: [21.4820, 83.9985],
  JSG: [21.8554, 84.0062],
  GP: [22.1149, 84.2422],
  ROU: [22.2279, 84.8628],
  // Jharkhand
  OU: [22.4357, 84.8726],
  NXN: [22.4979, 84.8962],
  GVB: [22.7322, 84.9968],
  HTE: [23.2981, 85.3029],
  RNC: [23.3511, 85.3350],
  MURI: [23.3687, 85.8622],
  JAA: [23.3645, 85.9756],
  BKSC: [23.6693, 86.0913],
  CRP: [23.7511, 86.1225],
  KTH: [23.8068, 86.2906],
  DHN: [23.7905, 86.4293],
};

const KEY_HUB_CODES = new Set(['ALLP', 'SRR', 'MAS', 'BZA', 'VSKP', 'SBP', 'ROU', 'RNC', 'BKSC', 'DHN']);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function interpolateRoutePosition(
  routePoints: Array<{ code: string; name: string; distanceKm: number; coords: [number, number] }>,
  distanceKm: number
): [number, number] | null {
  if (routePoints.length === 0) return null;
  if (distanceKm <= routePoints[0].distanceKm) return routePoints[0].coords;
  const last = routePoints[routePoints.length - 1];
  if (distanceKm >= last.distanceKm) return last.coords;

  for (let i = 0; i < routePoints.length - 1; i++) {
    const a = routePoints[i];
    const b = routePoints[i + 1];
    if (distanceKm >= a.distanceKm && distanceKm <= b.distanceKm) {
      const span = b.distanceKm - a.distanceKm;
      const ratio = span > 0 ? (distanceKm - a.distanceKm) / span : 0;
      const lat = a.coords[0] + (b.coords[0] - a.coords[0]) * ratio;
      const lng = a.coords[1] + (b.coords[1] - a.coords[1]) * ratio;
      return [lat, lng];
    }
  }
  return null;
}

export const LiveTrainMap: React.FC<LiveTrainMapProps> = ({
  liveAvailable,
  trainNumber,
  trainName,
  currentStationCode,
  currentStationName,
  previousStationCode,
  nextStationCode,
  nextStationName,
  statusText,
  delayMinutes,
  platform,
  speedKmh,
  distanceTravelledKm,
  distanceRemainingKm,
  rawLat,
  rawLng,
  gpsAvailable,
  stations,
  liveUpdates,
  focusedStationCode,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const routePoints = useMemo(() => {
    return stations
      .map((st) => {
        const coords = STATION_COORDS[st.station_code.toUpperCase()];
        if (!coords) return null;
        return {
          ...st,
          coords,
        };
      })
      .filter(Boolean) as Array<MapStationItem & { coords: [number, number] }>;
  }, [stations]);

  const liveUpdateByCode = useMemo(() => {
    const m = new Map<string, MapLiveUpdate>();
    for (const u of liveUpdates) {
      if (u.stationCode) m.set(u.stationCode.toUpperCase(), u);
    }
    return m;
  }, [liveUpdates]);

  // Resolve real train position on the map:
  // 1) Exact raw GPS from RailRadar if provided
  // 2) Live station / distance-interpolated coordinates along the 13352 railway corridor
  // 3) Null when live tracking is unavailable (full route preview still displayed)
  const resolvedTrain = useMemo(() => {
    if (liveAvailable && gpsAvailable && rawLat !== null && rawLng !== null) {
      return {
        coords: [rawLat, rawLng] as [number, number],
        mode: 'gps' as const,
        label: 'Live GPS Signal',
      };
    }

    if (liveAvailable) {
      const curUpper = currentStationCode.toUpperCase();
      const prevUpper = previousStationCode.toUpperCase();
      const nextUpper = nextStationCode.toUpperCase();

      // If we know travelled km along the route, interpolate smoothly along the actual railway path
      if (distanceTravelledKm > 0 && routePoints.length > 1) {
        const interp = interpolateRoutePosition(
          routePoints.map((p) => ({
            code: p.station_code,
            name: p.station_name,
            distanceKm: p.distance_km,
            coords: p.coords,
          })),
          distanceTravelledKm
        );
        if (interp) {
          return {
            coords: interp,
            mode: 'station' as const,
            label: `Live Track · Near ${currentStationName || curUpper || 'Route'}`,
          };
        }
      }

      if (curUpper && STATION_COORDS[curUpper]) {
        return {
          coords: STATION_COORDS[curUpper],
          mode: 'station' as const,
          label: `Live Station · ${currentStationName || curUpper}`,
        };
      }

      if (prevUpper && nextUpper && STATION_COORDS[prevUpper] && STATION_COORDS[nextUpper]) {
        const a = STATION_COORDS[prevUpper];
        const b = STATION_COORDS[nextUpper];
        return {
          coords: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as [number, number],
          mode: 'station' as const,
          label: `In Transit · ${prevUpper} → ${nextUpper}`,
        };
      }

      if (nextUpper && STATION_COORDS[nextUpper]) {
        return {
          coords: STATION_COORDS[nextUpper],
          mode: 'station' as const,
          label: `Approaching ${nextStationName || nextUpper}`,
        };
      }
    }

    return null;
  }, [
    liveAvailable,
    gpsAvailable,
    rawLat,
    rawLng,
    currentStationCode,
    currentStationName,
    previousStationCode,
    nextStationCode,
    nextStationName,
    distanceTravelledKm,
    routePoints,
  ]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [17.5, 81.5],
      zoom: 5,
      zoomControl: false,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      subdomains: 'abcd',
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap &copy; CARTO',
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    // Fix initial tile sizing in responsive grids
    const timer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Render route polyline, station pins, and live train marker whenever data changes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const fullCoords = routePoints.map((p) => p.coords);
    if (fullCoords.length === 0) return;

    // Split route into completed vs remaining segments if live tracking is active
    let splitIdx = -1;
    if (resolvedTrain) {
      if (distanceTravelledKm > 0) {
        splitIdx = routePoints.findIndex((p) => p.distance_km >= distanceTravelledKm);
      }
      if (splitIdx === -1 && currentStationCode) {
        splitIdx = routePoints.findIndex((p) => p.station_code.toUpperCase() === currentStationCode.toUpperCase());
      }
    }

    if (resolvedTrain && splitIdx > 0) {
      const completedCoords = [...routePoints.slice(0, splitIdx).map((p) => p.coords), resolvedTrain.coords];
      const remainingCoords = [resolvedTrain.coords, ...routePoints.slice(splitIdx).map((p) => p.coords)];

      // Completed track (Emerald)
      L.polyline(completedCoords, {
        color: '#059669',
        weight: 4.5,
        opacity: 0.9,
      }).addTo(group);

      // Remaining track (Blue dashed)
      L.polyline(remainingCoords, {
        color: '#2563EB',
        weight: 3.5,
        opacity: 0.8,
        dashArray: '8, 7',
      }).addTo(group);
    } else {
      // Full official route polyline
      L.polyline(fullCoords, {
        color: '#2563EB',
        weight: 4,
        opacity: 0.85,
      }).addTo(group);
    }

    // Add station markers along the route
    routePoints.forEach((st, idx) => {
      const code = st.station_code.toUpperCase();
      const isKeyHub = KEY_HUB_CODES.has(code);
      const isDhiuFocus = ['SRR', 'RNC', 'BKSC', 'DHN'].includes(code);
      const isPassed = splitIdx > 0 && idx < splitIdx;
      const liveMatch = liveUpdateByCode.get(code);

      const marker = L.circleMarker(st.coords, {
        radius: isDhiuFocus ? 6.5 : isKeyHub ? 5 : 3.5,
        color: '#ffffff',
        weight: isDhiuFocus ? 2.5 : 1.5,
        fillColor: isPassed ? '#059669' : isDhiuFocus ? '#1D4ED8' : '#475569',
        fillOpacity: 1,
      }).addTo(group);

      if (isDhiuFocus) {
        marker.bindTooltip(code, {
          permanent: true,
          direction: code === 'SRR' ? 'left' : 'right',
          offset: code === 'SRR' ? [-8, 0] : [8, 0],
          className: 'dhiu-station-label',
        });
      }

      const etaLine = liveMatch?.expectedArrival
        ? `<div style="margin-top:3px;color:#1d4ed8;font-weight:700;">Live ETA: ${escapeHtml(liveMatch.expectedArrival.slice(0, 16))}</div>`
        : '';

      marker.bindPopup(
        `<div style="font-family:system-ui,sans-serif;min-width:160px;font-size:12px;line-height:1.45;">
          <div style="font-weight:800;color:#0f172a;">${escapeHtml(st.station_code)} · ${escapeHtml(st.station_name)}</div>
          <div style="color:#64748b;font-size:11px;">Day ${st.day_num} · ${st.distance_km} km from ALLP</div>
          <div style="margin-top:4px;font-family:monospace;font-size:11px;color:#334155;">
            Arr: ${escapeHtml(st.scheduled_arrival || 'Origin')} &nbsp;|&nbsp; Dep: ${escapeHtml(st.scheduled_departure || 'End')}
          </div>
          ${etaLine}
        </div>`
      );
    });

    // Live Train Marker
    if (resolvedTrain) {
      const delayText =
        delayMinutes <= 0 ? 'On Time' : `+${Math.round(delayMinutes)} min late`;
      const delayColor =
        delayMinutes <= 0 ? '#059669' : delayMinutes <= 20 ? '#d97706' : '#dc2626';

      const trainIcon = L.divIcon({
        className: 'dhiu-train-marker',
        html: `
          <div style="position:relative;display:flex;align-items:center;justify-content:center;">
            <div style="background:#0B1938;color:#ffffff;border:2.5px solid #ffffff;border-radius:9999px;padding:4px 9px;font-family:monospace;font-size:11px;font-weight:800;box-shadow:0 6px 18px rgba(11,25,56,0.45);display:flex;align-items:center;gap:5px;white-space:nowrap;">
              <span style="width:8px;height:8px;border-radius:9999px;background:#34d399;display:inline-block;"></span>
              <span>${escapeHtml(trainNumber)}</span>
            </div>
          </div>
        `,
        iconSize: [72, 28],
        iconAnchor: [36, 14],
      });

      const trainMarker = L.marker(resolvedTrain.coords, {
        icon: trainIcon,
        zIndexOffset: 1000,
      }).addTo(group);

      trainMarker.bindPopup(
        `<div style="font-family:system-ui,sans-serif;min-width:190px;font-size:12px;line-height:1.45;">
          <div style="font-weight:800;color:#0B1938;font-size:13px;">${escapeHtml(trainNumber)} ${escapeHtml(trainName)}</div>
          <div style="color:#475569;font-size:11px;margin-top:2px;">${escapeHtml(resolvedTrain.label)}</div>
          <div style="margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:11px;">
            <div><strong>Current:</strong> ${escapeHtml(currentStationName || currentStationCode || 'In Transit')}</div>
            <div><strong>Next:</strong> ${escapeHtml(nextStationName || nextStationCode || '—')}</div>
            <div><strong>Status:</strong> <span style="color:${delayColor};font-weight:700;">${escapeHtml(delayText)}</span>${platform ? ` · PF ${escapeHtml(platform)}` : ''}</div>
            ${speedKmh !== null ? `<div><strong>Speed:</strong> ${speedKmh} km/h</div>` : ''}
            <div><strong>Progress:</strong> ${distanceTravelledKm} km done · ${distanceRemainingKm} km left</div>
          </div>
        </div>`
      );

      map.setView(resolvedTrain.coords, 8, { animate: true });
    } else {
      const bounds = L.latLngBounds(fullCoords);
      map.fitBounds(bounds, { padding: [26, 26] });
    }
  }, [
    routePoints,
    resolvedTrain,
    distanceTravelledKm,
    distanceRemainingKm,
    currentStationCode,
    currentStationName,
    nextStationCode,
    nextStationName,
    delayMinutes,
    platform,
    speedKmh,
    trainNumber,
    trainName,
    liveUpdateByCode,
  ]);

  // Fly to focused station when user taps a stop in the list
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusedStationCode) return;
    const coords = STATION_COORDS[focusedStationCode.toUpperCase()];
    if (coords) {
      map.flyTo(coords, 10, { duration: 0.65 });
    }
  }, [focusedStationCode]);

  const handleFocusTrain = () => {
    const map = mapRef.current;
    if (!map) return;
    if (resolvedTrain) {
      map.flyTo(resolvedTrain.coords, 9, { duration: 0.65 });
    } else if (routePoints.length > 0) {
      const rnc = STATION_COORDS.RNC;
      map.flyTo(rnc, 7, { duration: 0.65 });
    }
  };

  const handleFitRoute = () => {
    const map = mapRef.current;
    if (!map || routePoints.length === 0) return;
    const bounds = L.latLngBounds(routePoints.map((p) => p.coords));
    map.fitBounds(bounds, { padding: [26, 26], animate: true });
  };

  const externalMapCoords = resolvedTrain?.coords || STATION_COORDS.RNC;
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${externalMapCoords[0].toFixed(5)},${externalMapCoords[1].toFixed(5)}`;

  return (
    <div className="flex flex-col flex-1 space-y-2.5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Navigation className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Live Train Map ({trainNumber} {trainName})
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {resolvedTrain
                ? `${resolvedTrain.label}${statusText ? ` · ${statusText}` : ''}`
                : 'Interactive ALLP → SRR → RNC → DHN corridor · Tap any station pin'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {resolvedTrain && (
            <button
              type="button"
              onClick={handleFocusTrain}
              className="min-h-[34px] inline-flex items-center gap-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 text-[11px] font-semibold active:scale-[0.97]"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>Train</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleFitRoute}
            className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-[0.97]"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Full Route</span>
          </button>
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/40"
          >
            <span>Maps</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Interactive Leaflet Map Canvas */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 h-[310px] sm:h-[360px] w-full z-0">
        <div ref={containerRef} className="w-full h-full" />

        {/* Compact floating legend strip */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 z-[400] flex flex-wrap items-center gap-2 rounded-xl bg-white/92 dark:bg-slate-900/92 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/80 px-2.5 py-1.5 text-[10px] font-semibold text-slate-700 dark:text-slate-200 shadow-sm">
          {resolvedTrain ? (
            <>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-1 rounded-full bg-emerald-600 inline-block" />
                <span>Covered</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-1 rounded-full bg-blue-600 inline-block" />
                <span>Ahead</span>
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-1 rounded-full bg-blue-600 inline-block" />
              <span>2,535 km Route · 27 Stops</span>
            </span>
          )}
        </div>
      </div>

      {/* Bottom Coordinate / Route Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
        {resolvedTrain ? (
          <>
            <span>
              {resolvedTrain.mode === 'gps' ? 'GPS' : 'Pos'}: {resolvedTrain.coords[0].toFixed(4)}, {resolvedTrain.coords[1].toFixed(4)}
            </span>
            <span className="truncate">
              {currentStationName || currentStationCode || 'In Transit'} → {nextStationName || nextStationCode || 'DHN'}
            </span>
          </>
        ) : (
          <>
            <span>Origin: ALLP (Alappuzha) → Boarding: SRR</span>
            <span>Jharkhand: RNC · BKSC · DHN</span>
          </>
        )}
      </div>
    </div>
  );
};
