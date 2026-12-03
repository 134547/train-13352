import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const dataDir = path.resolve(process.cwd(), 'data');
const uploadsDir = path.resolve(process.cwd(), 'data', 'uploads');

if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

export const UPLOAD_ROOT = uploadsDir;
export const DB_PATH = path.join(dataDir, 'dhiu_journey.db');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase() {
  db.exec(`
    -- Roles & Permissions
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT,
      is_system INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      module TEXT NOT NULL,
      label TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      permission_code TEXT NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
      PRIMARY KEY (role_id, permission_code)
    );

    -- Users (Main Admin dilshad1345 + Read-Only / Role-based users)
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      password_hash TEXT,
      role_id INTEGER NOT NULL REFERENCES roles(id),
      is_main_admin INTEGER NOT NULL DEFAULT 0,
      read_only INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      student_id INTEGER,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_permissions (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      permission_code TEXT NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
      granted INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (user_id, permission_code)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Academic Structure
    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS academic_classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      UNIQUE(course_id, name)
    );

    -- Geography Hierarchy: State -> District -> Block -> Village
    CREATE TABLE IF NOT EXISTS states (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS districts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      state_id INTEGER NOT NULL REFERENCES states(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      UNIQUE(state_id, name)
    );

    CREATE TABLE IF NOT EXISTS blocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      district_id INTEGER NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      UNIQUE(district_id, name)
    );

    CREATE TABLE IF NOT EXISTS villages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      block_id INTEGER NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      post_office TEXT,
      pin_code TEXT,
      UNIQUE(block_id, name)
    );

    -- Students
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_uid TEXT NOT NULL UNIQUE,
      admission_no TEXT,
      full_name TEXT NOT NULL,
      photo_path TEXT,
      father_name TEXT,
      phone TEXT,
      whatsapp TEXT,
      course_id INTEGER REFERENCES courses(id),
      class_id INTEGER REFERENCES academic_classes(id),
      state_id INTEGER REFERENCES states(id),
      district_id INTEGER REFERENCES districts(id),
      block_id INTEGER REFERENCES blocks(id),
      village_id INTEGER REFERENCES villages(id),
      post_office TEXT,
      pin_code TEXT,
      additional_address TEXT,
      opening_balance REAL NOT NULL DEFAULT 0,
      registration_date TEXT NOT NULL DEFAULT (date('now')),
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive', 'Archived')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Journeys
    CREATE TABLE IF NOT EXISTS journeys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      journey_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      duration_days INTEGER NOT NULL DEFAULT 1,
      departure_station TEXT NOT NULL,
      destination_station TEXT NOT NULL,
      train_number TEXT,
      train_name TEXT,
      manager_user_id INTEGER REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'Planning' CHECK(status IN ('Planning', 'Registration Open', 'Ticket Booking', 'Confirmed', 'Journey Started', 'In Progress', 'Completed', 'Archived')),
      grace_end_date TEXT,
      archived_at TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS journey_students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      journey_id INTEGER NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      notes TEXT,
      UNIQUE(journey_id, student_id)
    );

    -- Trains & Verified Schedules
    CREATE TABLE IF NOT EXISTS trains (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      train_number TEXT NOT NULL UNIQUE,
      train_name TEXT NOT NULL,
      train_type TEXT NOT NULL DEFAULT 'Express',
      origin_code TEXT NOT NULL,
      origin_name TEXT NOT NULL,
      destination_code TEXT NOT NULL,
      destination_name TEXT NOT NULL,
      running_days TEXT NOT NULL, -- JSON array e.g. ["Mon","Tue",...]
      is_daily INTEGER NOT NULL DEFAULT 0,
      is_special INTEGER NOT NULL DEFAULT 0,
      ranchi_dep TEXT,
      daltonganj_arr TEXT,
      rnc_dto_duration TEXT,
      distance_km INTEGER,
      source_name TEXT NOT NULL,
      effective_date TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS train_stations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      train_number TEXT NOT NULL REFERENCES trains(train_number) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      station_code TEXT NOT NULL,
      station_name TEXT NOT NULL,
      day_num INTEGER NOT NULL DEFAULT 1,
      scheduled_arrival TEXT,
      scheduled_departure TEXT,
      halt_minutes INTEGER DEFAULT 0,
      distance_km INTEGER NOT NULL DEFAULT 0,
      UNIQUE(train_number, seq)
    );

    CREATE TABLE IF NOT EXISTS train_running_status (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      train_number TEXT NOT NULL,
      journey_date TEXT NOT NULL,
      source_provider TEXT NOT NULL,
      current_station_code TEXT,
      current_station_name TEXT,
      previous_station_code TEXT,
      previous_station_name TEXT,
      next_station_code TEXT,
      next_station_name TEXT,
      delay_minutes INTEGER,
      status_text TEXT,
      platform TEXT,
      distance_travelled_km REAL,
      distance_remaining_km REAL,
      speed_kmh REAL,
      latitude REAL,
      longitude REAL,
      http_status INTEGER,
      coach_position TEXT,
      station_updates_json TEXT,
      last_updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(train_number, journey_date)
    );

    -- Tickets & Coach/Seat Directory
    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      journey_id INTEGER NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
      pnr TEXT NOT NULL,
      train_number TEXT NOT NULL,
      train_name TEXT,
      journey_date TEXT NOT NULL,
      boarding_station TEXT NOT NULL,
      destination_station TEXT NOT NULL,
      booking_date TEXT,
      total_fare REAL NOT NULL DEFAULT 0,
      document_path TEXT,
      document_type TEXT,
      notes TEXT,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS coaches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      journey_id INTEGER NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
      coach_name TEXT NOT NULL,
      coach_type TEXT NOT NULL DEFAULT 'SL' CHECK(coach_type IN ('SL', '3A', '2A', '1A', 'CC', '2S', '3E')),
      total_berths INTEGER NOT NULL DEFAULT 72,
      UNIQUE(journey_id, coach_name)
    );

    CREATE TABLE IF NOT EXISTS ticket_passengers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
      journey_id INTEGER NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      passenger_name TEXT NOT NULL,
      coach TEXT,
      seat_number INTEGER,
      berth_type TEXT CHECK(berth_type IN ('LB', 'MB', 'UB', 'SL', 'SU', 'WS', 'MS', 'AS', 'Other')),
      booking_status TEXT NOT NULL DEFAULT 'Confirmed' CHECK(booking_status IN ('Confirmed', 'RAC', 'Waiting List', 'Cancelled', 'Not Booked')),
      fare REAL NOT NULL DEFAULT 0,
      is_verified INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Khatabook Accounting & Group Expenses
    CREATE TABLE IF NOT EXISTS expense_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      is_system INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS group_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      journey_id INTEGER NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
      expense_name TEXT NOT NULL,
      category_id INTEGER REFERENCES expense_categories(id),
      total_amount REAL NOT NULL CHECK(total_amount >= 0),
      allocation_method TEXT NOT NULL DEFAULT 'EQUAL' CHECK(allocation_method IN ('EQUAL', 'CUSTOM')),
      payment_method TEXT NOT NULL CHECK(payment_method IN ('CASH', 'UPI', 'BANK_TRANSFER', 'OTHER_ONLINE')),
      expense_date TEXT NOT NULL,
      expense_time TEXT NOT NULL,
      paid_by TEXT,
      paid_to TEXT,
      description TEXT,
      receipt_path TEXT,
      recorded_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS group_expense_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_expense_id INTEGER NOT NULL REFERENCES group_expenses(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      share_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      settlement_status TEXT NOT NULL DEFAULT 'Unsettled' CHECK(settlement_status IN ('Settled', 'Partial', 'Unsettled')),
      UNIQUE(group_expense_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tx_code TEXT NOT NULL UNIQUE,
      journey_id INTEGER REFERENCES journeys(id) ON DELETE CASCADE,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      tx_type TEXT NOT NULL CHECK(tx_type IN ('INCOME', 'EXPENSE', 'REFUND', 'ADJUSTMENT')),
      category_id INTEGER REFERENCES expense_categories(id),
      title TEXT NOT NULL,
      amount REAL NOT NULL CHECK(amount >= 0),
      payment_method TEXT NOT NULL CHECK(payment_method IN ('CASH', 'UPI', 'BANK_TRANSFER', 'OTHER_ONLINE')),
      reference_no TEXT,
      tx_date TEXT NOT NULL,
      tx_time TEXT NOT NULL,
      paid_by TEXT,
      paid_to TEXT,
      description TEXT,
      receipt_path TEXT,
      group_expense_id INTEGER REFERENCES group_expenses(id) ON DELETE CASCADE,
      recorded_by INTEGER REFERENCES users(id),
      is_void INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Notifications, Announcements, Audit Logs, Settings, Reports
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      journey_id INTEGER REFERENCES journeys(id) ON DELETE CASCADE,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      journey_id INTEGER REFERENCES journeys(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      user_name TEXT NOT NULL,
      action TEXT NOT NULL,
      module TEXT NOT NULL,
      record_id TEXT,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS application_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      is_secret INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS report_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      data_source TEXT NOT NULL,
      filters_json TEXT NOT NULL,
      columns_json TEXT NOT NULL,
      sort_by TEXT,
      sort_dir TEXT DEFAULT 'asc',
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS report_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_code TEXT NOT NULL UNIQUE,
      report_name TEXT NOT NULL,
      report_type TEXT NOT NULL,
      generated_by_id INTEGER REFERENCES users(id),
      generated_by_name TEXT NOT NULL,
      filters_json TEXT,
      export_format TEXT NOT NULL,
      row_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Completed',
      generated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Prevent duplicate confirmed seat assignment on same journey/train/date/coach/seat
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_confirmed_seat
      ON ticket_passengers(journey_id, coach, seat_number)
      WHERE booking_status = 'Confirmed' AND coach IS NOT NULL AND seat_number IS NOT NULL;

    CREATE INDEX IF NOT EXISTS idx_students_course_class ON students(course_id, class_id);
    CREATE INDEX IF NOT EXISTS idx_students_district ON students(district_id, block_id, village_id);
    CREATE INDEX IF NOT EXISTS idx_tx_journey_date ON transactions(journey_id, tx_date);
    CREATE INDEX IF NOT EXISTS idx_tx_student ON transactions(student_id);
    CREATE INDEX IF NOT EXISTS idx_tp_journey_coach ON ticket_passengers(journey_id, coach);
    CREATE INDEX IF NOT EXISTS idx_tp_student ON ticket_passengers(student_id);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

    -- Reporting Database Views
    CREATE VIEW IF NOT EXISTS v_student_financials AS
    SELECT
      s.id AS student_id,
      s.student_uid,
      s.full_name,
      s.opening_balance,
      COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.student_id = s.id AND t.is_void = 0 AND t.tx_type = 'INCOME'), 0) AS total_received,
      COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.student_id = s.id AND t.is_void = 0 AND t.tx_type = 'INCOME' AND t.payment_method = 'CASH'), 0) AS cash_received,
      COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.student_id = s.id AND t.is_void = 0 AND t.tx_type = 'INCOME' AND t.payment_method != 'CASH'), 0) AS online_received,
      COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.student_id = s.id AND t.is_void = 0 AND t.tx_type = 'EXPENSE' AND t.group_expense_id IS NULL), 0) AS personal_expenses,
      COALESCE((SELECT SUM(gem.share_amount) FROM group_expense_members gem WHERE gem.student_id = s.id), 0) AS group_expenses_allocated,
      COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.student_id = s.id AND t.is_void = 0 AND t.tx_type = 'REFUND'), 0) AS total_refunds
    FROM students s;
  `);

  // Ensure new live-tracking columns exist on existing databases
  const trCols = new Set(
    (db.prepare(`PRAGMA table_info(train_running_status)`).all() as Array<{ name: string }>).map((c) => c.name)
  );
  const trMigrations: Array<[string, string]> = [
    ['previous_station_code', 'TEXT'],
    ['next_station_code', 'TEXT'],
    ['speed_kmh', 'REAL'],
    ['latitude', 'REAL'],
    ['longitude', 'REAL'],
    ['http_status', 'INTEGER'],
    ['coach_position', 'TEXT'],
  ];
  for (const [col, colType] of trMigrations) {
    if (!trCols.has(col)) {
      db.exec(`ALTER TABLE train_running_status ADD COLUMN ${col} ${colType}`);
    }
  }

  seedReferenceData();
}

