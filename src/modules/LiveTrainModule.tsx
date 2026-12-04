import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  MapPin,
  RefreshCw,
  Train,
} from 'lucide-react';
import { LiveTrainMap } from '../components/LiveTrainMap';
import { apiFetch } from '../lib/api';
import type { NavModule } from '../types';

interface LiveTrainModuleProps {
  onNavigate?: (mod: NavModule) => void;
}

interface TrainStation {
  seq: number;
  station_code: string;
  station_name: string;
  day_num: number;
  scheduled_arrival: string | null;
  scheduled_departure: string | null;
  halt_minutes: number;
  distance_km: number;
}

interface LiveStationUpdate {
  sequence: number;
  stationCode: string;
  stationName: string;
  status: string;
  scheduledArrival: string | null;
  scheduledDeparture: string | null;
  expectedArrival: string | null;
  expectedDeparture: string | null;
  delayArrival: number | null;
  delayDeparture: number | null;
  platform: string | null;
  distanceKm: number | null;
  provenance: string | null;
}

interface LiveTrainApiResponse {
  trainNumber: string;
  trainName: string;
  liveAvailable: boolean;
  httpStatus: number;
  reason?: string;
  apiConfigured: boolean;
  provider: string;
  lastCheckedAt: string;
  fromCache?: boolean;
  schedule: {
    train_number: string;
    train_name: string;
    origin_name: string;
    destination_name: string;
    distance_km: number;
    running_days: string[];
    source_name: string;
    effective_date: string;
    stations: TrainStation[];
  } | null;
  liveStatus: {
    train_number: string;
    train_name: string;
    journey_date: string;
    source_provider: string;
    current_station_code: string;
    current_station_name: string;
    previous_station_code: string;
    previous_station_name: string;
    next_station_code: string;
    next_station_name: string;
    delay_minutes: number;
    status_text: string;
    platform: string;
    distance_travelled_km: number;
    distance_remaining_km: number;
    speed_kmh: number | null;
    latitude: number | null;
    longitude: number | null;
    gps_available: boolean;
    coach_position: string;
    station_updates: LiveStationUpdate[];
    last_updated_at: string;
  } | null;
}

const AUTO_REFRESH_SECONDS = 60;

function formatClock(val: string | null | undefined): string {
  if (!val) return '—';
  const trimmed = val.trim();
  if (/^\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) return trimmed;
  return dt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });
}

