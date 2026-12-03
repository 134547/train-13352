import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { db, UPLOAD_ROOT } from './db.ts';
import {
  authenticateSession,
  checkIpRateLimit,
  createSession,
  getAdminClaimStatus,
  getOptionalAuthUser,
  hashPassword,
  hashToken,
  loadUserWithPermissions,
  LOCKOUT_MINUTES,
  logAudit,
  MAX_FAILED_ATTEMPTS,
  requireAuth,
  requireMainAdmin,
  requireWritePermission,
  verifyPassword,
} from './auth.ts';
import { runJourneyAutomationCycle } from './automation.ts';
import { seedOperationalDataset } from './demoSeed.ts';
import { getLiveTrainStatus, getRanchiDaltonganjTrains, getTrainSchedule } from './railway.ts';
import {
  getJourneyMasterReport,
  getReportingOverview,
  getStudentCompleteReport,
  getStudentLedgerSummaries,
  runCustomReportQuery,
} from './reports.ts';
import { extractTicketFromFile } from './ticketExtractor.ts';
import {
  discoverSpreadsheetInDrive,
  getLocalDatabaseSummary,
  inferDirtyTablesFromApiMutation,
  initializeAndSyncGoogleSpreadsheet,
  markTablesDirty,
  previewSheetTableFromGoogle,
  pullDatabaseFromGoogleSheets,
  pushTablesToGoogleSheets,
} from './googleSheetsDb.ts';

const ALLOWED_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIMES.has(file.mimetype) || file.originalname.match(/\.(pdf|jpg|jpeg|png|webp|csv|xlsx|xls)$/i)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Upload PDF, JPG, PNG, WEBP, CSV, or XLSX.'));
    }
  },
});

