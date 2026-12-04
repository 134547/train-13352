import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, formatINR, getAuthFileUrl } from '../lib/api';
import { exportToCsv, exportToExcel, exportToPdf } from '../lib/exportEngine';
import { ConfirmDialog, EmptyState } from '../components/UiPrimitives';
import type { AuthUser, MetaPayload, StudentSummary } from '../types';

interface StudentsModuleProps {
  user: AuthUser;
  meta: MetaPayload;
  initialStudentId?: number;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const StudentsModule: React.FC<StudentsModuleProps> = ({ user, meta, initialStudentId, onNotify }) => {
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('Active');

  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentSummary | null>(null);
  const [profileStudentId, setProfileStudentId] = useState<number | null>(initialStudentId || null);
  const [profileData, setProfileData] = useState<{
    student: Record<string, unknown>;
    journeys: Array<Record<string, unknown>>;
    financial: Record<string, number>;
    transactions: Array<Record<string, unknown>>;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentSummary | null>(null);

  // Form State
  const [fullName, setFullName] = useState('');
  const [admissionNo, setAdmissionNo] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [courseId, setCourseId] = useState('');
  const [classId, setClassId] = useState('');
  const [stateId, setStateId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [blockId, setBlockId] = useState('');
  const [villageId, setVillageId] = useState('');
  const [postOffice, setPostOffice] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [additionalAddress, setAdditionalAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [notes, setNotes] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  const loadStudents = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ students: StudentSummary[] }>('/api/students');
      setStudents(res.students || []);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStudents();
  }, []);

  useEffect(() => {
    if (profileStudentId) {
      apiFetch<typeof profileData>(`/api/students/${profileStudentId}`)
        .then(setProfileData)
        .catch(() => {});
    } else {
      setProfileData(null);
    }
  }, [profileStudentId]);

  const filtered = useMemo(() => {
    return students.filter((s) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (courseFilter && s.course_code !== courseFilter) return false;
      if (classFilter && s.class_name !== classFilter) return false;
      if (districtFilter && s.district_name !== districtFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit = [s.full_name, s.student_uid, s.admission_no, s.village_name, s.district_name, s.course_code, s.class_name, s.phone]
          .some((v) => String(v || '').toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [students, search, courseFilter, classFilter, districtFilter, statusFilter]);

  const openAdd = () => {
    setEditingStudent(null);
    setFullName('');
    setAdmissionNo('');
    setFatherName('');
    setPhone('');
    setWhatsapp('');
    const chs = meta.courses.find((c) => c.code === 'CHS');
    setCourseId(chs ? String(chs.id) : '');
    setClassId('');
    const jh = meta.states.find((s) => s.name === 'Jharkhand');
    setStateId(jh ? String(jh.id) : '');
    setDistrictId('');
    setBlockId('');
    setVillageId('');
    setPostOffice('');
    setPinCode('');
    setAdditionalAddress('');
    setOpeningBalance('0');
    setNotes('');
    setPhotoFile(null);
    setFormOpen(true);
  };

  const openEdit = async (s: StudentSummary) => {
    try {
      const detail = await apiFetch<{ student: Record<string, unknown> }>(`/api/students/${s.id}`);
      const st = detail.student;
      setEditingStudent(s);
      setFullName(String(st.full_name || ''));
      setAdmissionNo(String(st.admission_no || ''));
      setFatherName(String(st.father_name || ''));
      setPhone(String(st.phone || ''));
      setWhatsapp(String(st.whatsapp || ''));
      setCourseId(st.course_id ? String(st.course_id) : '');
      setClassId(st.class_id ? String(st.class_id) : '');
      setStateId(st.state_id ? String(st.state_id) : '');
      setDistrictId(st.district_id ? String(st.district_id) : '');
      setBlockId(st.block_id ? String(st.block_id) : '');
      setVillageId(st.village_id ? String(st.village_id) : '');
      setPostOffice(String(st.post_office || ''));
      setPinCode(String(st.pin_code || ''));
      setAdditionalAddress(String(st.additional_address || ''));
      setOpeningBalance(String(st.opening_balance || 0));
      setNotes(String(st.notes || ''));
      setPhotoFile(null);
      setFormOpen(true);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load student details.');
    }
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append('full_name', fullName);
    fd.append('admission_no', admissionNo);
    fd.append('father_name', fatherName);
    fd.append('phone', phone);
    fd.append('whatsapp', whatsapp);
    if (courseId) fd.append('course_id', courseId);
    if (classId) fd.append('class_id', classId);
    if (stateId) fd.append('state_id', stateId);
    if (districtId) fd.append('district_id', districtId);
    if (blockId) fd.append('block_id', blockId);
    if (villageId) fd.append('village_id', villageId);
    fd.append('post_office', postOffice);
    fd.append('pin_code', pinCode);
    fd.append('additional_address', additionalAddress);
    fd.append('opening_balance', openingBalance);
    fd.append('notes', notes);
    if (photoFile) fd.append('photo', photoFile);

    try {
      if (editingStudent) {
        await apiFetch(`/api/students/${editingStudent.id}`, { method: 'PUT', body: fd });
        onNotify('success', 'Student updated successfully.');
      } else {
        await apiFetch('/api/students', { method: 'POST', body: fd });
        onNotify('success', 'Student added successfully.');
      }
      setFormOpen(false);
      await loadStudents();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save student.');
    }
  };

  const handleBulkImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch<{ imported: number; skipped: number }>('/api/students/import', { method: 'POST', body: fd });
      onNotify('success', `Imported ${res.imported} students (${res.skipped} skipped).`);
      await loadStudents();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      e.target.value = '';
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await apiFetch<{ message?: string }>(`/api/students/${deleteTarget.id}`, { method: 'DELETE' });
      onNotify('success', res.message || 'Student removed.');
      setDeleteTarget(null);
      await loadStudents();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const availableClasses = meta.classes.filter((c) => !courseId || String(c.course_id) === courseId);
  const availableDistricts = meta.districts.filter((d) => !stateId || String(d.state_id) === stateId);
  const availableBlocks = meta.blocks.filter((b) => !districtId || String(b.district_id) === districtId);
  const availableVillages = meta.villages.filter((v) => !blockId || String(v.block_id) === blockId);

  const exportCols = [
    { key: 'student_uid', label: 'Student ID' },
    { key: 'full_name', label: 'Full Name' },
    { key: 'course_code', label: 'Course' },
    { key: 'class_name', label: 'Class' },
    { key: 'district_name', label: 'District' },
    { key: 'village_name', label: 'Village' },
    { key: 'total_received', label: 'Deposited', isCurrency: true },
    { key: 'total_expenses', label: 'Expenses', isCurrency: true },
    { key: 'balance', label: 'Balance', isCurrency: true },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Students Directory</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Jharkhand student records across CHS (U1–U7), SMS, and PG with dependent geography and individual ledgers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportToPdf({ title: 'DHIU Jharkhand Students Directory', columns: exportCols, rows: filtered as unknown as Record<string, unknown>[], fileName: 'DHIU_Students_Directory', reportType: 'Student Directory' })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => exportToExcel({ fileName: 'DHIU_Students', reportName: 'Students Directory', sheets: [{ name: 'Students', columns: exportCols, rows: filtered as unknown as Record<string, unknown>[] }] })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>

          {user.is_main_admin && (
            <>
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                <Upload className="w-3.5 h-3.5" />
                <span>Import CSV/XLSX</span>
                <input type="file" accept=".csv,.xlsx,.xls" onChange={handleBulkImport} className="hidden" />
              </label>
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white px-4 py-2 text-xs font-semibold hover:bg-blue-800"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Student</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-xs space-y-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <div className="col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 sm:top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, village..."
              className="w-full min-h-[42px] sm:min-h-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <select value={courseFilter} onChange={(e) => { setCourseFilter(e.target.value); setClassFilter(''); }} className="min-h-[42px] sm:min-h-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs">
            <option value="">All Courses</option>
            {meta.courses.map((c) => <option key={c.id} value={c.code}>{c.code}</option>)}
          </select>
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="min-h-[42px] sm:min-h-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs">
            <option value="">All Classes</option>
            {meta.classes.filter((cl) => !courseFilter || cl.course_code === courseFilter).map((cl) => (
              <option key={cl.id} value={cl.name}>{cl.course_code} · {cl.name}</option>
            ))}
          </select>
          <select value={districtFilter} onChange={(e) => setDistrictFilter(e.target.value)} className="min-h-[42px] sm:min-h-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs">
            <option value="">All Districts</option>
            {meta.districts.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="min-h-[42px] sm:min-h-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs">
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
            <option value="Archived">Archived</option>
          </select>
        </div>
      </div>

      {/* Mobile Cards + Desktop Table */}
      {loading ? (
        <div className="h-48 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="w-5 h-5" />}
          title="No students found"
          description="Add individual students or bulk import from CSV/Excel to populate the Jharkhand student directory."
          actionLabel={user.is_main_admin ? 'Add First Student' : undefined}
          onAction={user.is_main_admin ? openAdd : undefined}
        />
      ) : (
        <>
          {/* Mobile Native App Card List */}
          <div className="md:hidden space-y-2.5">
            {filtered.map((s) => (
              <div
                key={s.id}
                onClick={() => setProfileStudentId(s.id)}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-xs active:scale-[0.99] transition-transform cursor-pointer space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {s.photo_path ? (
                      <img src={getAuthFileUrl(s.photo_path) || ''} alt={s.full_name} className="w-11 h-11 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0" />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center font-bold text-xs shrink-0">
                        {s.full_name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">{s.full_name}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {s.course_code || '—'} · {s.class_name || '—'} · {s.district_name || 'Jharkhand'}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 truncate">
                        {s.student_uid}{s.village_name ? ` · ${s.village_name}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-sm font-mono font-extrabold tabular-nums ${s.balance < 0 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {formatINR(s.balance)}
                    </div>
                    <div className="text-[10px] text-slate-400">Balance</div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                  <div className="flex items-center gap-3 font-mono tabular-nums">
                    <span className="text-emerald-600 dark:text-emerald-400">In {formatINR(s.total_received)}</span>
                    <span className="text-rose-600 dark:text-rose-400">Out {formatINR(s.total_expenses)}</span>
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setProfileStudentId(s.id)}
                      className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center"
                      aria-label="View student profile"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    {user.is_main_admin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center"
                          aria-label="Edit student"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
                          className="min-w-[36px] min-h-[36px] rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 flex items-center justify-center"
                          aria-label="Delete student"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-3 text-left font-semibold">Student</th>
                  <th className="py-2.5 px-3 text-left font-semibold">Course / Class</th>
                  <th className="py-2.5 px-3 text-left font-semibold">District / Village</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Deposited</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Expenses</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Balance</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5">
                        {s.photo_path ? (
                          <img src={getAuthFileUrl(s.photo_path) || ''} alt={s.full_name} className="w-8 h-8 rounded-full object-cover border border-slate-200" />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center font-bold text-[11px]">
                            {s.full_name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">{s.full_name}</div>
                          <div className="text-[11px] font-mono text-slate-500">{s.student_uid}{s.admission_no ? ` · ${s.admission_no}` : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-medium text-slate-800 dark:text-slate-200">{s.course_code || '—'}</span>
                      <span className="text-slate-400"> · </span>
                      <span className="font-mono">{s.class_name || '—'}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                      {s.district_name || '—'}{s.village_name ? `, ${s.village_name}` : ''}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 font-medium">{formatINR(s.total_received)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-600 font-medium">{formatINR(s.total_expenses)}</td>
                    <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${s.balance < 0 ? 'text-red-600' : 'text-slate-900 dark:text-white'}`}>
                      {formatINR(s.balance)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setProfileStudentId(s.id)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400"
                          title="View Complete Profile"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {user.is_main_admin && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(s)}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                              title="Edit Student"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s)}
                              className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950 text-red-600"
                              title="Delete / Archive Student"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </>
      )}

      {/* Add/Edit Student Sheet/Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4 overflow-y-auto animate-fade-fast">
          <div className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl max-h-[90vh] overflow-y-auto animate-sheet-up">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-3" />
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold">{editingStudent ? 'Edit Student' : 'Add New Student'}</h2>
              <button type="button" onClick={() => setFormOpen(false)} className="p-2 -mr-2 rounded-xl text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveStudent} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Full Name *</label>
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Admission Number (optional)</label>
                <input value={admissionNo} onChange={(e) => setAdmissionNo(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Father&apos;s Name (optional)</label>
                <input value={fatherName} onChange={(e) => setFatherName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Student Photograph</label>
                <input type="file" accept="image/*" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} className="w-full text-xs" />
              </div>
              <div>
                <label className="block font-medium mb-1">Phone Number (optional)</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">WhatsApp Number (optional)</label>
                <input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Course</label>
                <select value={courseId} onChange={(e) => { setCourseId(e.target.value); setClassId(''); }} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="">Select Course</option>
                  {meta.courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Class / Level</label>
                <select value={classId} onChange={(e) => setClassId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="">Select Class</option>
                  {availableClasses.map((cl) => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">State</label>
                <select value={stateId} onChange={(e) => { setStateId(e.target.value); setDistrictId(''); setBlockId(''); setVillageId(''); }} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="">Select State</option>
                  {meta.states.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">District</label>
                <select value={districtId} onChange={(e) => { setDistrictId(e.target.value); setBlockId(''); setVillageId(''); }} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="">Select District</option>
                  {availableDistricts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Block</label>
                <select value={blockId} onChange={(e) => { setBlockId(e.target.value); setVillageId(''); }} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="">Select Block</option>
                  {availableBlocks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Village / Area</label>
                <select
                  value={villageId}
                  onChange={(e) => {
                    setVillageId(e.target.value);
                    const v = meta.villages.find((x) => String(x.id) === e.target.value);
                    if (v?.post_office) setPostOffice(v.post_office);
                    if (v?.pin_code) setPinCode(v.pin_code);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  <option value="">Select Village</option>
                  {availableVillages.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Post Office</label>
                <input value={postOffice} onChange={(e) => setPostOffice(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">PIN Code</label>
                <input value={pinCode} onChange={(e) => setPinCode(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Opening Balance (₹)</label>
                <input type="number" step="0.01" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block font-medium mb-1">Additional Address</label>
                <input value={additionalAddress} onChange={(e) => setAdditionalAddress(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Notes</label>
                <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700">Save Student</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Complete Student Profile Bottom Sheet / Modal */}
      {profileData && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4 overflow-y-auto animate-fade-fast">
          <div className="w-full sm:max-w-4xl rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl max-h-[92vh] overflow-y-auto space-y-5 animate-sheet-up">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                {profileData.student.photo_path ? (
                  <img src={getAuthFileUrl(String(profileData.student.photo_path)) || ''} alt={String(profileData.student.full_name)} className="w-14 h-14 rounded-full object-cover border" />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center text-lg">
                    {String(profileData.student.full_name || '').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2 className="text-lg font-bold">{String(profileData.student.full_name)}</h2>
                  <div className="text-xs text-slate-500">
                    {String(profileData.student.student_uid)} · {String(profileData.student.course_code || '')} {String(profileData.student.class_name || '')} · {String(profileData.student.district_name || '')}, {String(profileData.student.village_name || '')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportToPdf({
                      title: `Student Complete Report — ${String(profileData.student.full_name)}`,
                      subtitle: `ID: ${String(profileData.student.student_uid)} | Course: ${String(profileData.student.course_code || '')} ${String(profileData.student.class_name || '')} | District: ${String(profileData.student.district_name || '')}`,
                      columns: [
                        { key: 'date', label: 'Date' },
                        { key: 'tx_code', label: 'Ref' },
                        { key: 'title', label: 'Description' },
                        { key: 'payment_method', label: 'Mode' },
                        { key: 'debit', label: 'Debit', isCurrency: true },
                        { key: 'credit', label: 'Credit', isCurrency: true },
                        { key: 'running_balance', label: 'Balance', isCurrency: true },
                      ],
                      rows: profileData.transactions,
                      summaryLines: [
                        { label: 'Opening Balance', value: formatINR(profileData.financial.opening_balance) },
                        { label: 'Money Received', value: formatINR(profileData.financial.total_received) },
                        { label: 'Personal Expenses', value: formatINR(profileData.financial.personal_expenses) },
                        { label: 'Group Share', value: formatINR(profileData.financial.group_expenses) },
                        { label: 'Final Balance', value: formatINR(profileData.financial.balance) },
                      ],
                      includeSignature: true,
                      fileName: `Student_Report_${String(profileData.student.student_uid)}`,
                      reportType: 'Student Complete Report',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Student PDF</span>
                </button>
                <button type="button" onClick={() => setProfileStudentId(null)} className="p-1.5 text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
              </div>
            </div>

            {/* Financial Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                <span className="text-slate-500 block">Opening</span>
                <span className="font-mono font-bold text-sm">{formatINR(profileData.financial.opening_balance)}</span>
              </div>
              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3">
                <span className="text-emerald-700 dark:text-emerald-300 block">Received</span>
                <span className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-300">{formatINR(profileData.financial.total_received)}</span>
              </div>
              <div className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3">
                <span className="text-rose-700 dark:text-rose-300 block">Personal Exp</span>
                <span className="font-mono font-bold text-sm text-rose-700 dark:text-rose-300">{formatINR(profileData.financial.personal_expenses)}</span>
              </div>
              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-3">
                <span className="text-amber-700 dark:text-amber-300 block">Group Share</span>
                <span className="font-mono font-bold text-sm text-amber-700 dark:text-amber-300">{formatINR(profileData.financial.group_expenses)}</span>
              </div>
              <div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 p-3">
                <span className="text-blue-700 dark:text-blue-300 block">Final Balance</span>
                <span className="font-mono font-bold text-sm text-blue-700 dark:text-blue-300">{formatINR(profileData.financial.balance)}</span>
              </div>
            </div>

            {/* Journeys & Tickets */}
            <div>
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Journey &amp; Railway Ticket History</h3>
              {profileData.journeys.length === 0 ? (
                <p className="text-xs text-slate-400">Not assigned to any journeys yet.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                      <tr>
                        <th className="py-2 px-3 text-left">Journey</th>
                        <th className="py-2 px-3 text-left">Train / PNR</th>
                        <th className="py-2 px-3 text-left">Coach / Seat / Berth</th>
                        <th className="py-2 px-3 text-left">Ticket Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {profileData.journeys.map((j, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3 font-medium">{String(j.name)} ({String(j.start_date)})</td>
                          <td className="py-2 px-3 font-mono">{String(j.ticket_train_number || j.train_number || '—')} · PNR {String(j.pnr || '—')}</td>
                          <td className="py-2 px-3 font-mono">{String(j.coach || '—')} / {String(j.seat_number || '—')} ({String(j.berth_type || '—')})</td>
                          <td className="py-2 px-3">{String(j.ticket_status || 'Not Booked')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Chronological Ledger */}
            <div>
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Chronological Transaction Statement</h3>
              {profileData.transactions.length === 0 ? (
                <p className="text-xs text-slate-400">No ledger transactions yet.</p>
              ) : (
                <div className="max-h-60 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 text-left">Date &amp; Time</th>
                        <th className="py-2 px-3 text-left">Description</th>
                        <th className="py-2 px-3 text-left">Mode</th>
                        <th className="py-2 px-3 text-right">Debit</th>
                        <th className="py-2 px-3 text-right">Credit</th>
                        <th className="py-2 px-3 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {profileData.transactions.map((t, i) => (
                        <tr key={i}>
                          <td className="py-2 px-3 font-mono text-slate-500">{String(t.date)} {String(t.time || '').slice(0, 5)}</td>
                          <td className="py-2 px-3">{String(t.title)}</td>
                          <td className="py-2 px-3">{String(t.payment_method)}</td>
                          <td className="py-2 px-3 text-right font-mono text-rose-600">{Number(t.debit) > 0 ? formatINR(Number(t.debit)) : '—'}</td>
                          <td className="py-2 px-3 text-right font-mono text-emerald-600">{Number(t.credit) > 0 ? formatINR(Number(t.credit)) : '—'}</td>
                          <td className="py-2 px-3 text-right font-mono font-semibold">{formatINR(Number(t.running_balance))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete or Archive Student"
        description={`Are you sure you want to remove ${deleteTarget?.full_name}? Students with existing Khatabook financial records will be safely archived instead of deleted.`}
        confirmLabel="Proceed"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
