import { db } from './db.ts';

export const LOCKED_LIVE_TRAIN_NUMBER = '13352';
export const LOCKED_LIVE_TRAIN_NAME = 'Dhanbad Express';
const RAILRADAR_LIVE_URL = 'https://api.railradar.in/v1/trains/13352/live';

const MIN_AUTO_CACHE_MS = 55_000;
const MIN_FORCE_COOLDOWN_MS = 5_000;
const RATE_LIMIT_BACKOFF_MS = 60_000;

export interface LiveStationUpdate {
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

export interface LiveTrainStatusPayload {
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
}

export interface LiveTrainResponse {
  trainNumber: string;
  trainName: string;
  liveAvailable: boolean;
  httpStatus: number;
  reason?: string;
  apiConfigured: boolean;
  provider: string;
  lastCheckedAt: string;
  fromCache?: boolean;
  schedule: ReturnType<typeof getTrainSchedule>;
  liveStatus: LiveTrainStatusPayload | null;
}

interface CacheState {
  lastAttemptMs: number;
  lastSuccessMs: number;
  rateLimitUntilMs: number;
  lastResult: LiveTrainResponse | null;
}

const cache: CacheState = {
  lastAttemptMs: 0,
  lastSuccessMs: 0,
  rateLimitUntilMs: 0,
  lastResult: null,
};

function getRailRadarApiKey(): string {
  return process.env.RAILWAY_API_KEY?.trim() || '';
}

export function getTrainSchedule(trainNumber: string) {
  const train = db.prepare(`SELECT * FROM trains WHERE train_number = ?`).get(trainNumber) as Record<string, unknown> | undefined;
  if (!train) return null;
  const stations = db.prepare(`
    SELECT * FROM train_stations WHERE train_number = ? ORDER BY seq ASC
  `).all(trainNumber);
  return {
    ...train,
    train_number: String(train.train_number || trainNumber),
    train_name: trainNumber === LOCKED_LIVE_TRAIN_NUMBER ? LOCKED_LIVE_TRAIN_NAME : String(train.train_name || ''),
    distance_km: Number(train.distance_km || 0),
    running_days: JSON.parse(String(train.running_days || '[]')) as string[],
    stations,
  };
}

export function getRanchiDaltonganjTrains(filters?: {
  day?: string;
  search?: string;
  dailyOnly?: boolean;
  specialOnly?: boolean;
}) {
  const rows = db.prepare(`
    SELECT * FROM trains WHERE ranchi_dep IS NOT NULL AND daltonganj_arr IS NOT NULL ORDER BY ranchi_dep ASC
  `).all() as Array<Record<string, unknown>>;

  return rows
    .map((t): Record<string, unknown> & {
      train_number: string;
      train_name: string;
      is_daily: number;
      is_special: number;
      running_days: string[];
      stations: unknown[];
    } => ({
      ...t,
      train_number: String(t.train_number || ''),
      train_name: String(t.train_name || ''),
      is_daily: Number(t.is_daily || 0),
      is_special: Number(t.is_special || 0),
      running_days: JSON.parse(String(t.running_days || '[]')) as string[],
      stations: db.prepare(`SELECT * FROM train_stations WHERE train_number = ? ORDER BY seq ASC`).all(String(t.train_number)),
    }))
    .filter((t) => {
      if (filters?.dailyOnly && !t.is_daily && t.running_days.length < 7) return false;
      if (filters?.specialOnly && !t.is_special) return false;
      if (filters?.day && !t.running_days.includes(filters.day)) return false;
      if (filters?.search) {
        const q = filters.search.toLowerCase();
        if (!t.train_number.toLowerCase().includes(q) && !t.train_name.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
}

function parseFiniteCoord(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function extractGpsCoordinates(data: Record<string, unknown>): {
  latitude: number | null;
  longitude: number | null;
  gpsAvailable: boolean;
} {
  const curLoc = (typeof data.currentLocation === 'object' && data.currentLocation ? data.currentLocation : {}) as Record<string, unknown>;
  const locObj = (typeof data.location === 'object' && data.location ? data.location : {}) as Record<string, unknown>;
  const curCoords = (typeof curLoc.coordinates === 'object' && curLoc.coordinates ? curLoc.coordinates : {}) as Record<string, unknown>;
  const curStation = (typeof data.currentStation === 'object' && data.currentStation ? data.currentStation : {}) as Record<string, unknown>;

  const lat =
    parseFiniteCoord(curLoc.latitude) ??
    parseFiniteCoord(curLoc.lat) ??
    parseFiniteCoord(curCoords.latitude) ??
    parseFiniteCoord(curCoords.lat) ??
    parseFiniteCoord(locObj.latitude) ??
    parseFiniteCoord(locObj.lat) ??
    parseFiniteCoord(curStation.latitude) ??
    parseFiniteCoord(curStation.lat) ??
    parseFiniteCoord(data.latitude) ??
    parseFiniteCoord(data.lat);

  const lng =
    parseFiniteCoord(curLoc.longitude) ??
    parseFiniteCoord(curLoc.lng) ??
    parseFiniteCoord(curLoc.lon) ??
    parseFiniteCoord(curCoords.longitude) ??
    parseFiniteCoord(curCoords.lng) ??
    parseFiniteCoord(curCoords.lon) ??
    parseFiniteCoord(locObj.longitude) ??
    parseFiniteCoord(locObj.lng) ??
    parseFiniteCoord(locObj.lon) ??
    parseFiniteCoord(curStation.longitude) ??
    parseFiniteCoord(curStation.lng) ??
    parseFiniteCoord(curStation.lon) ??
    parseFiniteCoord(data.longitude) ??
    parseFiniteCoord(data.lng) ??
    parseFiniteCoord(data.lon);

  if (
    lat !== null &&
    lng !== null &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0)
  ) {
    return { latitude: lat, longitude: lng, gpsAvailable: true };
  }

  return { latitude: null, longitude: null, gpsAvailable: false };
}

function hydrateCachedRow(row: Record<string, unknown> | undefined): LiveTrainStatusPayload | null {
  if (!row) return null;
  const lat = parseFiniteCoord(row.latitude);
  const lng = parseFiniteCoord(row.longitude);
  const gpsAvailable = lat !== null && lng !== null && (lat !== 0 || lng !== 0);
  let updates: LiveStationUpdate[] = [];
  try {
    updates = row.station_updates_json ? JSON.parse(String(row.station_updates_json)) : [];
  } catch {
    updates = [];
  }
  return {
    train_number: LOCKED_LIVE_TRAIN_NUMBER,
    train_name: LOCKED_LIVE_TRAIN_NAME,
    journey_date: String(row.journey_date || ''),
    source_provider: String(row.source_provider || 'railradar'),
    current_station_code: String(row.current_station_code || ''),
    current_station_name: String(row.current_station_name || ''),
    previous_station_code: String(row.previous_station_code || ''),
    previous_station_name: String(row.previous_station_name || ''),
    next_station_code: String(row.next_station_code || ''),
    next_station_name: String(row.next_station_name || ''),
    delay_minutes: Number(row.delay_minutes ?? 0) || 0,
    status_text: String(row.status_text || ''),
    platform: String(row.platform || ''),
    distance_travelled_km: Number(row.distance_travelled_km ?? 0) || 0,
    distance_remaining_km: Number(row.distance_remaining_km ?? 0) || 0,
    speed_kmh: row.speed_kmh !== null && row.speed_kmh !== undefined ? Number(row.speed_kmh) : null,
    latitude: gpsAvailable ? lat : null,
    longitude: gpsAvailable ? lng : null,
    gps_available: gpsAvailable,
    coach_position: String(row.coach_position || ''),
    station_updates: updates,
    last_updated_at: String(row.last_updated_at || ''),
  };
}

function getLatestSavedRow(): Record<string, unknown> | undefined {
  return db.prepare(`
    SELECT * FROM train_running_status
    WHERE train_number = ?
    ORDER BY last_updated_at DESC
    LIMIT 1
  `).get(LOCKED_LIVE_TRAIN_NUMBER) as Record<string, unknown> | undefined;
}

function formatHttpErrorReason(status: number): string {
  switch (status) {
    case 401:
      return 'RailRadar API authentication failed (HTTP 401). Check the backend RAILWAY_API_KEY configuration. Showing verified timetable fallback.';
    case 403:
      return 'RailRadar API access forbidden (HTTP 403). Verify API key permissions or subscription plan. Showing verified timetable fallback.';
    case 404:
      return 'Live running data for Train 13352 — Dhanbad Express is currently unavailable (HTTP 404). Showing verified timetable fallback.';
    case 422:
      return 'RailRadar rejected the live tracking request parameters for Train 13352 (HTTP 422). Showing verified timetable fallback.';
    case 429:
      return 'RailRadar API rate limit exceeded (HTTP 429). Automatic refresh is temporarily paused to respect API limits. Showing verified timetable fallback.';
    default:
      return `RailRadar API returned HTTP ${status}. Showing verified timetable fallback.`;
  }
}

export async function getLiveTrainStatus(
  trainNumber: string,
  options?: { force?: boolean }
): Promise<LiveTrainResponse> {
  if (trainNumber !== LOCKED_LIVE_TRAIN_NUMBER) {
    return {
      trainNumber: LOCKED_LIVE_TRAIN_NUMBER,
      trainName: LOCKED_LIVE_TRAIN_NAME,
      liveAvailable: false,
      httpStatus: 400,
      reason: 'Live train tracking is strictly restricted to Train 13352 — Dhanbad Express.',
      apiConfigured: Boolean(getRailRadarApiKey()),
      provider: 'railradar',
      lastCheckedAt: new Date().toISOString(),
      schedule: getTrainSchedule(LOCKED_LIVE_TRAIN_NUMBER),
      liveStatus: null,
    };
  }

  const schedule = getTrainSchedule(LOCKED_LIVE_TRAIN_NUMBER);
  const apiKey = getRailRadarApiKey();
  const nowMs = Date.now();
  const force = Boolean(options?.force);

  if (!apiKey) {
    return {
      trainNumber: LOCKED_LIVE_TRAIN_NUMBER,
      trainName: LOCKED_LIVE_TRAIN_NAME,
      liveAvailable: false,
      httpStatus: 401,
      reason: 'Backend RAILWAY_API_KEY is not configured. Live status cannot be fetched; displaying verified 13352 Dhanbad Express timetable.',
      apiConfigured: false,
      provider: 'railradar',
      lastCheckedAt: new Date().toISOString(),
      schedule,
      liveStatus: null,
    };
  }

  // Respect HTTP 429 backoff window
  if (nowMs < cache.rateLimitUntilMs && cache.lastResult) {
    return {
      ...cache.lastResult,
      fromCache: true,
    };
  }

  // Respect 60s API cadence and prevent duplicate bursts across components
  const cacheAgeMs = nowMs - cache.lastAttemptMs;
  if (cache.lastResult && ((!force && cacheAgeMs < MIN_AUTO_CACHE_MS) || (force && cacheAgeMs < MIN_FORCE_COOLDOWN_MS))) {
    return {
      ...cache.lastResult,
      fromCache: true,
    };
  }

  cache.lastAttemptMs = nowMs;

  try {
    const resp = await fetch(RAILRADAR_LIVE_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!resp.ok) {
      if (resp.status === 429) {
        cache.rateLimitUntilMs = Date.now() + RATE_LIMIT_BACKOFF_MS;
      }
      const result: LiveTrainResponse = {
        trainNumber: LOCKED_LIVE_TRAIN_NUMBER,
        trainName: LOCKED_LIVE_TRAIN_NAME,
        liveAvailable: false,
        httpStatus: resp.status,
        reason: formatHttpErrorReason(resp.status),
        apiConfigured: true,
        provider: 'railradar',
        lastCheckedAt: new Date().toISOString(),
        schedule,
        liveStatus: hydrateCachedRow(getLatestSavedRow()),
      };
      cache.lastResult = result;
      return result;
    }

    const payload = (await resp.json()) as Record<string, unknown>;
    const data = (payload.data && typeof payload.data === 'object' ? payload.data : payload) as Record<string, unknown>;

    if (!data || payload.success === false) {
      const result: LiveTrainResponse = {
        trainNumber: LOCKED_LIVE_TRAIN_NUMBER,
        trainName: LOCKED_LIVE_TRAIN_NAME,
        liveAvailable: false,
        httpStatus: 404,
        reason: String(payload.message || payload.error || 'Live running status for Train 13352 — Dhanbad Express is currently not active. Displaying verified timetable.'),
        apiConfigured: true,
        provider: 'railradar',
        lastCheckedAt: new Date().toISOString(),
        schedule,
        liveStatus: null,
      };
      cache.lastResult = result;
      return result;
    }

    const curLoc = (typeof data.currentLocation === 'object' && data.currentLocation ? data.currentLocation : {}) as Record<string, unknown>;
    const prevHalt = (typeof data.previousHalt === 'object' && data.previousHalt ? data.previousHalt : typeof data.previousStation === 'object' && data.previousStation ? data.previousStation : {}) as Record<string, unknown>;
    const nextHalt = (typeof data.nextHalt === 'object' && data.nextHalt ? data.nextHalt : typeof data.nextStation === 'object' && data.nextStation ? data.nextStation : {}) as Record<string, unknown>;
    const trainInfo = (typeof data.train === 'object' && data.train ? data.train : {}) as Record<string, unknown>;

    const rawRoute = Array.isArray(data.route) ? (data.route as Array<Record<string, unknown>>) : [];
    const halts: LiveStationUpdate[] = rawRoute
      .filter((r) => r.isHalt !== false)
      .map((r) => {
        const status = String(r.status || '');
        const expectedArr = r.actualArrival ? String(r.actualArrival) : r.expectedArrival ? String(r.expectedArrival) : null;
        const expectedDep = r.actualDeparture ? String(r.actualDeparture) : r.expectedDeparture ? String(r.expectedDeparture) : null;
        return {
          sequence: Number(r.sequence || 0),
          stationCode: String(r.stationCode || ''),
          stationName: String(r.stationName || ''),
          status,
          scheduledArrival: r.scheduledArrival ? String(r.scheduledArrival) : null,
          scheduledDeparture: r.scheduledDeparture ? String(r.scheduledDeparture) : null,
          expectedArrival: expectedArr,
          expectedDeparture: expectedDep,
          delayArrival: typeof r.delayArrival === 'number' ? r.delayArrival : null,
          delayDeparture: typeof r.delayDeparture === 'number' ? r.delayDeparture : null,
          platform: r.platform ? String(r.platform) : null,
          distanceKm: typeof r.distance === 'number' ? r.distance : null,
          provenance: r.provenance ? String(r.provenance) : null,
        };
      });

    const currentStationCode = String(curLoc.stationCode || data.current_station_code || '');
    const currentStationName = String(curLoc.stationName || data.current_station_name || '');
    const previousStationCode = String(prevHalt.stationCode || '');
    const previousStationName = String(prevHalt.stationName || data.previous_station_name || '');
    const nextStationCode = String(nextHalt.stationCode || '');
    const nextStationName = String(nextHalt.stationName || data.next_station_name || '');

    const currentHaltMatch = halts.find((h) => h.stationCode === currentStationCode);
    const delayMinutes = Number(data.delayMinutes ?? curLoc.delayMinutes ?? 0) || 0;
    const statusText = String(curLoc.status || data.status || 'Running');
    const platform = currentHaltMatch?.platform || String(data.platform || '');
    const distTravelled = Number(curLoc.distanceFromOriginKm ?? 0) || 0;
    const totalRouteDist = Number(trainInfo.distance ?? (schedule ? schedule.distance_km : 2535));
    const distRemaining = distTravelled > 0 ? Math.max(0, Number((totalRouteDist - distTravelled).toFixed(1))) : 0;
    const speedKmh = typeof curLoc.speedKmh === 'number' ? curLoc.speedKmh : null;
    const coachPosition = String(trainInfo.coachPosition || '');
    const startDate = String(data.startDate || new Date().toISOString().slice(0, 10));
    const lastUpdatedAt = String(data.lastUpdatedAt || new Date().toISOString());
    const gps = extractGpsCoordinates(data);

    db.prepare(`
      INSERT INTO train_running_status (
        train_number, journey_date, source_provider,
        current_station_code, current_station_name,
        previous_station_code, previous_station_name,
        next_station_code, next_station_name,
        delay_minutes, status_text, platform,
        distance_travelled_km, distance_remaining_km,
        speed_kmh, latitude, longitude, http_status, coach_position,
        station_updates_json, last_updated_at
      ) VALUES (?, ?, 'railradar', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 200, ?, ?, ?)
      ON CONFLICT(train_number, journey_date) DO UPDATE SET
        source_provider = 'railradar',
        current_station_code = excluded.current_station_code,
        current_station_name = excluded.current_station_name,
        previous_station_code = excluded.previous_station_code,
        previous_station_name = excluded.previous_station_name,
        next_station_code = excluded.next_station_code,
        next_station_name = excluded.next_station_name,
        delay_minutes = excluded.delay_minutes,
        status_text = excluded.status_text,
        platform = excluded.platform,
        distance_travelled_km = excluded.distance_travelled_km,
        distance_remaining_km = excluded.distance_remaining_km,
        speed_kmh = excluded.speed_kmh,
        latitude = excluded.latitude,
        longitude = excluded.longitude,
        http_status = 200,
        coach_position = excluded.coach_position,
        station_updates_json = excluded.station_updates_json,
        last_updated_at = excluded.last_updated_at
    `).run(
      LOCKED_LIVE_TRAIN_NUMBER,
      startDate,
      currentStationCode,
      currentStationName,
      previousStationCode,
      previousStationName,
      nextStationCode,
      nextStationName,
      delayMinutes,
      statusText,
      platform,
      distTravelled,
      distRemaining,
      speedKmh,
      gps.latitude,
      gps.longitude,
      coachPosition,
      JSON.stringify(halts),
      lastUpdatedAt
    );

    const liveStatus: LiveTrainStatusPayload = {
      train_number: LOCKED_LIVE_TRAIN_NUMBER,
      train_name: LOCKED_LIVE_TRAIN_NAME,
      journey_date: startDate,
      source_provider: 'railradar',
      current_station_code: currentStationCode,
      current_station_name: currentStationName,
      previous_station_code: previousStationCode,
      previous_station_name: previousStationName,
      next_station_code: nextStationCode,
      next_station_name: nextStationName,
      delay_minutes: delayMinutes,
      status_text: statusText,
      platform,
      distance_travelled_km: distTravelled,
      distance_remaining_km: distRemaining,
      speed_kmh: speedKmh,
      latitude: gps.latitude,
      longitude: gps.longitude,
      gps_available: gps.gpsAvailable,
      coach_position: coachPosition,
      station_updates: halts,
      last_updated_at: lastUpdatedAt,
    };

    const result: LiveTrainResponse = {
      trainNumber: LOCKED_LIVE_TRAIN_NUMBER,
      trainName: LOCKED_LIVE_TRAIN_NAME,
      liveAvailable: true,
      httpStatus: 200,
      apiConfigured: true,
      provider: 'railradar',
      lastCheckedAt: new Date().toISOString(),
      schedule,
      liveStatus,
    };
    cache.lastSuccessMs = Date.now();
    cache.lastResult = result;
    return result;
  } catch (err) {
    const result: LiveTrainResponse = {
      trainNumber: LOCKED_LIVE_TRAIN_NUMBER,
      trainName: LOCKED_LIVE_TRAIN_NAME,
      liveAvailable: false,
      httpStatus: 503,
      reason: `Unable to reach RailRadar (${err instanceof Error ? err.message : 'network error'}). Showing verified timetable fallback.`,
      apiConfigured: true,
      provider: 'railradar',
      lastCheckedAt: new Date().toISOString(),
      schedule,
      liveStatus: hydrateCachedRow(getLatestSavedRow()),
    };
    cache.lastResult = result;
    return result;
  }
}