function formatDateTime(val: string | null | undefined): string {
  if (!val) return '—';
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return val;
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

function formatDelayLabel(delayMin: number | null | undefined): string {
  const n = Number(delayMin ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 'On Time (0 min)';
  return `+${Math.round(n)} min Late`;
}

export const LiveTrainModule: React.FC<LiveTrainModuleProps> = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<LiveTrainApiResponse | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(AUTO_REFRESH_SECONDS);
  const [scheduleView, setScheduleView] = useState<'upcoming' | 'full'>('upcoming');
  const [focusedStationCode, setFocusedStationCode] = useState<string | null>(null);
  const isMountedRef = useRef(true);
  const hasLoadedRef = useRef(false);

  const fetchStatus = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else if (!hasLoadedRef.current) setLoading(true);

    try {
      const endpoint = force ? '/api/trains/13352/live?force=1' : '/api/trains/13352/live';
      const res = await apiFetch<LiveTrainApiResponse>(endpoint);
      if (!isMountedRef.current) return;
      hasLoadedRef.current = true;
      setData(res);
      setClientError(null);
      setSecondsLeft(AUTO_REFRESH_SECONDS);
    } catch (err) {
      if (!isMountedRef.current) return;
      setClientError(err instanceof Error ? err.message : 'Unable to fetch live status for Train 13352.');
      setSecondsLeft(AUTO_REFRESH_SECONDS);
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    fetchStatus(false);

    const refreshInterval = setInterval(() => {
      fetchStatus(false);
    }, AUTO_REFRESH_SECONDS * 1000);

    const countdownInterval = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? AUTO_REFRESH_SECONDS : prev - 1));
    }, 1000);

    return () => {
      isMountedRef.current = false;
      clearInterval(refreshInterval);
      clearInterval(countdownInterval);
    };
  }, [fetchStatus]);

  const live = data?.liveStatus || null;
  const schedule = data?.schedule || null;
  const fallbackStations = schedule?.stations || [];

  const stationUpdateByCode = useMemo(() => {
    const map = new Map<string, LiveStationUpdate>();
    for (const u of live?.station_updates || []) {
      if (u.stationCode) map.set(u.stationCode, u);
    }
    return map;
  }, [live?.station_updates]);

  const upcomingHalts = useMemo(() => {
    if (!live?.station_updates?.length) return [];
    return live.station_updates.filter(
      (u) => u.status === 'upcoming' || u.status === 'at-station'
    );
  }, [live?.station_updates]);

  const activeTab: 'upcoming' | 'full' =
    data?.liveAvailable && upcomingHalts.length > 0 && scheduleView === 'upcoming'
      ? 'upcoming'
      : 'full';

  const currentCode = live?.current_station_code || '';
  const currentFallbackIdx = fallbackStations.findIndex((s) => s.station_code === currentCode);

  const gpsLat =
    data?.liveAvailable && live?.gps_available && typeof live.latitude === 'number' && Number.isFinite(live.latitude)
      ? live.latitude
      : null;
  const gpsLng =
    data?.liveAvailable && live?.gps_available && typeof live.longitude === 'number' && Number.isFinite(live.longitude)
      ? live.longitude
      : null;

  const delayMinutes = live?.delay_minutes ?? 0;
  const delayToneClass =
    delayMinutes <= 0
      ? 'text-emerald-700 dark:text-emerald-400'
      : delayMinutes <= 20
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-rose-700 dark:text-rose-400';

  return (
    <div className="space-y-5">
      {/* Header locked permanently to 13352 Dhanbad Express */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            13352 — Dhanbad Express Live
          </h1>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            <span>ALLP → SRR → RNC → DHN</span>
            <span aria-hidden="true">·</span>
            <span>RailRadar</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Sync in {secondsLeft}s</span>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
          {live?.last_updated_at && (
            <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Updated {formatDateTime(live.last_updated_at)}
            </span>
          )}
          <button
            type="button"
            onClick={() => fetchStatus(true)}
            disabled={loading || refreshing}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-blue-600 text-white px-4 py-2 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-60 transition-all active:scale-[0.98] whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing || loading ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Loading skeleton on initial fetch */}
      {loading && !data && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="h-5 w-64 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="h-20 bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
            <div className="h-20 bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
            <div className="h-20 bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
            <div className="h-20 bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
          </div>
        </div>
      )}

      {/* Error / Fallback Status Notice (handles 401, 403, 404, 422, 429 & network failures) */}
      {(clientError || (data && !data.liveAvailable)) && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-bold text-amber-950 dark:text-amber-200">
              Live Running Telemetry Unavailable
              {data?.httpStatus && data.httpStatus >= 400 ? ` (HTTP ${data.httpStatus})` : ''}
            </div>
            <p className="text-amber-900 dark:text-amber-300">
              {clientError || data?.reason}
            </p>
            <div className="text-[11px] text-amber-800 dark:text-amber-400 font-mono tabular-nums">
              Last checked: {formatDateTime(data?.lastCheckedAt || new Date().toISOString())} · Fallback: {schedule?.source_name || 'Official Timetable'}
            </div>
          </div>
        </div>
      )}

      {/* Live Telemetry Summary Grid (2x2 on phones, 4-col on desktop) */}
      {data?.liveAvailable && live && (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
          {/* Current Station */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-1 shadow-xs">
            <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
              Current Station
            </div>
            <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {live.current_station_name || 'In Transit'}
              {live.current_station_code ? (
                <span className="ml-1.5 font-mono text-[11px] sm:text-xs font-semibold text-blue-700 dark:text-blue-400">
                  {live.current_station_code}
                </span>
              ) : null}
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
              {live.status_text || 'Running'} · PF {live.platform || '—'}
              {live.speed_kmh !== null ? ` · ${live.speed_kmh} km/h` : ''}
            </div>
          </div>

          {/* Previous Station */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-1 shadow-xs">
            <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
              Previous Station
            </div>
            <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {live.previous_station_name || '—'}
              {live.previous_station_code ? (
                <span className="ml-1.5 font-mono text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {live.previous_station_code}
                </span>
              ) : null}
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Travelled: {live.distance_travelled_km} km
            </div>
          </div>

          {/* Next Station */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-1 shadow-xs">
            <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
              Next Station
            </div>
            <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {live.next_station_name || '—'}
              {live.next_station_code ? (
                <span className="ml-1.5 font-mono text-[11px] sm:text-xs font-semibold text-blue-700 dark:text-blue-400">
                  {live.next_station_code}
                </span>
              ) : null}
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
              {upcomingHalts[0]?.expectedArrival
                ? `ETA ${formatClock(upcomingHalts[0].expectedArrival)} · ${live.distance_remaining_km} km`
                : `Remaining: ${live.distance_remaining_km} km`}
            </div>
          </div>

          {/* Running Delay & Timestamp */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-1 shadow-xs">
            <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
              Running Status
            </div>
            <div className={`text-sm sm:text-base font-bold font-mono tabular-nums truncate ${delayToneClass}`}>
              {formatDelayLabel(live.delay_minutes)}
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
              {live.journey_date} · {formatClock(live.last_updated_at)}
            </div>
          </div>
        </div>
      )}

      {/* Map + Next Expected Arrivals Split Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Interactive Live Route & Train Map Panel */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between shadow-xs">
          <LiveTrainMap
            liveAvailable={Boolean(data?.liveAvailable)}
            trainNumber={data?.trainNumber || '13352'}
            trainName={data?.trainName || 'Dhanbad Express'}
            currentStationCode={live?.current_station_code || ''}
            currentStationName={live?.current_station_name || ''}
            previousStationCode={live?.previous_station_code || ''}
            nextStationCode={live?.next_station_code || ''}
            nextStationName={live?.next_station_name || ''}
            statusText={live?.status_text || ''}
            delayMinutes={live?.delay_minutes ?? 0}
            platform={live?.platform || ''}
            speedKmh={live?.speed_kmh ?? null}
            distanceTravelledKm={live?.distance_travelled_km ?? 0}
            distanceRemainingKm={live?.distance_remaining_km ?? 0}
            rawLat={gpsLat}
            rawLng={gpsLng}
            gpsAvailable={Boolean(live?.gps_available)}
            stations={fallbackStations}
            liveUpdates={live?.station_updates || []}
            focusedStationCode={focusedStationCode}
          />
        </div>

        {/* Immediate Next Expected Arrivals Summary */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Next Expected Arrivals</span>
            </h2>
            <span className="text-[11px] font-mono text-slate-500 tabular-nums">
              {upcomingHalts.length > 0 ? `${upcomingHalts.length} stops · Tap to locate` : 'Tap station to view on map'}
            </span>
          </div>

          {upcomingHalts.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1 overflow-y-auto max-h-[360px]">
              {upcomingHalts.slice(0, 8).map((st) => {
                const isAtStation = st.status === 'at-station';
                const stDelay = st.delayArrival ?? st.delayDeparture ?? 0;
                const isFocused = focusedStationCode === st.stationCode;
                return (
                  <button
                    key={`${st.sequence}-${st.stationCode}`}
                    type="button"
                    onClick={() => setFocusedStationCode(st.stationCode)}
                    className={`w-full text-left py-2.5 px-2 rounded-xl flex items-center justify-between gap-3 text-xs transition-colors ${
                      isFocused
                        ? 'bg-blue-100/80 dark:bg-blue-900/40'
                        : isAtStation
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        <span className="font-mono text-blue-700 dark:text-blue-400 mr-1.5">{st.stationCode}</span>
                        {st.stationName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        Sch {formatClock(st.scheduledArrival)} · PF {st.platform || '—'} ·{' '}
                        {st.distanceKm !== null ? `${st.distanceKm} km` : '—'}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {formatClock(st.expectedArrival || st.scheduledArrival)}
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          stDelay <= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {stDelay <= 0 ? 'On Time' : `+${stDelay}m`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1 overflow-y-auto max-h-[360px]">
              {fallbackStations
                .filter((st) => ['SRR', 'MAS', 'BZA', 'VSKP', 'ROU', 'RNC', 'BKSC', 'DHN'].includes(st.station_code))
                .map((st) => {
                  const isFocused = focusedStationCode === st.station_code;
                  return (
                    <button
                      key={st.seq}
                      type="button"
                      onClick={() => setFocusedStationCode(st.station_code)}
                      className={`w-full text-left py-2.5 px-2 rounded-xl flex items-center justify-between gap-3 text-xs transition-colors ${
                        isFocused
                          ? 'bg-blue-100/80 dark:bg-blue-900/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          <span className="font-mono text-blue-700 dark:text-blue-400 mr-1.5">{st.station_code}</span>
                          {st.station_name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          Day {st.day_num} · {st.distance_km} km
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {st.scheduled_arrival || st.scheduled_departure || '—'}
                        </div>
                        <div className="text-[11px] text-slate-400">Scheduled</div>
                      </div>
                    </button>
                  );
                })}
            </div>
          )}
        </div>
      </div>

      {/* Horizontal Major Milestone Track */}
      {schedule && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Train className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                13352 — Dhanbad Express Route Progress
              </h2>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {schedule.distance_km} km · Runs Daily ({schedule.running_days.join(', ')})
            </div>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="min-w-[720px] flex items-center justify-between relative pt-6 pb-2 px-4">
              <div className="absolute left-6 right-6 top-8 h-1 bg-slate-200 dark:bg-slate-800 rounded" />
              {fallbackStations
                .filter((st) => ['ALLP', 'SRR', 'MAS', 'BZA', 'VSKP', 'SBP', 'ROU', 'RNC', 'BKSC', 'DHN'].includes(st.station_code))
                .map((st) => {
                  const update = stationUpdateByCode.get(st.station_code);
                  const isActive = st.station_code === currentCode || update?.status === 'at-station';
                  const passed =
                    update?.status === 'departed' ||
                    (currentFallbackIdx >= 0 && st.seq < fallbackStations[currentFallbackIdx].seq);
                  return (
                    <button
                      key={st.seq}
                      type="button"
                      onClick={() => setFocusedStationCode(st.station_code)}
                      className="relative z-10 flex flex-col items-center text-center w-20 group cursor-pointer"
                    >
                      <div
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-transform group-hover:scale-110 ${
                          isActive
                            ? 'bg-blue-600 border-white ring-4 ring-blue-200 dark:ring-blue-900 text-white'
                            : passed
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {isActive && <Train className="w-2.5 h-2.5" />}
                      </div>
                      <span className="text-[11px] font-mono font-bold mt-1.5 text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">
                        {st.station_code}
                      </span>
                      <span className="text-[10px] text-slate-500 truncate max-w-[76px]">{st.station_name}</span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400">
                        {update?.expectedArrival
                          ? `ETA ${formatClock(update.expectedArrival)}`
                          : `Day ${st.day_num} · ${st.scheduled_arrival || st.scheduled_departure}`}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Detailed Schedule & Upcoming ETA Table */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {activeTab === 'upcoming'
                ? `Upcoming & Live Halts (${upcomingHalts.length})`
                : `Verified Official Timetable (${fallbackStations.length} Stops)`}
            </h3>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 self-start sm:self-auto">
            {data?.liveAvailable && upcomingHalts.length > 0 && (
              <button
                type="button"
                onClick={() => setScheduleView('upcoming')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'upcoming'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Upcoming ETAs ({upcomingHalts.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setScheduleView('full')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'full'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Official Timetable ({fallbackStations.length})
            </button>
          </div>
        </div>

        {/* Mobile Native Station List */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {activeTab === 'upcoming'
            ? upcomingHalts.map((st) => {
                const isCurrent = st.status === 'at-station' || st.stationCode === currentCode;
                const isKeyDhiuStop = ['SRR', 'RNC', 'BKSC', 'DHN'].includes(st.stationCode);
                const stDelay = st.delayArrival ?? st.delayDeparture ?? 0;
                return (
                  <div
                    key={`m-${st.sequence}-${st.stationCode}`}
                    className={`px-4 py-3 flex items-center justify-between gap-3 ${
                      isCurrent
                        ? 'bg-blue-50/90 dark:bg-blue-950/50'
                        : isKeyDhiuStop
                        ? 'bg-slate-50/80 dark:bg-slate-800/30'
                        : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">{st.stationCode}</span>
                        <span className={`text-xs font-semibold truncate ${isKeyDhiuStop ? 'text-blue-800 dark:text-blue-200' : 'text-slate-900 dark:text-white'}`}>
                          {st.stationName}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        Sch {formatClock(st.scheduledArrival)} · PF {st.platform || '—'} · {st.distanceKm !== null ? `${st.distanceKm} km` : '—'}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {formatClock(st.expectedArrival || st.scheduledArrival)}
                      </div>
                      <div className={`text-[11px] font-semibold ${stDelay <= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                        {isCurrent ? 'At Station' : stDelay <= 0 ? 'On Time' : `+${stDelay}m`}
                      </div>
                    </div>
                  </div>
                );
              })
            : fallbackStations.map((st) => {
                const isKeyDhiuStop = ['SRR', 'RNC', 'BKSC', 'DHN'].includes(st.station_code);
                const isCurrent = st.station_code === currentCode;
                const liveMatch = stationUpdateByCode.get(st.station_code);
                return (
                  <div
                    key={`m-${st.seq}`}
                    className={`px-4 py-3 flex items-center justify-between gap-3 ${
                      isCurrent
                        ? 'bg-blue-50/90 dark:bg-blue-950/50'
                        : isKeyDhiuStop
                        ? 'bg-slate-50/80 dark:bg-slate-800/30'
                        : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">{st.station_code}</span>
                        <span className={`text-xs font-semibold truncate ${isKeyDhiuStop ? 'text-blue-800 dark:text-blue-200' : 'text-slate-900 dark:text-white'}`}>
                          {st.station_name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        Day {st.day_num} · Halt {st.halt_minutes}m · {st.distance_km} km
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {liveMatch?.expectedArrival
                          ? formatClock(liveMatch.expectedArrival)
                          : st.scheduled_arrival || st.scheduled_departure || '—'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Dep {st.scheduled_departure || 'End'}
                      </div>
                    </div>
                  </div>
                );
              })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          {activeTab === 'upcoming' ? (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 text-left">Seq</th>
                  <th className="py-2.5 px-3 text-left">Station</th>
                  <th className="py-2.5 px-3 text-left">Status</th>
                  <th className="py-2.5 px-3 text-left">Sch. Arrival</th>
                  <th className="py-2.5 px-3 text-left">Expected Arrival</th>
                  <th className="py-2.5 px-3 text-left">Expected Dep.</th>
                  <th className="py-2.5 px-3 text-center">PF</th>
                  <th className="py-2.5 px-3 text-right">Delay</th>
                  <th className="py-2.5 px-3 text-right">Distance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {upcomingHalts.map((st) => {
                  const isCurrent = st.status === 'at-station' || st.stationCode === currentCode;
                  const isKeyDhiuStop = ['SRR', 'RNC', 'BKSC', 'DHN'].includes(st.stationCode);
                  const stDelay = st.delayArrival ?? st.delayDeparture ?? 0;
                  return (
                    <tr
                      key={`${st.sequence}-${st.stationCode}`}
                      className={
                        isCurrent
                          ? 'bg-blue-50 dark:bg-blue-950/50 font-semibold'
                          : isKeyDhiuStop
                          ? 'bg-slate-50/80 dark:bg-slate-800/30'
                          : ''
                      }
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">{st.sequence}</td>
                      <td className="py-2.5 px-3">
                        <span className="font-mono font-bold text-slate-900 dark:text-white mr-2">{st.stationCode}</span>
                        <span className={isKeyDhiuStop ? 'font-semibold text-blue-700 dark:text-blue-300' : ''}>
                          {st.stationName}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 capitalize text-slate-600 dark:text-slate-300">
                        {isCurrent ? 'At Station' : st.status || 'Upcoming'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{formatClock(st.scheduledArrival)}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatClock(st.expectedArrival)}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{formatClock(st.expectedDeparture)}</td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {st.platform || '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                          stDelay <= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {stDelay <= 0 ? 'On Time' : `+${stDelay} min`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {st.distanceKm !== null ? `${st.distanceKm} km` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 text-left">#</th>
                  <th className="py-2.5 px-3 text-left">Station</th>
                  <th className="py-2.5 px-3 text-center">Day</th>
                  <th className="py-2.5 px-3 text-left">Sch. Arrival</th>
                  <th className="py-2.5 px-3 text-left">Expected Arrival</th>
                  <th className="py-2.5 px-3 text-left">Sch. Departure</th>
                  <th className="py-2.5 px-3 text-right">Halt</th>
                  <th className="py-2.5 px-3 text-right">Distance</th>
                  <th className="py-2.5 px-3 text-right">Remaining</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {fallbackStations.map((st) => {
                  const isKeyDhiuStop = ['SRR', 'RNC', 'BKSC', 'DHN'].includes(st.station_code);
                  const isCurrent = st.station_code === currentCode;
                  const liveMatch = stationUpdateByCode.get(st.station_code);
                  const remaining = Math.max(0, (schedule?.distance_km || 2535) - st.distance_km);
                  return (
                    <tr
                      key={st.seq}
                      className={
                        isCurrent
                          ? 'bg-blue-50 dark:bg-blue-950/50 font-semibold'
                          : isKeyDhiuStop
                          ? 'bg-slate-50/80 dark:bg-slate-800/30'
                          : ''
                      }
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">{st.seq}</td>
                      <td className="py-2.5 px-3">
                        <span className="font-mono font-bold text-slate-900 dark:text-white mr-2">{st.station_code}</span>
                        <span className={isKeyDhiuStop ? 'font-semibold text-blue-700 dark:text-blue-300' : ''}>
                          {st.station_name}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums">Day {st.day_num}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{st.scheduled_arrival || 'Source'}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {liveMatch?.expectedArrival ? (
                          <span className="font-semibold text-blue-700 dark:text-blue-400">
                            {formatClock(liveMatch.expectedArrival)}
                          </span>
                        ) : (
                          <span className="text-slate-400">{st.scheduled_arrival || '—'}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{st.scheduled_departure || 'End'}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {st.halt_minutes}m
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{st.distance_km} km</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {remaining} km
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