function seedReferenceData() {
  // 1. Roles
  const roleInsert = db.prepare(`INSERT OR IGNORE INTO roles (name, slug, description, is_system) VALUES (?, ?, ?, 1)`);
  roleInsert.run('Main Admin', 'main_admin', 'Full unrestricted system authority');
  roleInsert.run('Viewer', 'viewer', 'Read-only access to all authorized views and reports');
  roleInsert.run('Journey Manager', 'journey_manager', 'Manage assigned journeys and passengers');
  roleInsert.run('Ticket Manager', 'ticket_manager', 'Upload tickets, verify PNR and coach assignments');
  roleInsert.run('Finance Manager', 'finance_manager', 'Manage Khatabook ledgers and group expenses');
  roleInsert.run('Student', 'student', 'View personal profile, ticket and ledger');

  // 2. Permissions
  const permList = [
    ['students.view', 'Students', 'View Students'],
    ['students.manage', 'Students', 'Create/Edit/Delete Students'],
    ['journeys.view', 'Journeys', 'View Journeys'],
    ['journeys.manage', 'Journeys', 'Create/Edit/Archive/Restore Journeys'],
    ['tickets.view', 'Tickets', 'View Tickets & Coaches'],
    ['tickets.manage', 'Tickets', 'Upload/Edit/Delete Tickets & Seats'],
    ['finance.view', 'Khatabook', 'View Ledgers & Transactions'],
    ['finance.manage', 'Khatabook', 'Record Payments, Expenses & Group Expenses'],
    ['reports.view', 'Reports', 'View Reports & Analytics'],
    ['reports.export', 'Reports', 'Export PDF/Excel/CSV & Build Custom Reports'],
    ['users.manage', 'Users', 'Manage Users & Roles'],
    ['settings.manage', 'Settings', 'Configure Application & API Settings'],
  ];
  const permInsert = db.prepare(`INSERT OR IGNORE INTO permissions (code, module, label) VALUES (?, ?, ?)`);
  for (const [code, mod, label] of permList) permInsert.run(code, mod, label);

  // Main Admin has all permissions; Viewer has view permissions
  const mainAdminRole = db.prepare(`SELECT id FROM roles WHERE slug = 'main_admin'`).get() as { id: number };
  const viewerRole = db.prepare(`SELECT id FROM roles WHERE slug = 'viewer'`).get() as { id: number };
  const rpInsert = db.prepare(`INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES (?, ?)`);
  for (const [code] of permList) {
    rpInsert.run(mainAdminRole.id, code);
    if (code.endsWith('.view')) rpInsert.run(viewerRole.id, code);
  }

  // 3. Initial Main Admin user 'dilshad1345' (password_hash left NULL unless ADMIN_INITIAL_PASSWORD env var is provided)
  const existingAdmin = db.prepare(`SELECT id FROM users WHERE username = 'dilshad1345'`).get();
  if (!existingAdmin) {
    db.prepare(`
      INSERT INTO users (username, full_name, email, role_id, is_main_admin, read_only, is_active)
      VALUES ('dilshad1345', 'Main Admin (Dilshad)', 'admin@dhiujharkhand.org', ?, 1, 0, 1)
    `).run(mainAdminRole.id);
  }

  // 4. Courses & Classes
  const courseInsert = db.prepare(`INSERT OR IGNORE INTO courses (code, name, is_system) VALUES (?, ?, ?)`);
  courseInsert.run('CHS', 'College of Higher Studies (CHS)', 1);
  courseInsert.run('SMS', 'Senior Secondary / Madrasa Stream (SMS)', 1);
  courseInsert.run('PG', 'Post Graduate Studies (PG)', 1);

  const chs = db.prepare(`SELECT id FROM courses WHERE code = 'CHS'`).get() as { id: number };
  const sms = db.prepare(`SELECT id FROM courses WHERE code = 'SMS'`).get() as { id: number };
  const pg = db.prepare(`SELECT id FROM courses WHERE code = 'PG'`).get() as { id: number };

  const classInsert = db.prepare(`INSERT OR IGNORE INTO academic_classes (course_id, name, sort_order) VALUES (?, ?, ?)`);
  ['U1', 'U2', 'U3', 'U4', 'U5', 'U6', 'U7'].forEach((c, idx) => classInsert.run(chs.id, c, idx + 1));
  ['S1', 'S2'].forEach((c, idx) => classInsert.run(sms.id, c, idx + 1));
  ['PG1', 'PG2'].forEach((c, idx) => classInsert.run(pg.id, c, idx + 1));

  // 5. Geography (Jharkhand 24 Districts + sample Blocks/Villages)
  const stateInsert = db.prepare(`INSERT OR IGNORE INTO states (name) VALUES (?)`);
  stateInsert.run('Jharkhand');
  stateInsert.run('Bihar');
  stateInsert.run('West Bengal');

  const jh = db.prepare(`SELECT id FROM states WHERE name = 'Jharkhand'`).get() as { id: number };
  const jhDistricts = [
    'Palamu', 'Garhwa', 'Latehar', 'Ranchi', 'Dhanbad', 'Bokaro', 'Hazaribagh',
    'Giridih', 'Gumla', 'Lohardaga', 'Chatra', 'Koderma', 'Deoghar', 'Dumka',
    'Jamtara', 'Pakur', 'Sahibganj', 'Godda', 'East Singhbhum', 'West Singhbhum',
    'Seraikela Kharsawan', 'Khunti', 'Simdega', 'Ramgarh'
  ];
  const distInsert = db.prepare(`INSERT OR IGNORE INTO districts (state_id, name) VALUES (?, ?)`);
  for (const d of jhDistricts) distInsert.run(jh.id, d);

  const blockInsert = db.prepare(`INSERT OR IGNORE INTO blocks (district_id, name) VALUES (?, ?)`);
  const villageInsert = db.prepare(`INSERT OR IGNORE INTO villages (block_id, name, post_office, pin_code) VALUES (?, ?, ?, ?)`);

  const seedGeo: Record<string, Record<string, Array<[string, string, string]>>> = {
    Palamu: {
      Medininagar: [['Daltonganj Town', 'Daltonganj', '822101'], ['Shahpur', 'Shahpur', '822110']],
      Chainpur: [['Chainpur Khas', 'Chainpur', '822110'], ['Bishrampur', 'Bishrampur', '822124']],
      Lesliganj: [['Lesliganj Bazar', 'Lesliganj', '822118'], ['Kundri', 'Lesliganj', '822118']],
      Patan: [['Patan Khas', 'Patan', '822123']],
    },
    Garhwa: {
      Garhwa: [['Garhwa Town', 'Garhwa', '822114'], ['Meral', 'Meral', '822133']],
      Ranka: [['Ranka Bazar', 'Ranka', '822125']],
    },
    Latehar: {
      Latehar: [['Latehar Town', 'Latehar', '829206'], ['Chandwa', 'Chandwa', '829203']],
      Barwadih: [['Barwadih', 'Barwadih', '822111']],
    },
    Ranchi: {
      Kanke: [['Kanke Road', 'Kanke', '834008'], ['Pithoria', 'Pithoria', '834006']],
      Namkum: [['Namkum', 'Namkum', '834010']],
    },
    Dhanbad: {
      Dhanbad: [['Bank More', 'Dhanbad', '826001'], ['Wasseypur', 'Dhanbad', '826001']],
      Govindpur: [['Govindpur', 'Govindpur', '828109']],
    },
    Giridih: {
      Giridih: [['Giridih Town', 'Giridih', '815301']],
      Dumri: [['Isri Bazar', 'Isri', '825107']],
    },
    Hazaribagh: {
      Sadar: [['Hazaribagh Town', 'Hazaribagh', '825301']],
      Barhi: [['Barhi', 'Barhi', '825405']],
    },
  };

  for (const [distName, blocks] of Object.entries(seedGeo)) {
    const dist = db.prepare(`SELECT id FROM districts WHERE state_id = ? AND name = ?`).get(jh.id, distName) as { id: number } | undefined;
    if (!dist) continue;
    for (const [blockName, villages] of Object.entries(blocks)) {
      blockInsert.run(dist.id, blockName);
      const blk = db.prepare(`SELECT id FROM blocks WHERE district_id = ? AND name = ?`).get(dist.id, blockName) as { id: number };
      for (const [vName, po, pin] of villages) {
        villageInsert.run(blk.id, vName, po, pin);
      }
    }
  }

  // 6. Expense Categories
  const catInsert = db.prepare(`INSERT OR IGNORE INTO expense_categories (name, is_system) VALUES (?, 1)`);
  ['Railway Ticket', 'Food', 'Bus', 'Auto / Local Transport', 'Water', 'Snacks', 'Luggage', 'Accommodation', 'Emergency', 'Other Expenses']
    .forEach((c) => catInsert.run(c));

  // 7. Verified Indian Railways Schedules (13352 Dhanbad Express + Ranchi -> Daltonganj Trains)
  const trainCount = (db.prepare(`SELECT COUNT(*) as c FROM trains`).get() as { c: number }).c;
  if (trainCount === 0) {
    const tInsert = db.prepare(`
      INSERT INTO trains (train_number, train_name, train_type, origin_code, origin_name, destination_code, destination_name, running_days, is_daily, is_special, ranchi_dep, daltonganj_arr, rnc_dto_duration, distance_km, source_name, effective_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const stInsert = db.prepare(`
      INSERT INTO train_stations (train_number, seq, station_code, station_name, day_num, scheduled_arrival, scheduled_departure, halt_minutes, distance_km)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // Primary Train: 13352 Alappuzha - Dhanbad Express
    tInsert.run(
      '13352', 'Alappuzha - Dhanbad Express', 'Mail/Express',
      'ALLP', 'Alappuzha', 'DHN', 'Dhanbad Jn',
      JSON.stringify(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']), 1, 0,
      null, null, null, 2535,
      'Indian Railways NTES / Official Time Table', '2026-01-01'
    );
    const route13352: Array<[number, string, string, number, string | null, string | null, number, number]> = [
      [1, 'ALLP', 'Alappuzha', 1, null, '06:00', 0, 0],
      [2, 'ERS', 'Ernakulam Jn', 1, '07:20', '07:25', 5, 57],
      [3, 'AWY', 'Aluva', 1, '07:48', '07:50', 2, 77],
      [4, 'TCR', 'Thrissur', 1, '08:47', '08:50', 3, 131],
      [5, 'SRR', 'Shoranur Jn', 1, '09:35', '09:40', 5, 164],
      [6, 'PGT', 'Palakkad Jn', 1, '10:30', '10:35', 5, 208],
      [7, 'CBE', 'Coimbatore Jn', 1, '12:15', '12:20', 5, 263],
      [8, 'ED', 'Erode Jn', 1, '13:50', '14:00', 10, 363],
      [9, 'SA', 'Salem Jn', 1, '14:55', '15:00', 5, 425],
      [10, 'JTJ', 'Jolarpettai Jn', 1, '16:48', '16:50', 2, 545],
      [11, 'KPD', 'Katpadi Jn', 1, '18:05', '18:10', 5, 629],
      [12, 'MAS', 'MGR Chennai Central', 1, '21:40', '22:10', 30, 759],
      [13, 'GDR', 'Gudur Jn', 2, '00:43', '00:45', 2, 896],
      [14, 'BZA', 'Vijayawada Jn', 2, '05:25', '05:35', 10, 1189],
      [15, 'VSKP', 'Visakhapatnam', 2, '11:55', '12:15', 20, 1539],
      [16, 'VZM', 'Vizianagaram Jn', 2, '13:10', '13:15', 5, 1600],
      [17, 'RGDA', 'Rayagada', 2, '15:20', '15:25', 5, 1725],
      [18, 'TIG', 'Titlagarh Jn', 2, '17:50', '18:00', 10, 1865],
      [19, 'SBP', 'Sambalpur Jn', 2, '21:15', '21:25', 10, 2046],
      [20, 'JSG', 'Jharsuguda Jn', 2, '22:55', '23:00', 5, 2095],
      [21, 'ROU', 'Rourkela Jn', 3, '00:40', '00:48', 8, 2196],
      [22, 'HTE', 'Hatia', 3, '03:15', '03:20', 5, 2360],
      [23, 'RNC', 'Ranchi Jn', 3, '03:35', '03:45', 10, 2367],
      [24, 'MURI', 'Muri Jn', 3, '04:55', '05:00', 5, 2430],
      [25, 'BKSC', 'Bokaro Steel City', 3, '06:05', '06:15', 10, 2483],
      [26, 'CRP', 'Chandrapura Jn', 3, '06:51', '06:53', 2, 2499],
      [27, 'DHN', 'Dhanbad Jn', 3, '10:50', null, 0, 2535],
    ];
    for (const s of route13352) stInsert.run('13352', ...s);

    // Ranchi -> Daltonganj Trains
    const rncDtoTrains: Array<{
      num: string; name: string; type: string; origC: string; origN: string; destC: string; destN: string;
      days: string[]; daily: number; special: number; dep: string; arr: string; dur: string; dist: number;
      stops: Array<[number, string, string, number, string | null, string | null, number, number]>;
    }> = [
      {
        num: '18635', name: 'Ranchi - Sasaram Intercity Express', type: 'Express',
        origC: 'RNC', origN: 'Ranchi Jn', destC: 'SSM', destN: 'Sasaram Jn',
        days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], daily: 0, special: 0,
        dep: '17:00', arr: '20:36', dur: '3h 36m', dist: 221,
        stops: [
          [1, 'RNC', 'Ranchi Jn', 1, null, '17:00', 0, 0],
          [2, 'LAD', 'Lohardaga', 1, '18:03', '18:05', 2, 68],
          [3, 'TORI', 'Tori Jn', 1, '18:55', '18:57', 2, 114],
          [4, 'LTHR', 'Latehar', 1, '19:26', '19:28', 2, 147],
          [5, 'BRWD', 'Barwadih Jn', 1, '20:02', '20:04', 2, 187],
          [6, 'DTO', 'Daltonganj', 1, '20:36', '20:38', 2, 221],
        ]
      },
      {
        num: '12873', name: 'Hatia - Anand Vihar Swarna Jayanti Express', type: 'Superfast',
        origC: 'HTE', origN: 'Hatia', destC: 'ANVT', destN: 'Anand Vihar Terminal',
        days: ['Mon', 'Tue', 'Fri'], daily: 0, special: 0,
        dep: '14:05', arr: '19:00', dur: '4h 55m', dist: 288,
        stops: [
          [1, 'RNC', 'Ranchi Jn', 1, '13:55', '14:05', 10, 0],
          [2, 'MURI', 'Muri Jn', 1, '15:10', '15:12', 2, 63],
          [3, 'BRKA', 'Barkakana Jn', 1, '16:25', '16:30', 5, 121],
          [4, 'TORI', 'Tori Jn', 1, '17:32', '17:34', 2, 181],
          [5, 'LTHR', 'Latehar', 1, '18:02', '18:04', 2, 214],
          [6, 'BRWD', 'Barwadih Jn', 1, '18:34', '18:36', 2, 254],
          [7, 'DTO', 'Daltonganj', 1, '19:00', '19:02', 2, 288],
        ]
      },
      {
        num: '18611', name: 'Ranchi - Banaras Express', type: 'Express',
        origC: 'RNC', origN: 'Ranchi Jn', destC: 'BSBS', destN: 'Banaras',
        days: ['Mon', 'Tue', 'Thu', 'Fri', 'Sat'], daily: 0, special: 0,
        dep: '20:10', arr: '01:35', dur: '5h 25m', dist: 288,
        stops: [
          [1, 'RNC', 'Ranchi Jn', 1, null, '20:10', 0, 0],
          [2, 'MURI', 'Muri Jn', 1, '21:20', '21:25', 5, 63],
          [3, 'BRKA', 'Barkakana Jn', 1, '22:45', '22:50', 5, 121],
          [4, 'LTHR', 'Latehar', 2, '00:25', '00:27', 2, 214],
          [5, 'BRWD', 'Barwadih Jn', 2, '01:02', '01:04', 2, 254],
          [6, 'DTO', 'Daltonganj', 2, '01:35', '01:37', 2, 288],
        ]
      },
      {
        num: '12453', name: 'Ranchi - New Delhi Rajdhani Express', type: 'Rajdhani',
        origC: 'RNC', origN: 'Ranchi Jn', destC: 'NDLS', destN: 'New Delhi',
        days: ['Sun'], daily: 0, special: 0,
        dep: '17:15', arr: '20:22', dur: '3h 07m', dist: 221,
        stops: [
          [1, 'RNC', 'Ranchi Jn', 1, null, '17:15', 0, 0],
          [2, 'DTO', 'Daltonganj', 1, '20:22', '20:24', 2, 221],
        ]
      },
      {
        num: '20407', name: 'Ranchi - New Delhi Rajdhani Express (Via Tori)', type: 'Rajdhani',
        origC: 'RNC', origN: 'Ranchi Jn', destC: 'NDLS', destN: 'New Delhi',
        days: ['Thu'], daily: 0, special: 0,
        dep: '18:25', arr: '21:39', dur: '3h 14m', dist: 221,
        stops: [
          [1, 'RNC', 'Ranchi Jn', 1, null, '18:25', 0, 0],
          [2, 'DTO', 'Daltonganj', 1, '21:39', '21:41', 2, 221],
        ]
      },
      {
        num: '12877', name: 'Ranchi - New Delhi Garib Rath Express', type: 'Garib Rath',
        origC: 'RNC', origN: 'Ranchi Jn', destC: 'NDLS', destN: 'New Delhi',
        days: ['Mon', 'Tue', 'Fri'], daily: 0, special: 0,
        dep: '16:25', arr: '21:16', dur: '4h 51m', dist: 288,
        stops: [
          [1, 'RNC', 'Ranchi Jn', 1, null, '16:25', 0, 0],
          [2, 'MURI', 'Muri Jn', 1, '17:30', '17:32', 2, 63],
          [3, 'BRKA', 'Barkakana Jn', 1, '18:40', '18:45', 5, 121],
          [4, 'LTHR', 'Latehar', 1, '20:10', '20:12', 2, 214],
          [5, 'DTO', 'Daltonganj', 1, '21:16', '21:18', 2, 288],
        ]
      }
    ];

    for (const tr of rncDtoTrains) {
      tInsert.run(
        tr.num, tr.name, tr.type, tr.origC, tr.origN, tr.destC, tr.destN,
        JSON.stringify(tr.days), tr.daily, tr.special,
        tr.dep, tr.arr, tr.dur, tr.dist,
        'Indian Railways NTES / Official Time Table', '2026-01-01'
      );
      for (const s of tr.stops) stInsert.run(tr.num, ...s);
    }
  }

  // 8. Default Application Settings
  const setInsert = db.prepare(`INSERT OR IGNORE INTO application_settings (key, value, is_secret) VALUES (?, ?, ?)`);
  setInsert.run('institution_name', 'Darul Huda Islamic University — Jharkhand Wing', 0);
  setInsert.run('default_train_number', '13352', 0);
  setInsert.run('grace_period_days', '5', 0);
  setInsert.run('ticket_retention_days', '90', 0);
  setInsert.run('railway_api_provider', 'indianrailapi', 0);
}
