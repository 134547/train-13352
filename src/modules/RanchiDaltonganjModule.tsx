import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronDown, ChevronUp, Clock, Link2, MapPin, Search, Train } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AuthUser, Journey } from '../types';

interface RanchiDaltonganjModuleProps {
  user: AuthUser;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

interface TrainRow {
  train_number: string;
  train_name: string;
  train_type: string;
  running_days: string[];
  is_daily: number;
  is_special: number;
  ranchi_dep: string;
  daltonganj_arr: string;
  rnc_dto_duration: string;
  distance_km: number;
  source_name: string;
  effective_date: string;
  stations: Array<{ seq: number; station_code: string; station_name: string; scheduled_arrival: string | null; scheduled_departure: string | null; distance_km: number }>;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const RanchiDaltonganjModule: React.FC<RanchiDaltonganjModuleProps> = ({ user, onNotify }) => {
  const [trains, setTrains] = useState<TrainRow[]>([]);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [search, setSearch] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [dayFilter, setDayFilter] = useState('');
  const [frequencyFilter, setFrequencyFilter] = useState<'all' | 'daily' | 'weekly' | 'special'>('all');
  const [expandedTrain, setExpandedTrain] = useState<string | null>(null);
  const [associateTrain, setAssociateTrain] = useState<TrainRow | null>(null);
  const [targetJourneyId, setTargetJourneyId] = useState('');

  useEffect(() => {
    Promise.all([
      apiFetch<{ trains: TrainRow[] }>('/api/trains/ranchi-daltonganj/list'),
      apiFetch<{ journeys: Journey[] }>('/api/journeys'),
    ])
      .then(([tr, jr]) => {
        setTrains(tr.trains || []);
        setJourneys(jr.journeys || []);
        if (jr.journeys?.length) setTargetJourneyId(String(jr.journeys[0].id));
      })
      .catch(() => {});
  }, []);

  const derivedWeekday = useMemo(() => {
    if (!selectedDate) return dayFilter;
    const d = new Date(selectedDate);
    if (Number.isNaN(d.getTime())) return dayFilter;
    return WEEKDAYS[d.getDay()];
  }, [selectedDate, dayFilter]);

  const filtered = useMemo(() => {
    return trains.filter((t) => {
      if (derivedWeekday && !t.running_days.includes(derivedWeekday)) return false;
      if (frequencyFilter === 'daily' && t.running_days.length < 7) return false;
      if (frequencyFilter === 'weekly' && t.running_days.length >= 7) return false;
      if (frequencyFilter === 'special' && !t.is_special) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!t.train_number.toLowerCase().includes(q) && !t.train_name.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [trains, derivedWeekday, frequencyFilter, search]);

  const handleAssociateJourney = async () => {
    if (!associateTrain || !targetJourneyId) return;
    try {
      await apiFetch(`/api/journeys/${targetJourneyId}`, {
        method: 'PUT',
        body: JSON.stringify({
          train_number: associateTrain.train_number,
          train_name: associateTrain.train_name,
        }),
      });
      onNotify('success', `Train ${associateTrain.train_number} associated with journey.`);
      setAssociateTrain(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to associate train.');
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight">Ranchi (RNC) → Daltonganj (DTO) Trains</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Verified connecting trains from Ranchi Junction to Daltonganj / Palamu with weekday schedules.
        </p>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 grid grid-cols-2 lg:grid-cols-5 gap-2.5 shadow-xs">
        <div className="col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search train number or name..."
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            title="Filter by journey date weekday"
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
          />
        </div>
        <select
          value={dayFilter}
          onChange={(e) => { setDayFilter(e.target.value); setSelectedDate(''); }}
          className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
        >
          <option value="">All Days</option>
          {WEEKDAYS.map((d) => <option key={d} value={d}>Runs {d}</option>)}
        </select>
        <select
          value={frequencyFilter}
          onChange={(e) => setFrequencyFilter(e.target.value as typeof frequencyFilter)}
          className="col-span-2 lg:col-span-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
        >
          <option value="all">All Frequencies</option>
          <option value="daily">Daily Trains Only</option>
          <option value="weekly">Weekly / Select Days</option>
          <option value="special">Special Trains</option>
        </select>
      </div>

      {derivedWeekday && (
        <div className="text-xs text-blue-700 dark:text-blue-300 font-medium">
          Showing trains operating on <span className="font-bold">{derivedWeekday}</span> ({filtered.length} found)
        </div>
      )}

      {/* Train Cards */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
            No trains operate on the selected day/filter between Ranchi and Daltonganj.
          </div>
        ) : (
          filtered.map((t) => {
            const isExpanded = expandedTrain === t.train_number;
            return (
              <div key={t.train_number} className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
                <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Train className="w-4 h-4 text-blue-600 shrink-0" />
                      <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">{t.train_number}</span>
                      <span className="font-semibold text-sm text-slate-900 dark:text-white">{t.train_name}</span>
                      <span className="text-[11px] text-slate-500">· {t.train_type}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      {WEEKDAYS.map((day) => {
                        const runs = t.running_days.includes(day);
                        return (
                          <span
                            key={day}
                            className={
                              runs
                                ? 'font-bold text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-300 dark:text-slate-700'
                            }
                          >
                            {day[0]}
                          </span>
                        );
                      })}
                      <span className="text-[10px] font-sans text-slate-400 ml-1">
                        ({t.running_days.length === 7 ? 'Daily' : t.running_days.join(', ')})
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-start gap-4 sm:gap-6 text-xs rounded-xl bg-slate-50 dark:bg-slate-950/70 md:bg-transparent md:dark:bg-transparent px-3 py-2 md:p-0">
                    <div>
                      <span className="text-[11px] text-slate-500 block">Ranchi (RNC)</span>
                      <span className="font-mono font-bold text-sm tabular-nums text-slate-900 dark:text-white">{t.ranchi_dep}</span>
                    </div>
                    <div className="text-center text-slate-400">
                      <Clock className="w-3.5 h-3.5 mx-auto mb-0.5" />
                      <span className="font-mono text-[11px] tabular-nums">{t.rnc_dto_duration}</span>
                    </div>
                    <div className="text-right md:text-left">
                      <span className="text-[11px] text-slate-500 block">Daltonganj (DTO)</span>
                      <span className="font-mono font-bold text-sm tabular-nums text-slate-900 dark:text-white">{t.daltonganj_arr}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedTrain(isExpanded ? null : t.train_number)}
                      className="flex-1 md:flex-none min-h-[40px] inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-[0.98]"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Route</span>
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {user.is_main_admin && journeys.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAssociateTrain(t)}
                        className="flex-1 md:flex-none min-h-[40px] inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-blue-800 active:scale-[0.98]"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Link Journey</span>
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2.5">
                    <div className="text-[11px] text-slate-500 flex flex-wrap justify-between gap-1">
                      <span>Source: {t.source_name} · Effective: {t.effective_date}</span>
                      <span className="font-mono tabular-nums">RNC–DTO Distance: {t.distance_km} km</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                      {t.stations.map((s) => (
                        <div key={s.seq} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-xs">
                          <div className="font-mono font-bold text-blue-700 dark:text-blue-400">{s.station_code}</div>
                          <div className="text-slate-700 dark:text-slate-300 truncate">{s.station_name}</div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                            {s.scheduled_arrival || 'Start'} / {s.scheduled_departure || 'End'}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Associate Train Bottom Sheet / Modal */}
      {associateTrain && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs sm:p-4 animate-fade-fast"
          onClick={() => setAssociateTrain(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl space-y-4 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden flex justify-center -mt-1 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Link Train {associateTrain.train_number} to Journey
            </h3>
            <select
              value={targetJourneyId}
              onChange={(e) => setTargetJourneyId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs"
            >
              {journeys.map((j) => <option key={j.id} value={j.id}>{j.name} ({j.journey_code})</option>)}
            </select>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setAssociateTrain(null)} className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">Cancel</button>
              <button type="button" onClick={handleAssociateJourney} className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold active:scale-[0.98]">Associate Train</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