function saveUploadedBuffer(buffer: Buffer, originalName: string): string {
  const ext = path.extname(originalName).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
  const safeName = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`;
  const target = path.resolve(UPLOAD_ROOT, safeName);
  if (!target.startsWith(UPLOAD_ROOT + path.sep)) {
    throw new Error('Invalid upload target');
  }
  fs.writeFileSync(target, buffer);
  return safeName;
}

export function registerApiRoutes(app: express.Application) {
  const api = express.Router();

  // Track database mutations so pending Google Sheets updates are always visible
  api.use((req, res, next) => {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        const affected = inferDirtyTablesFromApiMutation(req.method, req.path);
        if (affected.length > 0) markTablesDirty(affected);
      }
    });
    next();
  });

  // ---------------- AUTHENTICATION ----------------
  api.get('/auth/status', (_req, res) => {
    res.json(getAdminClaimStatus());
  });

  api.post('/auth/setup-admin', (req, res) => {
    const status = getAdminClaimStatus();
    if (status.adminClaimed) {
      return res.status(409).json({ error: 'Main Admin password is already configured.' });
    }
    const { password } = req.body as { password?: string };
    if (!password || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }
    const hash = hashPassword(password);
    const updated = db.prepare(`
      UPDATE users SET password_hash = ?, updated_at = datetime('now')
      WHERE username = 'dilshad1345' AND password_hash IS NULL
    `).run(hash);

    if (updated.changes === 0) {
      return res.status(409).json({ error: 'Main Admin account already claimed.' });
    }

    const admin = db.prepare(`SELECT id, full_name FROM users WHERE username = 'dilshad1345'`).get() as { id: number; full_name: string };
    const token = createSession(admin.id, req);
    const authUser = loadUserWithPermissions(admin.id);
    logAudit({ id: admin.id, name: admin.full_name }, 'ADMIN_PASSWORD_INITIALIZED', 'Auth', admin.id);
    res.json({ token, user: authUser });
  });

  api.post('/auth/login', (req, res) => {
    const rate = checkIpRateLimit(req.ip || 'unknown');
    if (!rate.allowed) {
      return res.status(429).json({ error: `Too many login attempts. Retry in ${rate.retryAfterSec} seconds.` });
    }

    const { username, password } = req.body as { username?: string; password?: string };
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const userRow = db.prepare(`
      SELECT id, username, full_name, password_hash, is_active, failed_attempts, locked_until
      FROM users WHERE username = ?
    `).get(username.trim()) as {
      id: number; username: string; full_name: string; password_hash: string | null;
      is_active: number; failed_attempts: number; locked_until: string | null;
    } | undefined;

    if (!userRow) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    if (!userRow.is_active) {
      return res.status(403).json({ error: 'This user account is deactivated. Contact the Main Admin.' });
    }

    if (userRow.locked_until && new Date(userRow.locked_until).getTime() > Date.now()) {
      const minsLeft = Math.ceil((new Date(userRow.locked_until).getTime() - Date.now()) / 60000);
      return res.status(423).json({ error: `Account temporarily locked due to failed attempts. Try again in ${minsLeft} minute(s).` });
    }

    if (!userRow.password_hash || !verifyPassword(password, userRow.password_hash)) {
      const nextAttempts = (userRow.failed_attempts || 0) + 1;
      let lockedUntil: string | null = null;
      if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
        lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString();
      }
      db.prepare(`UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?`).run(nextAttempts, lockedUntil, userRow.id);
      logAudit({ id: userRow.id, name: userRow.full_name }, 'LOGIN_FAILED', 'Auth', userRow.id, { attempts: nextAttempts });
      return res.status(401).json({
        error: lockedUntil
          ? `Account locked for ${LOCKOUT_MINUTES} minutes after ${MAX_FAILED_ATTEMPTS} failed attempts.`
          : 'Invalid username or password.',
      });
    }

    db.prepare(`UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = datetime('now') WHERE id = ?`).run(userRow.id);
    const token = createSession(userRow.id, req);
    const authUser = loadUserWithPermissions(userRow.id);
    logAudit({ id: userRow.id, name: userRow.full_name }, 'USER_LOGIN', 'Auth', userRow.id);
    res.json({ token, user: authUser });
  });

  api.post('/auth/logout', requireAuth, (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token) {
      db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(hashToken(token));
    }
    if (req.authUser) {
      logAudit({ id: req.authUser.id, name: req.authUser.full_name }, 'USER_LOGOUT', 'Auth', req.authUser.id);
    }
    res.json({ ok: true });
  });

  api.get('/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.authUser });
  });

  api.post('/auth/change-password', requireAuth, (req, res) => {
    const { currentPassword, newPassword } = req.body as { currentPassword?: string; newPassword?: string };
    if (!currentPassword || !newPassword || newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }
    const user = req.authUser!;
    if (!user.is_main_admin) {
      return res.status(403).json({ error: 'Read-only accounts must ask the Main Admin to reset passwords.' });
    }
    const row = db.prepare(`SELECT password_hash FROM users WHERE id = ?`).get(user.id) as { password_hash: string };
    if (!verifyPassword(currentPassword, row.password_hash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(hashPassword(newPassword), user.id);
    logAudit({ id: user.id, name: user.full_name }, 'PASSWORD_CHANGED', 'Auth', user.id);
    res.json({ ok: true });
  });

  // ---------------- PUBLIC READ-ONLY FILE PREVIEW ----------------
  api.get('/files/:filename', (req, res) => {
    const safeFile = path.basename(req.params.filename);
    const resolved = path.resolve(UPLOAD_ROOT, safeFile);
    if (!resolved.startsWith(UPLOAD_ROOT + path.sep) || !fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'File not found' });
    }
    res.sendFile(resolved);
  });

  // ---------------- METADATA & CONFIG ----------------
  api.get('/meta', (req, res) => {
    const optionalUser = getOptionalAuthUser(req);
    const courses = db.prepare(`SELECT * FROM courses ORDER BY id ASC`).all();
    const classes = db.prepare(`SELECT ac.*, c.code AS course_code FROM academic_classes ac JOIN courses c ON c.id = ac.course_id ORDER BY c.id, ac.sort_order`).all();
    const states = db.prepare(`SELECT * FROM states ORDER BY name ASC`).all();
    const districts = db.prepare(`SELECT * FROM districts ORDER BY name ASC`).all();
    const blocks = db.prepare(`SELECT * FROM blocks ORDER BY name ASC`).all();
    const villages = db.prepare(`SELECT * FROM villages ORDER BY name ASC`).all();
    const expenseCategories = db.prepare(`SELECT * FROM expense_categories ORDER BY name ASC`).all();
    const roles = optionalUser?.is_main_admin ? db.prepare(`SELECT * FROM roles ORDER BY id ASC`).all() : [];
    const permissions = optionalUser?.is_main_admin ? db.prepare(`SELECT * FROM permissions ORDER BY module, code`).all() : [];

    res.json({ courses, classes, states, districts, blocks, villages, expenseCategories, roles, permissions });
  });

  api.post('/meta/classes', requireAuth, requireMainAdmin, (req, res) => {
    const { course_id, name } = req.body as { course_id: number; name: string };
    if (!course_id || !name?.trim()) return res.status(400).json({ error: 'Course and class name required.' });
    const maxOrder = (db.prepare(`SELECT COALESCE(MAX(sort_order), 0) as m FROM academic_classes WHERE course_id = ?`).get(course_id) as { m: number }).m;
    const info = db.prepare(`INSERT INTO academic_classes (course_id, name, sort_order) VALUES (?, ?, ?)`).run(course_id, name.trim(), maxOrder + 1);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'CLASS_ADDED', 'Settings', Number(info.lastInsertRowid), { name });
    res.json({ id: Number(info.lastInsertRowid) });
  });

  api.post('/meta/geography', requireAuth, requireMainAdmin, (req, res) => {
    const { type, parent_id, name, post_office, pin_code } = req.body as {
      type: 'state' | 'district' | 'block' | 'village';
      parent_id?: number;
      name: string;
      post_office?: string;
      pin_code?: string;
    };
    if (!name?.trim()) return res.status(400).json({ error: 'Name is required.' });
    if (type === 'state') {
      const r = db.prepare(`INSERT OR IGNORE INTO states (name) VALUES (?)`).run(name.trim());
      return res.json({ id: Number(r.lastInsertRowid) });
    }
    if (type === 'district' && parent_id) {
      const r = db.prepare(`INSERT OR IGNORE INTO districts (state_id, name) VALUES (?, ?)`).run(parent_id, name.trim());
      return res.json({ id: Number(r.lastInsertRowid) });
    }
    if (type === 'block' && parent_id) {
      const r = db.prepare(`INSERT OR IGNORE INTO blocks (district_id, name) VALUES (?, ?)`).run(parent_id, name.trim());
      return res.json({ id: Number(r.lastInsertRowid) });
    }
    if (type === 'village' && parent_id) {
      const r = db.prepare(`INSERT OR IGNORE INTO villages (block_id, name, post_office, pin_code) VALUES (?, ?, ?, ?)`).run(
        parent_id, name.trim(), post_office || null, pin_code || null
      );
      return res.json({ id: Number(r.lastInsertRowid) });
    }
    res.status(400).json({ error: 'Invalid geography request.' });
  });

  api.post('/meta/expense-categories', requireAuth, requireMainAdmin, (req, res) => {
    const { name } = req.body as { name: string };
    if (!name?.trim()) return res.status(400).json({ error: 'Category name is required.' });
    const r = db.prepare(`INSERT INTO expense_categories (name, is_system) VALUES (?, 0)`).run(name.trim());
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'EXPENSE_CATEGORY_CREATED', 'Settings', Number(r.lastInsertRowid), { name });
    res.json({ id: Number(r.lastInsertRowid) });
  });

  api.delete('/meta/expense-categories/:id', requireAuth, requireMainAdmin, (req, res) => {
    db.prepare(`DELETE FROM expense_categories WHERE id = ? AND is_system = 0`).run(Number(req.params.id));
    res.json({ ok: true });
  });

  // ---------------- GLOBAL SEARCH ----------------
  api.get('/search', (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ students: [], journeys: [], tickets: [], transactions: [] });
    const like = `%${q}%`;

    const students = db.prepare(`
      SELECT s.id, s.student_uid, s.admission_no, s.full_name, c.code AS course_code, ac.name AS class_name, d.name AS district_name
      FROM students s
      LEFT JOIN courses c ON c.id = s.course_id
      LEFT JOIN academic_classes ac ON ac.id = s.class_id
      LEFT JOIN districts d ON d.id = s.district_id
      LEFT JOIN villages v ON v.id = s.village_id
      WHERE s.full_name LIKE ? OR s.student_uid LIKE ? OR s.admission_no LIKE ? OR s.phone LIKE ? OR d.name LIKE ? OR v.name LIKE ?
      LIMIT 8
    `).all(like, like, like, like, like, like);

    const journeys = db.prepare(`
      SELECT id, journey_code, name, status, start_date, end_date
      FROM journeys WHERE name LIKE ? OR journey_code LIKE ? OR train_number LIKE ?
      LIMIT 5
    `).all(like, like, like);

    const tickets = db.prepare(`
      SELECT tp.id, tk.pnr, tk.train_number, tp.coach, tp.seat_number, tp.booking_status,
             COALESCE(s.full_name, tp.passenger_name) AS student_name, tp.journey_id
      FROM ticket_passengers tp
      JOIN tickets tk ON tk.id = tp.ticket_id
      LEFT JOIN students s ON s.id = tp.student_id
      WHERE tk.pnr LIKE ? OR tp.coach LIKE ? OR CAST(tp.seat_number AS TEXT) LIKE ? OR tp.passenger_name LIKE ? OR s.full_name LIKE ?
      LIMIT 8
    `).all(like, like, like, like, like);

    const transactions = db.prepare(`
      SELECT t.id, t.tx_code, t.title, t.amount, t.tx_type, t.payment_method, t.tx_date
      FROM transactions t
      WHERE t.is_void = 0 AND (t.tx_code LIKE ? OR t.title LIKE ? OR t.reference_no LIKE ?)
      LIMIT 6
    `).all(like, like, like);

    res.json({ students, journeys, tickets, transactions });
  });

  // ---------------- STUDENTS ----------------
  api.get('/students', (req, res) => {
    const search = String(req.query.search || '').trim();
    const courseId = req.query.courseId ? Number(req.query.courseId) : null;
    const classId = req.query.classId ? Number(req.query.classId) : null;
    const districtId = req.query.districtId ? Number(req.query.districtId) : null;
    const status = req.query.status ? String(req.query.status) : null;

    let list = getStudentLedgerSummaries();
    list = list.filter((s: Record<string, unknown>) => {
      if (search) {
        const q = search.toLowerCase();
        const hit = [s.full_name, s.student_uid, s.admission_no, s.village_name, s.district_name, s.course_code, s.class_name, s.phone]
          .some((v) => String(v || '').toLowerCase().includes(q));
        if (!hit) return false;
      }
      if (courseId) {
        const c = db.prepare(`SELECT code FROM courses WHERE id = ?`).get(courseId) as { code: string } | undefined;
        if (c && s.course_code !== c.code) return false;
      }
      if (classId) {
        const ac = db.prepare(`SELECT name FROM academic_classes WHERE id = ?`).get(classId) as { name: string } | undefined;
        if (ac && s.class_name !== ac.name) return false;
      }
      if (districtId) {
        const d = db.prepare(`SELECT name FROM districts WHERE id = ?`).get(districtId) as { name: string } | undefined;
        if (d && s.district_name !== d.name) return false;
      }
      if (status && s.status !== status) return false;
      return true;
    });

    res.json({ students: list });
  });

  api.get('/students/:id', (req, res) => {
    const id = Number(req.params.id);
    const journeyId = req.query.journeyId ? Number(req.query.journeyId) : null;
    const report = getStudentCompleteReport(id, journeyId);
    if (!report) return res.status(404).json({ error: 'Student not found.' });
    res.json(report);
  });

  api.post('/students', requireAuth, requireWritePermission('students.manage'), upload.single('photo'), (req, res) => {
    const b = req.body as Record<string, string>;
    if (!b.full_name?.trim()) return res.status(400).json({ error: 'Student full name is required.' });

    const count = (db.prepare(`SELECT COUNT(*) as c FROM students`).get() as { c: number }).c;
    const uid = b.student_uid?.trim() || `DHIU-JH-${String(count + 1).padStart(3, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    // Prevent duplicate admission_no or exact name+father duplicate
    if (b.admission_no?.trim()) {
      const dupAdm = db.prepare(`SELECT id FROM students WHERE admission_no = ?`).get(b.admission_no.trim());
      if (dupAdm) return res.status(409).json({ error: 'A student with this Admission Number already exists.' });
    }

    const photoPath = req.file ? saveUploadedBuffer(req.file.buffer, req.file.originalname) : null;

    const info = db.prepare(`
      INSERT INTO students (
        student_uid, admission_no, full_name, photo_path, father_name, phone, whatsapp,
        course_id, class_id, state_id, district_id, block_id, village_id,
        post_office, pin_code, additional_address, opening_balance, registration_date, notes, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      uid,
      b.admission_no?.trim() || null,
      b.full_name.trim(),
      photoPath,
      b.father_name?.trim() || null,
      b.phone?.trim() || null,
      b.whatsapp?.trim() || null,
      b.course_id ? Number(b.course_id) : null,
      b.class_id ? Number(b.class_id) : null,
      b.state_id ? Number(b.state_id) : null,
      b.district_id ? Number(b.district_id) : null,
      b.block_id ? Number(b.block_id) : null,
      b.village_id ? Number(b.village_id) : null,
      b.post_office?.trim() || null,
      b.pin_code?.trim() || null,
      b.additional_address?.trim() || null,
      Number(b.opening_balance) || 0,
      b.registration_date || new Date().toISOString().slice(0, 10),
      b.notes?.trim() || null,
      b.status || 'Active'
    );

    const newId = Number(info.lastInsertRowid);
    if (b.journey_id) {
      db.prepare(`INSERT OR IGNORE INTO journey_students (journey_id, student_id) VALUES (?, ?)`).run(Number(b.journey_id), newId);
    }

    db.prepare(`INSERT INTO notifications (type, title, message) VALUES ('STUDENT_ADDED', ?, ?)`)
      .run(`New Student Registered: ${b.full_name.trim()}`, `Student ID ${uid} added to the Jharkhand directory.`);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'STUDENT_CREATED', 'Students', newId, { student_uid: uid, full_name: b.full_name.trim() });

    res.json({ id: newId, student_uid: uid });
  });

  api.put('/students/:id', requireAuth, requireWritePermission('students.manage'), upload.single('photo'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM students WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({ error: 'Student not found.' });

    const b = req.body as Record<string, string>;
    const photoPath = req.file ? saveUploadedBuffer(req.file.buffer, req.file.originalname) : existing.photo_path;

    db.prepare(`
      UPDATE students SET
        admission_no = ?, full_name = ?, photo_path = ?, father_name = ?, phone = ?, whatsapp = ?,
        course_id = ?, class_id = ?, state_id = ?, district_id = ?, block_id = ?, village_id = ?,
        post_office = ?, pin_code = ?, additional_address = ?, opening_balance = ?, notes = ?, status = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      b.admission_no !== undefined ? (b.admission_no.trim() || null) : existing.admission_no,
      b.full_name?.trim() || existing.full_name,
      photoPath,
      b.father_name !== undefined ? (b.father_name.trim() || null) : existing.father_name,
      b.phone !== undefined ? (b.phone.trim() || null) : existing.phone,
      b.whatsapp !== undefined ? (b.whatsapp.trim() || null) : existing.whatsapp,
      b.course_id ? Number(b.course_id) : existing.course_id,
      b.class_id ? Number(b.class_id) : existing.class_id,
      b.state_id ? Number(b.state_id) : existing.state_id,
      b.district_id ? Number(b.district_id) : existing.district_id,
      b.block_id ? Number(b.block_id) : existing.block_id,
      b.village_id ? Number(b.village_id) : existing.village_id,
      b.post_office !== undefined ? (b.post_office.trim() || null) : existing.post_office,
      b.pin_code !== undefined ? (b.pin_code.trim() || null) : existing.pin_code,
      b.additional_address !== undefined ? (b.additional_address.trim() || null) : existing.additional_address,
      b.opening_balance !== undefined ? Number(b.opening_balance) || 0 : existing.opening_balance,
      b.notes !== undefined ? (b.notes.trim() || null) : existing.notes,
      b.status || existing.status,
      id
    );

    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'STUDENT_UPDATED', 'Students', id, { full_name: b.full_name || existing.full_name });
    res.json({ ok: true });
  });

  api.delete('/students/:id', requireAuth, requireMainAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT student_uid, full_name FROM students WHERE id = ?`).get(id) as { student_uid: string; full_name: string } | undefined;
    if (!existing) return res.status(404).json({ error: 'Student not found.' });
    // Soft-archive if financial transactions exist so historical accounting is never broken
    const txCount = (db.prepare(`SELECT COUNT(*) as c FROM transactions WHERE student_id = ?`).get(id) as { c: number }).c;
    if (txCount > 0) {
      db.prepare(`UPDATE students SET status = 'Archived', updated_at = datetime('now') WHERE id = ?`).run(id);
      logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'STUDENT_ARCHIVED', 'Students', id, existing);
      return res.json({ archived: true, message: 'Student has financial history and was archived safely.' });
    }
    db.prepare(`DELETE FROM students WHERE id = ?`).run(id);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'STUDENT_DELETED', 'Students', id, existing);
    res.json({ deleted: true });
  });

  api.post('/students/import', requireAuth, requireWritePermission('students.manage'), upload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Upload a CSV or Excel file.' });
    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

    const courses = db.prepare(`SELECT id, code FROM courses`).all() as Array<{ id: number; code: string }>;
    const classes = db.prepare(`SELECT id, course_id, name FROM academic_classes`).all() as Array<{ id: number; course_id: number; name: string }>;
    const jh = db.prepare(`SELECT id FROM states WHERE name = 'Jharkhand'`).get() as { id: number };
    const districts = db.prepare(`SELECT id, name FROM districts WHERE state_id = ?`).all(jh.id) as Array<{ id: number; name: string }>;

    let imported = 0;
    let skipped = 0;

    const insert = db.prepare(`
      INSERT INTO students (student_uid, admission_no, full_name, father_name, phone, whatsapp, course_id, class_id, state_id, district_id, pin_code, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    `);

    const tx = db.transaction(() => {
      rows.forEach((row, idx) => {
        const name = String(row.full_name || row.Name || row['Student Name'] || '').trim();
        if (!name) { skipped++; return; }
        const adm = String(row.admission_no || row['Admission Number'] || '').trim() || null;
        if (adm && db.prepare(`SELECT id FROM students WHERE admission_no = ?`).get(adm)) {
          skipped++; return;
        }
        const cCode = String(row.course || row.Course || 'CHS').trim().toUpperCase();
        const course = courses.find((c) => c.code === cCode) || courses[0];
        const clsName = String(row.class || row.Class || '').trim().toUpperCase();
        const cls = classes.find((ac) => ac.course_id === course.id && ac.name.toUpperCase() === clsName) || null;
        const distName = String(row.district || row.District || '').trim().toLowerCase();
        const dist = districts.find((d) => d.name.toLowerCase() === distName) || null;

        const uid = String(row.student_uid || row['Student ID'] || `DHIU-JH-${Date.now().toString().slice(-4)}-${idx + 1}`).trim();
        insert.run(
          uid,
          adm,
          name,
          String(row.father_name || row["Father's Name"] || '').trim() || null,
          String(row.phone || row.Phone || '').trim() || null,
          String(row.whatsapp || row.WhatsApp || '').trim() || null,
          course.id,
          cls?.id || null,
          jh.id,
          dist?.id || null,
          String(row.pin_code || row.PIN || '').trim() || null
        );
        imported++;
      });
    });

    tx();
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'STUDENTS_BULK_IMPORTED', 'Students', null, { imported, skipped });
    res.json({ imported, skipped });
  });

  // ---------------- JOURNEYS & ARCHIVING ----------------
  api.get('/journeys', (req, res) => {
    const includeArchived = req.query.archived === 'only' ? 'only' : req.query.archived === 'all' ? 'all' : 'active';
    let where = `WHERE j.status != 'Archived'`;
    if (includeArchived === 'only') where = `WHERE j.status = 'Archived'`;
    if (includeArchived === 'all') where = '';

    const journeys = db.prepare(`
      SELECT j.*, u.full_name AS manager_name,
        (SELECT COUNT(*) FROM journey_students js WHERE js.journey_id = j.id) AS total_students,
        (SELECT COUNT(DISTINCT tp.student_id) FROM ticket_passengers tp WHERE tp.journey_id = j.id AND tp.student_id IS NOT NULL AND tp.booking_status IN ('Confirmed','RAC','Waiting List')) AS ticketed_students,
        (SELECT COUNT(*) FROM ticket_passengers tp WHERE tp.journey_id = j.id AND tp.booking_status = 'Confirmed') AS confirmed_seats,
        (SELECT COUNT(DISTINCT tp.coach) FROM ticket_passengers tp WHERE tp.journey_id = j.id AND tp.coach IS NOT NULL AND tp.coach != '') AS total_coaches,
        COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.journey_id = j.id AND t.is_void = 0 AND t.tx_type = 'INCOME'), 0) AS total_collected,
        COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.journey_id = j.id AND t.is_void = 0 AND t.tx_type = 'EXPENSE'), 0) AS total_expenses,
        COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.journey_id = j.id AND t.is_void = 0 AND t.tx_type = 'REFUND'), 0) AS total_refunds
      FROM journeys j
      LEFT JOIN users u ON u.id = j.manager_user_id
      ${where}
      ORDER BY j.start_date DESC
    `).all();

    res.json({ journeys });
  });

  api.post('/journeys', requireAuth, requireWritePermission('journeys.manage'), (req, res) => {
    const b = req.body as Record<string, string>;
    if (!b.name?.trim() || !b.start_date || !b.end_date || !b.departure_station || !b.destination_station) {
      return res.status(400).json({ error: 'Journey name, start/end dates, departure, and destination stations are required.' });
    }
    const startMs = new Date(b.start_date).getTime();
    const endMs = new Date(b.end_date).getTime();
    if (endMs < startMs) return res.status(400).json({ error: 'End date cannot be earlier than start date.' });

    const durationDays = Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1);
    const graceDays = 5;
    const graceEnd = new Date(endMs + graceDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const code = `JRN-${b.start_date.slice(0, 7)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const info = db.prepare(`
      INSERT INTO journeys (journey_code, name, description, start_date, end_date, duration_days, departure_station, destination_station, train_number, train_name, manager_user_id, status, grace_end_date, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      code, b.name.trim(), b.description || null, b.start_date, b.end_date, durationDays,
      b.departure_station.trim(), b.destination_station.trim(), b.train_number || '13352', b.train_name || 'Alappuzha - Dhanbad Express',
      b.manager_user_id ? Number(b.manager_user_id) : req.authUser!.id,
      b.status || 'Planning', graceEnd, b.notes || null
    );

    const newId = Number(info.lastInsertRowid);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'JOURNEY_CREATED', 'Journeys', newId, { journey_code: code, name: b.name.trim() });
    res.json({ id: newId, journey_code: code });
  });

  api.put('/journeys/:id', requireAuth, requireWritePermission('journeys.manage'), (req, res) => {
    const id = Number(req.params.id);
    const ex = db.prepare(`SELECT * FROM journeys WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!ex) return res.status(404).json({ error: 'Journey not found.' });
    const b = req.body as Record<string, string>;

    const sDate = b.start_date || String(ex.start_date);
    const eDate = b.end_date || String(ex.end_date);
    const startMs = new Date(sDate).getTime();
    const endMs = new Date(eDate).getTime();
    const durationDays = Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1);
    const graceEnd = new Date(endMs + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    db.prepare(`
      UPDATE journeys SET
        name = ?, description = ?, start_date = ?, end_date = ?, duration_days = ?,
        departure_station = ?, destination_station = ?, train_number = ?, train_name = ?,
        status = ?, grace_end_date = ?, notes = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      b.name?.trim() || ex.name,
      b.description !== undefined ? b.description : ex.description,
      sDate, eDate, durationDays,
      b.departure_station || ex.departure_station,
      b.destination_station || ex.destination_station,
      b.train_number !== undefined ? b.train_number : ex.train_number,
      b.train_name !== undefined ? b.train_name : ex.train_name,
      b.status || ex.status,
      graceEnd,
      b.notes !== undefined ? b.notes : ex.notes,
      id
    );

    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'JOURNEY_UPDATED', 'Journeys', id, { status: b.status || ex.status });
    res.json({ ok: true });
  });

  api.get('/journeys/:id/students', (req, res) => {
    const journeyId = Number(req.params.id);
    const students = getStudentLedgerSummaries(journeyId);
    const tickets = db.prepare(`
      SELECT tp.*, tk.pnr, tk.train_number
      FROM ticket_passengers tp
      JOIN tickets tk ON tk.id = tp.ticket_id
      WHERE tp.journey_id = ?
    `).all(journeyId);
    res.json({ students, tickets });
  });

  api.post('/journeys/:id/students', requireAuth, requireWritePermission('journeys.manage'), (req, res) => {
    const journeyId = Number(req.params.id);
    const { student_ids } = req.body as { student_ids: number[] };
    if (!Array.isArray(student_ids) || student_ids.length === 0) {
      return res.status(400).json({ error: 'Select at least one student.' });
    }
    const ins = db.prepare(`INSERT OR IGNORE INTO journey_students (journey_id, student_id) VALUES (?, ?)`);
    const tx = db.transaction(() => {
      for (const sid of student_ids) ins.run(journeyId, Number(sid));
    });
    tx();
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'JOURNEY_STUDENTS_ASSIGNED', 'Journeys', journeyId, { count: student_ids.length });
    res.json({ ok: true });
  });

  api.delete('/journeys/:id/students/:studentId', requireAuth, requireWritePermission('journeys.manage'), (req, res) => {
    db.prepare(`DELETE FROM journey_students WHERE journey_id = ? AND student_id = ?`).run(Number(req.params.id), Number(req.params.studentId));
    res.json({ ok: true });
  });

  api.post('/journeys/:id/archive', requireAuth, requireMainAdmin, (req, res) => {
    const id = Number(req.params.id);
    db.prepare(`UPDATE journeys SET status = 'Archived', archived_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(id);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'JOURNEY_ARCHIVED', 'Journeys', id);
    res.json({ ok: true });
  });

  api.post('/journeys/:id/restore', requireAuth, requireMainAdmin, (req, res) => {
    const id = Number(req.params.id);
    db.prepare(`UPDATE journeys SET status = 'Completed', archived_at = NULL, updated_at = datetime('now') WHERE id = ?`).run(id);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'JOURNEY_RESTORED', 'Journeys', id);
    res.json({ ok: true });
  });

  // ---------------- TICKETS & PDF EXTRACTION ----------------
  api.get('/tickets', (req, res) => {
    const journeyId = req.query.journeyId ? Number(req.query.journeyId) : null;
    const status = req.query.status ? String(req.query.status) : null;
    const conds: string[] = ['1=1'];
    const args: unknown[] = [];
    if (journeyId) { conds.push('tp.journey_id = ?'); args.push(journeyId); }
    if (status) { conds.push('tp.booking_status = ?'); args.push(status); }

    const passengers = db.prepare(`
      SELECT tp.*, tk.pnr, tk.train_number, tk.train_name, tk.journey_date, tk.boarding_station, tk.destination_station, tk.document_path, tk.booking_date,
             s.student_uid, s.full_name AS student_name, s.photo_path, c.code AS course_code, ac.name AS class_name,
             d.name AS district_name, v.name AS village_name, j.name AS journey_name
      FROM ticket_passengers tp
      JOIN tickets tk ON tk.id = tp.ticket_id
      JOIN journeys j ON j.id = tp.journey_id
      LEFT JOIN students s ON s.id = tp.student_id
      LEFT JOIN courses c ON c.id = s.course_id
      LEFT JOIN academic_classes ac ON ac.id = s.class_id
      LEFT JOIN districts d ON d.id = s.district_id
      LEFT JOIN villages v ON v.id = s.village_id
      WHERE ${conds.join(' AND ')}
      ORDER BY tk.journey_date DESC, tp.coach ASC, tp.seat_number ASC
    `).all(...args);

    res.json({ passengers });
  });

  api.post('/tickets/extract', requireAuth, requireWritePermission('tickets.manage'), upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Please upload a railway ticket PDF or image.' });
    try {
      const savedFile = saveUploadedBuffer(req.file.buffer, req.file.originalname);
      const extracted = await extractTicketFromFile(req.file.buffer, req.file.mimetype);
      res.json({
        document_path: savedFile,
        document_type: req.file.mimetype,
        extracted,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ticket extraction failed.' });
    }
  });

  api.post('/tickets', requireAuth, requireWritePermission('tickets.manage'), upload.single('file'), (req, res) => {
    let payload: Record<string, unknown>;
    if (req.body.payload) {
      payload = JSON.parse(String(req.body.payload));
    } else {
      payload = req.body;
    }

    const journeyId = Number(payload.journey_id);
    const pnr = String(payload.pnr || '').trim();
    const trainNumber = String(payload.train_number || '').trim();
    const journeyDate = String(payload.journey_date || '').trim();
    const passengers = Array.isArray(payload.passengers) ? payload.passengers as Array<Record<string, unknown>> : [];

    if (!journeyId || !pnr || !trainNumber || !journeyDate || passengers.length === 0) {
      return res.status(400).json({ error: 'Journey, PNR, Train Number, Journey Date, and at least one passenger are required.' });
    }

    const docPath = req.file ? saveUploadedBuffer(req.file.buffer, req.file.originalname) : (payload.document_path ? String(payload.document_path) : null);

    try {
      const ticketId = db.transaction(() => {
        const tRes = db.prepare(`
          INSERT INTO tickets (journey_id, pnr, train_number, train_name, journey_date, boarding_station, destination_station, booking_date, total_fare, document_path, document_type, notes, created_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          journeyId, pnr, trainNumber, String(payload.train_name || ''),
          journeyDate, String(payload.boarding_station || ''), String(payload.destination_station || ''),
          String(payload.booking_date || new Date().toISOString().slice(0, 10)),
          Number(payload.total_fare) || 0, docPath, String(payload.document_type || ''),
          String(payload.notes || ''), req.authUser!.id
        );
        const tkId = Number(tRes.lastInsertRowid);

        const tpIns = db.prepare(`
          INSERT INTO ticket_passengers (ticket_id, journey_id, student_id, passenger_name, coach, seat_number, berth_type, booking_status, fare, is_verified, notes)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
        `);
        const jsIns = db.prepare(`INSERT OR IGNORE INTO journey_students (journey_id, student_id) VALUES (?, ?)`);
        const coachIns = db.prepare(`INSERT OR IGNORE INTO coaches (journey_id, coach_name, coach_type, total_berths) VALUES (?, ?, ?, ?)`);

        for (const p of passengers) {
          const coachName = String(p.coach || '').toUpperCase().trim() || null;
          const seatNo = p.seat_number ? Number(p.seat_number) : null;
          const studentId = p.student_id ? Number(p.student_id) : null;
          const status = String(p.booking_status || 'Confirmed');

          if (coachName) {
            const cType = coachName.startsWith('B') ? '3A' : coachName.startsWith('A') ? '2A' : coachName.startsWith('H') ? '1A' : 'SL';
            const totalBerths = cType === '3A' ? 64 : cType === '2A' ? 48 : 72;
            coachIns.run(journeyId, coachName, cType, totalBerths);
          }

          tpIns.run(
            tkId, journeyId, studentId, String(p.passenger_name || 'Passenger').trim(),
            coachName, seatNo, String(p.berth_type || 'LB'), status, Number(p.fare) || 0, String(p.notes || '')
          );

          if (studentId) jsIns.run(journeyId, studentId);
        }
        return tkId;
      })();

      db.prepare(`INSERT INTO notifications (type, title, message, journey_id) VALUES ('TICKET_ADDED', ?, ?, ?)`)
        .run(`Ticket Added: PNR ${pnr}`, `${passengers.length} passenger(s) added for Train ${trainNumber}.`, journeyId);
      logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'TICKET_CREATED', 'Tickets', ticketId, { pnr, journey_id: journeyId });

      res.json({ id: ticketId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save ticket';
      if (msg.includes('UNIQUE constraint failed')) {
        return res.status(409).json({ error: 'Confirmed seat conflict: that coach & seat number is already assigned to another student on this journey.' });
      }
      res.status(400).json({ error: msg });
    }
  });

  api.put('/tickets/passengers/:id', requireAuth, requireWritePermission('tickets.manage'), (req, res) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    try {
      db.prepare(`
        UPDATE ticket_passengers
        SET student_id = ?, coach = ?, seat_number = ?, berth_type = ?, booking_status = ?, fare = ?
        WHERE id = ?
      `).run(
        b.student_id ? Number(b.student_id) : null,
        b.coach ? String(b.coach).toUpperCase().trim() : null,
        b.seat_number ? Number(b.seat_number) : null,
        String(b.berth_type || 'LB'),
        String(b.booking_status || 'Confirmed'),
        Number(b.fare) || 0,
        id
      );
      logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'SEAT_OR_TICKET_UPDATED', 'Tickets', id, b);
      res.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Update failed';
      if (msg.includes('UNIQUE constraint failed')) {
        return res.status(409).json({ error: 'Seat already assigned to another confirmed passenger in this coach.' });
      }
      res.status(400).json({ error: msg });
    }
  });

  api.delete('/tickets/passengers/:id', requireAuth, requireMainAdmin, (req, res) => {
    db.prepare(`DELETE FROM ticket_passengers WHERE id = ?`).run(Number(req.params.id));
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'TICKET_PASSENGER_DELETED', 'Tickets', Number(req.params.id));
    res.json({ ok: true });
  });

  // ---------------- COACH & SEAT DIRECTORY ----------------
  api.get('/coaches', (req, res) => {
    const journeyId = req.query.journeyId ? Number(req.query.journeyId) : null;
    const jWhere = journeyId ? 'WHERE tp.journey_id = ?' : '';
    const args = journeyId ? [journeyId] : [];

    const coaches = db.prepare(`
      SELECT tp.journey_id, j.name AS journey_name, tp.coach AS coach_name,
             COALESCE(c.coach_type, CASE WHEN tp.coach LIKE 'B%' THEN '3A' WHEN tp.coach LIKE 'A%' THEN '2A' ELSE 'SL' END) AS coach_type,
             COALESCE(c.total_berths, CASE WHEN tp.coach LIKE 'B%' THEN 64 WHEN tp.coach LIKE 'A%' THEN 48 ELSE 72 END) AS total_berths,
             COUNT(*) AS passenger_count,
             SUM(CASE WHEN tp.booking_status = 'Confirmed' THEN 1 ELSE 0 END) AS confirmed_count
      FROM ticket_passengers tp
      JOIN journeys j ON j.id = tp.journey_id
      LEFT JOIN coaches c ON c.journey_id = tp.journey_id AND c.coach_name = tp.coach
      ${jWhere} ${jWhere ? 'AND' : 'WHERE'} tp.coach IS NOT NULL AND tp.coach != ''
      GROUP BY tp.journey_id, tp.coach
      ORDER BY tp.coach ASC
    `).all(...args);

    res.json({ coaches });
  });

  api.get('/coaches/:journeyId/:coachName', (req, res) => {
    const journeyId = Number(req.params.journeyId);
    const coachName = String(req.params.coachName).toUpperCase();

    const coachMeta = db.prepare(`SELECT * FROM coaches WHERE journey_id = ? AND coach_name = ?`).get(journeyId, coachName) as {
      coach_type: string; total_berths: number;
    } | undefined;

    const passengers = db.prepare(`
      SELECT tp.*, tk.pnr, tk.train_number, tk.train_name, tk.journey_date,
             tk.boarding_station, tk.destination_station,
             s.student_uid, s.full_name AS student_name, s.father_name, s.photo_path, s.phone, s.whatsapp,
             c.code AS course_code, ac.name AS class_name,
             st.name AS state_name, d.name AS district_name, b.name AS block_name, v.name AS village_name
      FROM ticket_passengers tp
      JOIN tickets tk ON tk.id = tp.ticket_id
      LEFT JOIN students s ON s.id = tp.student_id
      LEFT JOIN courses c ON c.id = s.course_id
      LEFT JOIN academic_classes ac ON ac.id = s.class_id
      LEFT JOIN states st ON st.id = s.state_id
      LEFT JOIN districts d ON d.id = s.district_id
      LEFT JOIN blocks b ON b.id = s.block_id
      LEFT JOIN villages v ON v.id = s.village_id
      WHERE tp.journey_id = ? AND tp.coach = ?
      ORDER BY tp.seat_number ASC
    `).all(journeyId, coachName) as Array<Record<string, unknown>>;

    const ledgers = getStudentLedgerSummaries(journeyId);
    const enriched = passengers.map((p) => {
      const fin = p.student_id ? ledgers.find((l) => Number(l.id) === Number(p.student_id)) : null;
      return {
        ...p,
        financial: fin ? {
          total_received: fin.total_received,
          personal_expenses: fin.personal_expenses,
          group_expenses: fin.group_expenses,
          balance: fin.balance,
        } : null,
      };
    });

    res.json({
      coach_name: coachName,
      coach_type: coachMeta?.coach_type || (coachName.startsWith('B') ? '3A' : coachName.startsWith('A') ? '2A' : 'SL'),
      total_berths: coachMeta?.total_berths || (coachName.startsWith('B') ? 64 : coachName.startsWith('A') ? 48 : 72),
      passengers: enriched,
    });
  });

  // ---------------- RAILWAY TRACKING & SCHEDULES ----------------
  api.get('/trains/:trainNumber/live', async (req, res) => {
    const trainNumber = String(req.params.trainNumber || '').trim();
    if (trainNumber !== '13352') {
      return res.status(400).json({
        error: 'Live tracking is strictly restricted to Train 13352 — Dhanbad Express.',
        trainNumber: '13352',
      });
    }
    const force = req.query.force === '1' || req.query.force === 'true';
    const result = await getLiveTrainStatus('13352', { force });
    res.json(result);
  });

  api.get('/trains/ranchi-daltonganj/list', (req, res) => {
    const trains = getRanchiDaltonganjTrains({
      day: req.query.day ? String(req.query.day) : undefined,
      search: req.query.search ? String(req.query.search) : undefined,
      dailyOnly: req.query.daily === 'true',
      specialOnly: req.query.special === 'true',
    });
    res.json({ trains });
  });

  api.get('/trains/:trainNumber/schedule', (req, res) => {
    const sch = getTrainSchedule(req.params.trainNumber);
    if (!sch) return res.status(404).json({ error: 'Train schedule not found.' });
    res.json(sch);
  });

  // ---------------- KHATABOOK & GROUP EXPENSES ----------------
  api.get('/transactions', (req, res) => {
    const journeyId = req.query.journeyId ? Number(req.query.journeyId) : null;
    const studentId = req.query.studentId ? Number(req.query.studentId) : null;
    const txType = req.query.txType ? String(req.query.txType) : null;
    const paymentMethod = req.query.paymentMethod ? String(req.query.paymentMethod) : null;
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const startDate = req.query.startDate ? String(req.query.startDate) : null;
    const endDate = req.query.endDate ? String(req.query.endDate) : null;

    const conds: string[] = ['t.is_void = 0'];
    const args: unknown[] = [];
    if (journeyId) { conds.push('t.journey_id = ?'); args.push(journeyId); }
    if (studentId) { conds.push('t.student_id = ?'); args.push(studentId); }
    if (txType) { conds.push('t.tx_type = ?'); args.push(txType); }
    if (paymentMethod) {
      if (paymentMethod === 'ONLINE') conds.push(`t.payment_method != 'CASH'`);
      else { conds.push('t.payment_method = ?'); args.push(paymentMethod); }
    }
    if (categoryId) { conds.push('t.category_id = ?'); args.push(categoryId); }
    if (startDate) { conds.push('t.tx_date >= ?'); args.push(startDate); }
    if (endDate) { conds.push('t.tx_date <= ?'); args.push(endDate); }

    const transactions = db.prepare(`
      SELECT t.*, ec.name AS category_name, s.student_uid, s.full_name AS student_name,
             j.name AS journey_name, u.full_name AS recorded_by_name
      FROM transactions t
      LEFT JOIN expense_categories ec ON ec.id = t.category_id
      LEFT JOIN students s ON s.id = t.student_id
      LEFT JOIN journeys j ON j.id = t.journey_id
      LEFT JOIN users u ON u.id = t.recorded_by
      WHERE ${conds.join(' AND ')}
      ORDER BY t.tx_date DESC, t.tx_time DESC, t.id DESC
    `).all(...args);

    const summary = getReportingOverview(journeyId).metrics;
    const studentLedgers = getStudentLedgerSummaries(journeyId);
    res.json({ transactions, summary, studentLedgers });
  });

  api.post('/transactions', requireAuth, requireWritePermission('finance.manage'), upload.single('receipt'), (req, res) => {
    const b = req.body as Record<string, string>;
    const amount = Number(b.amount);
    if (!b.title?.trim() || !amount || amount <= 0 || !b.tx_type || !b.payment_method) {
      return res.status(400).json({ error: 'Title, positive amount, transaction type, and payment method are required.' });
    }
    const receiptPath = req.file ? saveUploadedBuffer(req.file.buffer, req.file.originalname) : null;
    const txCode = `TX-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const info = db.prepare(`
      INSERT INTO transactions (
        tx_code, journey_id, student_id, tx_type, category_id, title, amount, payment_method,
        reference_no, tx_date, tx_time, paid_by, paid_to, description, receipt_path, recorded_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      txCode,
      b.journey_id ? Number(b.journey_id) : null,
      b.student_id ? Number(b.student_id) : null,
      b.tx_type,
      b.category_id ? Number(b.category_id) : null,
      b.title.trim(),
      amount,
      b.payment_method,
      b.reference_no?.trim() || null,
      b.tx_date || new Date().toISOString().slice(0, 10),
      b.tx_time || new Date().toTimeString().slice(0, 8),
      b.paid_by?.trim() || null,
      b.paid_to?.trim() || null,
      b.description?.trim() || null,
      receiptPath,
      req.authUser!.id
    );

    const newId = Number(info.lastInsertRowid);
    db.prepare(`INSERT INTO notifications (type, title, message, journey_id) VALUES (?, ?, ?, ?)`)
      .run(b.tx_type === 'INCOME' ? 'PAYMENT_RECEIVED' : 'EXPENSE_ADDED', `${b.tx_type}: ₹${amount.toLocaleString('en-IN')}`, b.title.trim(), b.journey_id ? Number(b.journey_id) : null);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'TRANSACTION_CREATED', 'Khatabook', newId, { tx_code: txCode, amount, tx_type: b.tx_type, journey_id: b.journey_id ? Number(b.journey_id) : null });

    res.json({ id: newId, tx_code: txCode });
  });

  api.post('/transactions/:id/void', requireAuth, requireMainAdmin, (req, res) => {
    const id = Number(req.params.id);
    const tx = db.prepare(`SELECT tx_code, title, amount FROM transactions WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!tx) return res.status(404).json({ error: 'Transaction not found.' });
    db.prepare(`UPDATE transactions SET is_void = 1 WHERE id = ?`).run(id);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'TRANSACTION_VOIDED', 'Khatabook', id, tx);
    res.json({ ok: true });
  });

  api.get('/group-expenses', (req, res) => {
    const journeyId = req.query.journeyId ? Number(req.query.journeyId) : null;
    const list = db.prepare(`
      SELECT ge.*, ec.name AS category_name, j.name AS journey_name, u.full_name AS recorded_by_name
      FROM group_expenses ge
      LEFT JOIN expense_categories ec ON ec.id = ge.category_id
      JOIN journeys j ON j.id = ge.journey_id
      LEFT JOIN users u ON u.id = ge.recorded_by
      ${journeyId ? 'WHERE ge.journey_id = ?' : ''}
      ORDER BY ge.expense_date DESC, ge.id DESC
    `).all(...(journeyId ? [journeyId] : [])) as Array<Record<string, unknown>>;

    for (const ge of list) {
      ge.members = db.prepare(`
        SELECT gem.*, s.student_uid, s.full_name, c.code AS course_code, ac.name AS class_name
        FROM group_expense_members gem
        JOIN students s ON s.id = gem.student_id
        LEFT JOIN courses c ON c.id = s.course_id
        LEFT JOIN academic_classes ac ON ac.id = s.class_id
        WHERE gem.group_expense_id = ?
        ORDER BY s.full_name ASC
      `).all(Number(ge.id));
    }

    res.json({ groupExpenses: list });
  });

  api.post('/group-expenses', requireAuth, requireWritePermission('finance.manage'), upload.single('receipt'), (req, res) => {
    const raw = req.body.payload ? JSON.parse(String(req.body.payload)) : req.body;
    const journeyId = Number(raw.journey_id);
    const expenseName = String(raw.expense_name || '').trim();
    const totalAmount = Number(raw.total_amount);
    const allocationMethod = raw.allocation_method === 'CUSTOM' ? 'CUSTOM' : 'EQUAL';
    const members = Array.isArray(raw.members) ? raw.members as Array<{ student_id: number; share_amount?: number; paid_amount?: number }> : [];

    if (!journeyId || !expenseName || !totalAmount || totalAmount <= 0 || members.length === 0) {
      return res.status(400).json({ error: 'Journey, expense name, positive total amount, and participating students are required.' });
    }

    const receiptPath = req.file ? saveUploadedBuffer(req.file.buffer, req.file.originalname) : null;

    const geId = db.transaction(() => {
      const geRes = db.prepare(`
        INSERT INTO group_expenses (
          journey_id, expense_name, category_id, total_amount, allocation_method, payment_method,
          expense_date, expense_time, paid_by, paid_to, description, receipt_path, recorded_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        journeyId, expenseName, raw.category_id ? Number(raw.category_id) : null, totalAmount,
        allocationMethod, String(raw.payment_method || 'CASH'),
        String(raw.expense_date || new Date().toISOString().slice(0, 10)),
        String(raw.expense_time || new Date().toTimeString().slice(0, 8)),
        String(raw.paid_by || req.authUser!.full_name), String(raw.paid_to || ''),
        String(raw.description || ''), receiptPath, req.authUser!.id
      );
      const id = Number(geRes.lastInsertRowid);

      // Single ledger outflow so group expenses are NEVER double-counted in journey totals
      const txCode = `TX-GRP-${Date.now().toString().slice(-6)}-${id}`;
      db.prepare(`
        INSERT INTO transactions (
          tx_code, journey_id, student_id, tx_type, category_id, title, amount, payment_method,
          tx_date, tx_time, paid_by, paid_to, description, receipt_path, group_expense_id, recorded_by
        ) VALUES (?, ?, NULL, 'EXPENSE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        txCode, journeyId, raw.category_id ? Number(raw.category_id) : null,
        `Group Expense: ${expenseName}`, totalAmount, String(raw.payment_method || 'CASH'),
        String(raw.expense_date || new Date().toISOString().slice(0, 10)),
        String(raw.expense_time || new Date().toTimeString().slice(0, 8)),
        String(raw.paid_by || req.authUser!.full_name), String(raw.paid_to || ''),
        `Allocated across ${members.length} students (${allocationMethod})`, receiptPath, id, req.authUser!.id
      );

      const equalShare = Math.round((totalAmount / members.length) * 100) / 100;
      const gemIns = db.prepare(`
        INSERT INTO group_expense_members (group_expense_id, student_id, share_amount, paid_amount, settlement_status)
        VALUES (?, ?, ?, ?, ?)
      `);

      members.forEach((m, i) => {
        let share = allocationMethod === 'EQUAL' ? equalShare : Number(m.share_amount || 0);
        if (allocationMethod === 'EQUAL' && i === members.length - 1) {
          share = Math.round((totalAmount - equalShare * (members.length - 1)) * 100) / 100;
        }
        const paid = Number(m.paid_amount || 0);
        const status = paid >= share ? 'Settled' : paid > 0 ? 'Partial' : 'Unsettled';
        gemIns.run(id, Number(m.student_id), share, paid, status);
      });

      return id;
    })();

    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'GROUP_EXPENSE_CREATED', 'Group Expenses', geId, { expenseName, totalAmount, journey_id: journeyId });
    res.json({ id: geId });
  });

  api.post('/group-expenses/:memberId/settle', requireAuth, requireWritePermission('finance.manage'), (req, res) => {
    const memberId = Number(req.params.memberId);
    const { paid_amount } = req.body as { paid_amount: number };
    const m = db.prepare(`SELECT * FROM group_expense_members WHERE id = ?`).get(memberId) as { share_amount: number } | undefined;
    if (!m) return res.status(404).json({ error: 'Member allocation not found.' });
    const paid = Math.max(0, Number(paid_amount) || 0);
    const status = paid >= m.share_amount ? 'Settled' : paid > 0 ? 'Partial' : 'Unsettled';
    db.prepare(`UPDATE group_expense_members SET paid_amount = ?, settlement_status = ? WHERE id = ?`).run(paid, status, memberId);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'GROUP_MEMBER_SETTLED', 'Group Expenses', memberId, { paid, status });
    res.json({ ok: true, status });
  });

  // ---------------- REPORTING & ANALYTICS ENGINE ----------------
  api.get('/reports/overview', (req, res) => {
    const journeyId = req.query.journeyId ? Number(req.query.journeyId) : null;
    res.json(getReportingOverview(journeyId));
  });

  api.get('/reports/journey/:id/master', (req, res) => {
    const master = getJourneyMasterReport(Number(req.params.id));
    if (!master) return res.status(404).json({ error: 'Journey not found.' });
    res.json(master);
  });

  api.post('/reports/custom', (req, res) => {
    const { dataSource, filters, sortBy, sortDir, page, pageSize } = req.body as {
      dataSource: string;
      filters: Record<string, unknown>;
      sortBy?: string;
      sortDir?: 'asc' | 'desc';
      page?: number;
      pageSize?: number;
    };
    const result = runCustomReportQuery({
      dataSource: dataSource || 'students',
      filters: filters || {},
      sortBy,
      sortDir,
      page,
      pageSize,
    });
    res.json(result);
  });

  api.get('/reports/templates', (_req, res) => {
    const templates = db.prepare(`SELECT * FROM report_templates ORDER BY updated_at DESC`).all();
    res.json({ templates });
  });

  api.post('/reports/templates', requireAuth, requireMainAdmin, (req, res) => {
    const { name, data_source, filters_json, columns_json, sort_by, sort_dir } = req.body as Record<string, string>;
    if (!name?.trim() || !data_source) return res.status(400).json({ error: 'Template name and data source required.' });
    const info = db.prepare(`
      INSERT INTO report_templates (name, data_source, filters_json, columns_json, sort_by, sort_dir, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(name.trim(), data_source, filters_json || '{}', columns_json || '[]', sort_by || null, sort_dir || 'asc', req.authUser!.id);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'REPORT_TEMPLATE_SAVED', 'Reports', Number(info.lastInsertRowid), { name });
    res.json({ id: Number(info.lastInsertRowid) });
  });

  api.put('/reports/templates/:id', requireAuth, requireMainAdmin, (req, res) => {
    const id = Number(req.params.id);
    const { name, filters_json, columns_json, sort_by, sort_dir } = req.body as Record<string, string>;
    db.prepare(`
      UPDATE report_templates SET name = COALESCE(?, name), filters_json = COALESCE(?, filters_json),
        columns_json = COALESCE(?, columns_json), sort_by = ?, sort_dir = COALESCE(?, sort_dir), updated_at = datetime('now')
      WHERE id = ?
    `).run(name || null, filters_json || null, columns_json || null, sort_by || null, sort_dir || null, id);
    res.json({ ok: true });
  });

  api.delete('/reports/templates/:id', requireAuth, requireMainAdmin, (req, res) => {
    db.prepare(`DELETE FROM report_templates WHERE id = ?`).run(Number(req.params.id));
    res.json({ ok: true });
  });

  api.get('/reports/history', (_req, res) => {
    const history = db.prepare(`SELECT * FROM report_history ORDER BY generated_at DESC LIMIT 200`).all();
    res.json({ history });
  });

  api.post('/reports/history', requireAuth, (req, res) => {
    const { report_name, report_type, filters_json, export_format, row_count } = req.body as {
      report_name: string; report_type: string; filters_json?: string; export_format: string; row_count?: number;
    };
    const code = `RPT-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const info = db.prepare(`
      INSERT INTO report_history (report_code, report_name, report_type, generated_by_id, generated_by_name, filters_json, export_format, row_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(code, report_name, report_type, req.authUser!.id, req.authUser!.full_name, filters_json || '{}', export_format, Number(row_count) || 0);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'REPORT_EXPORTED', 'Reports', code, { report_name, export_format });
    res.json({ id: Number(info.lastInsertRowid), report_code: code });
  });

  api.get('/reports/audit', requireAuth, (req, res) => {
    const moduleFilter = req.query.module ? String(req.query.module) : null;
    const logs = db.prepare(`
      SELECT * FROM audit_logs
      ${moduleFilter ? 'WHERE module = ?' : ''}
      ORDER BY created_at DESC LIMIT 300
    `).all(...(moduleFilter ? [moduleFilter] : []));
    res.json({ logs });
  });

  // ---------------- NOTIFICATIONS & ANNOUNCEMENTS ----------------
  api.get('/notifications', (_req, res) => {
    const notifications = db.prepare(`SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100`).all() as Array<{ is_read?: number }>;
    const announcements = db.prepare(`
      SELECT a.*, u.full_name AS author_name, j.name AS journey_name
      FROM announcements a
      LEFT JOIN users u ON u.id = a.created_by
      LEFT JOIN journeys j ON j.id = a.journey_id
      ORDER BY a.created_at DESC LIMIT 50
    `).all();
    const unreadCount = notifications.filter((n) => Number(n.is_read) === 0).length;
    res.json({ notifications, announcements, unreadCount });
  });

  api.post('/notifications/read-all', requireAuth, (_req, res) => {
    db.prepare(`UPDATE notifications SET is_read = 1`).run();
    res.json({ ok: true });
  });

  api.post('/announcements', requireAuth, requireMainAdmin, (req, res) => {
    const { title, message, journey_id } = req.body as { title: string; message: string; journey_id?: number };
    if (!title?.trim() || !message?.trim()) return res.status(400).json({ error: 'Title and message are required.' });
    const info = db.prepare(`INSERT INTO announcements (title, message, journey_id, created_by) VALUES (?, ?, ?, ?)`)
      .run(title.trim(), message.trim(), journey_id ? Number(journey_id) : null, req.authUser!.id);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'ANNOUNCEMENT_PUBLISHED', 'Notifications', Number(info.lastInsertRowid), { title });
    res.json({ id: Number(info.lastInsertRowid) });
  });

  // ---------------- USER MANAGEMENT & RBAC ----------------
  api.get('/users', requireAuth, (req, res) => {
    if (!req.authUser!.is_main_admin) {
      return res.json({
        users: [{
          id: req.authUser!.id,
          username: req.authUser!.username,
          full_name: req.authUser!.full_name,
          role_name: req.authUser!.role_name,
          read_only: req.authUser!.read_only,
          is_active: 1,
        }],
      });
    }
    const users = db.prepare(`
      SELECT u.id, u.username, u.full_name, u.email, u.phone, u.role_id, u.is_main_admin, u.read_only, u.is_active, u.last_login_at, u.created_at,
             r.name AS role_name, r.slug AS role_slug
      FROM users u
      JOIN roles r ON r.id = u.role_id
      ORDER BY u.is_main_admin DESC, u.created_at DESC
    `).all();
    res.json({ users });
  });

  api.post('/users', requireAuth, requireMainAdmin, (req, res) => {
    const { username, full_name, email, phone, password, role_id, read_only } = req.body as {
      username: string; full_name: string; email?: string; phone?: string; password: string; role_id: number; read_only?: boolean;
    };
    if (!username?.trim() || !full_name?.trim() || !password || password.length < 6) {
      return res.status(400).json({ error: 'Username, full name, and password (min 6 chars) are required.' });
    }
    const targetRole = db.prepare(`SELECT slug FROM roles WHERE id = ?`).get(Number(role_id)) as { slug: string } | undefined;
    if (!targetRole || targetRole.slug === 'main_admin') {
      return res.status(403).json({ error: 'Cannot create another Main Admin account.' });
    }

    try {
      const info = db.prepare(`
        INSERT INTO users (username, full_name, email, phone, password_hash, role_id, is_main_admin, read_only, is_active)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1)
      `).run(username.trim(), full_name.trim(), email || null, phone || null, hashPassword(password), Number(role_id), read_only === false ? 0 : 1);

      logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'USER_CREATED', 'Users', Number(info.lastInsertRowid), { username, role: targetRole.slug, read_only: read_only !== false });
      res.json({ id: Number(info.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'Username already exists.' });
    }
  });

  api.put('/users/:id', requireAuth, requireMainAdmin, (req, res) => {
    const id = Number(req.params.id);
    const target = db.prepare(`SELECT is_main_admin, username FROM users WHERE id = ?`).get(id) as { is_main_admin: number; username: string } | undefined;
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (target.is_main_admin) return res.status(403).json({ error: 'Main Admin role cannot be downgraded.' });

    const { role_id, read_only, is_active, full_name } = req.body as { role_id?: number; read_only?: boolean; is_active?: boolean; full_name?: string };
    if (role_id) {
      const r = db.prepare(`SELECT slug FROM roles WHERE id = ?`).get(Number(role_id)) as { slug: string } | undefined;
      if (!r || r.slug === 'main_admin') return res.status(403).json({ error: 'Cannot assign Main Admin role.' });
    }

    db.prepare(`
      UPDATE users SET
        role_id = COALESCE(?, role_id),
        read_only = COALESCE(?, read_only),
        is_active = COALESCE(?, is_active),
        full_name = COALESCE(?, full_name),
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      role_id ? Number(role_id) : null,
      read_only !== undefined ? (read_only ? 1 : 0) : null,
      is_active !== undefined ? (is_active ? 1 : 0) : null,
      full_name?.trim() || null,
      id
    );
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'USER_ROLE_UPDATED', 'Users', id, { role_id, read_only, is_active });
    res.json({ ok: true });
  });

  api.post('/users/:id/reset-password', requireAuth, requireMainAdmin, (req, res) => {
    const id = Number(req.params.id);
    const { newPassword } = req.body as { newPassword?: string };
    if (!newPassword || newPassword.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    db.prepare(`UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL, updated_at = datetime('now') WHERE id = ?`)
      .run(hashPassword(newPassword), id);
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'USER_PASSWORD_RESET', 'Users', id);
    res.json({ ok: true });
  });

  // ---------------- SETTINGS & BACKUP ----------------
  api.get('/settings', requireAuth, (_req, res) => {
    const rows = db.prepare(`SELECT key, value, is_secret, updated_at FROM application_settings`).all() as Array<{
      key: string; value: string; is_secret: number; updated_at: string;
    }>;
    const settings: Record<string, unknown> = {};
    for (const r of rows) {
      if (r.is_secret) {
        settings[r.key] = { configured: Boolean(r.value), masked: r.value ? '••••••••••••' : '' };
      } else {
        settings[r.key] = r.value;
      }
    }
    settings.gemini_configured = Boolean(process.env.GEMINI_API_KEY);
    settings.railway_env_configured = Boolean(process.env.RAILWAY_API_KEY);
    res.json({ settings });
  });

  api.put('/settings', requireAuth, requireMainAdmin, (req, res) => {
    const updates = req.body as Record<string, string>;
    const upsert = db.prepare(`
      INSERT INTO application_settings (key, value, is_secret, updated_at)
      VALUES (?, ?, ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
    `);
    for (const [key, val] of Object.entries(updates)) {
      if (key === 'railway_api_key' && val === '••••••••••••') continue;
      const isSecret = key.includes('api_key') || key.includes('secret') || key.includes('token') ? 1 : 0;
      upsert.run(key, String(val ?? ''), isSecret);
    }
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'SETTINGS_UPDATED', 'Settings', null, { keys: Object.keys(updates).filter((k) => !k.includes('key')) });
    res.json({ ok: true });
  });

  api.post('/settings/seed-sample', requireAuth, requireMainAdmin, (req, res) => {
    const result = seedOperationalDataset({ id: req.authUser!.id, name: req.authUser!.full_name });
    res.json(result);
  });

  api.post('/automation/run', requireAuth, requireMainAdmin, (req, res) => {
    runJourneyAutomationCycle();
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'AUTOMATION_RUN', 'Settings', null);
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  api.get('/settings/backup', requireAuth, requireMainAdmin, (req, res) => {
    const backup = {
      exportedAt: new Date().toISOString(),
      exportedBy: req.authUser!.username,
      students: db.prepare(`SELECT * FROM students`).all(),
      journeys: db.prepare(`SELECT * FROM journeys`).all(),
      journey_students: db.prepare(`SELECT * FROM journey_students`).all(),
      tickets: db.prepare(`SELECT * FROM tickets`).all(),
      ticket_passengers: db.prepare(`SELECT * FROM ticket_passengers`).all(),
      transactions: db.prepare(`SELECT * FROM transactions`).all(),
      group_expenses: db.prepare(`SELECT * FROM group_expenses`).all(),
      group_expense_members: db.prepare(`SELECT * FROM group_expense_members`).all(),
    };
    logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'FULL_BACKUP_EXPORTED', 'Settings', null);
    res.json(backup);
  });

  // ---------------- GOOGLE SHEETS DATABASE INTEGRATION ----------------
  function extractGoogleToken(req: express.Request): string {
    const headerTok = String(req.headers['x-google-token'] || '').trim();
    const bodyObj = req.body && typeof req.body === 'object' ? (req.body as { googleAccessToken?: unknown }) : null;
    const bodyTok = bodyObj && typeof bodyObj.googleAccessToken === 'string' ? bodyObj.googleAccessToken.trim() : '';
    return headerTok || bodyTok;
  }

  api.get('/google-sheets/status', requireAuth, requireMainAdmin, (_req, res) => {
    res.json(getLocalDatabaseSummary());
  });

  const handleDiscoverSpreadsheet = async (req: express.Request, res: express.Response) => {
    const googleToken = extractGoogleToken(req);
    if (!googleToken) {
      return res.status(401).json({ error: 'Google account sign-in is required to check Drive.' });
    }
    try {
      const discovery = await discoverSpreadsheetInDrive(googleToken);
      res.json(discovery);
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode || 500;
      res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
        error: err instanceof Error ? err.message : 'Failed to inspect Google Drive.',
      });
    }
  };
  api.get('/google-sheets/discover', requireAuth, requireMainAdmin, handleDiscoverSpreadsheet);
  api.post('/google-sheets/discover', requireAuth, requireMainAdmin, handleDiscoverSpreadsheet);

  const handlePreviewSheetTable = async (req: express.Request, res: express.Response) => {
    const googleToken = extractGoogleToken(req);
    if (!googleToken) {
      return res.status(401).json({ error: 'Sign in with Google to preview live Google Sheets rows.' });
    }
    try {
      const data = await previewSheetTableFromGoogle(googleToken, String(req.params.tableName || ''));
      res.json(data);
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode || 500;
      res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
        error: err instanceof Error ? err.message : 'Failed to read sheet table.',
      });
    }
  };
  api.get('/google-sheets/preview/:tableName', requireAuth, requireMainAdmin, handlePreviewSheetTable);
  api.post('/google-sheets/preview/:tableName', requireAuth, requireMainAdmin, handlePreviewSheetTable);

  api.post('/google-sheets/init', requireAuth, requireMainAdmin, async (req, res) => {
    const googleToken = extractGoogleToken(req);
    if (!googleToken) {
      return res.status(401).json({ error: 'Sign in with Google before initializing the Google Sheets database.' });
    }
    try {
      const { overwriteExisting } = (req.body || {}) as { overwriteExisting?: boolean };
      const result = await initializeAndSyncGoogleSpreadsheet(googleToken, { overwriteExisting });
      logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'GOOGLE_SHEETS_DB_INIT', 'GoogleSheets', result.spreadsheetId, {
        createdNewSpreadsheet: result.createdNewSpreadsheet,
        tabsAdded: result.tabsAdded,
        totalRowsWritten: result.totalRowsWritten,
      });
      res.json(result);
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode || 500;
      res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
        error: err instanceof Error ? err.message : 'Failed to initialize Google Sheets database.',
      });
    }
  });

  api.post('/google-sheets/push', requireAuth, requireMainAdmin, async (req, res) => {
    const googleToken = extractGoogleToken(req);
    if (!googleToken) {
      return res.status(401).json({ error: 'Sign in with Google before saving changes to Google Sheets.' });
    }
    try {
      const { tables, syncAll } = (req.body || {}) as { tables?: string[]; syncAll?: boolean };
      const targetTables = syncAll
        ? getLocalDatabaseSummary().tables.map((t) => t.tableName)
        : tables;
      const result = await pushTablesToGoogleSheets(googleToken, targetTables);
      logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'GOOGLE_SHEETS_DB_PUSH', 'GoogleSheets', result.spreadsheetId, {
        tablesSynced: result.tablesSynced.length,
        totalRowsWritten: result.totalRowsWritten,
      });
      res.json(result);
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode || 500;
      res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
        error: err instanceof Error ? err.message : 'Failed to save changes to Google Sheets.',
      });
    }
  });

  api.post('/google-sheets/pull', requireAuth, requireMainAdmin, async (req, res) => {
    const googleToken = extractGoogleToken(req);
    if (!googleToken) {
      return res.status(401).json({ error: 'Sign in with Google before loading data from Google Sheets.' });
    }
    try {
      const result = await pullDatabaseFromGoogleSheets(googleToken);
      logAudit({ id: req.authUser!.id, name: req.authUser!.full_name }, 'GOOGLE_SHEETS_DB_PULL', 'GoogleSheets', result.spreadsheetId, {
        tablesLoaded: result.tablesLoaded.length,
        totalRowsLoaded: result.totalRowsLoaded,
      });
      res.json(result);
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode || 500;
      res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
        error: err instanceof Error ? err.message : 'Failed to load data from Google Sheets.',
      });
    }
  });

  app.use('/api', api);
}
