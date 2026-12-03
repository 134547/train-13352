import { db } from './db.ts';
import { logAudit } from './auth.ts';

export function seedOperationalDataset(adminUser: { id: number; name: string }) {
  const existingStudents = (db.prepare(`SELECT COUNT(*) as c FROM students`).get() as { c: number }).c;
  if (existingStudents > 0) {
    return { skipped: true, message: 'Operational records already exist in the database.' };
  }

  const runSeed = db.transaction(() => {
    const chs = db.prepare(`SELECT id FROM courses WHERE code = 'CHS'`).get() as { id: number };
    const sms = db.prepare(`SELECT id FROM courses WHERE code = 'SMS'`).get() as { id: number };
    const pg = db.prepare(`SELECT id FROM courses WHERE code = 'PG'`).get() as { id: number };
    const jh = db.prepare(`SELECT id FROM states WHERE name = 'Jharkhand'`).get() as { id: number };

    const getClass = (courseId: number, name: string) =>
      (db.prepare(`SELECT id FROM academic_classes WHERE course_id = ? AND name = ?`).get(courseId, name) as { id: number }).id;

    const getDistrict = (name: string) =>
      (db.prepare(`SELECT id FROM districts WHERE state_id = ? AND name = ?`).get(jh.id, name) as { id: number }).id;

    const getBlock = (distId: number, name: string) =>
      (db.prepare(`SELECT id FROM blocks WHERE district_id = ? AND name = ?`).get(distId, name) as { id: number } | undefined)?.id ?? null;

    const getVillage = (blockId: number | null, name: string) =>
      blockId ? ((db.prepare(`SELECT id FROM villages WHERE block_id = ? AND name = ?`).get(blockId, name) as { id: number } | undefined)?.id ?? null) : null;

    const sampleStudents = [
      ['DHIU-JH-001', 'ADM202401', 'Ayaan Ansari', 'Imtiyaz Ansari', '9835100101', chs.id, 'U3', 'Palamu', 'Medininagar', 'Daltonganj Town', '822101', 500],
      ['DHIU-JH-002', 'ADM202402', 'Danish Raza', 'Salim Raza', '9835100102', chs.id, 'U5', 'Palamu', 'Chainpur', 'Chainpur Khas', '822110', 0],
      ['DHIU-JH-003', 'ADM202403', 'Farhan Alam', 'Maqbool Alam', '9835100103', chs.id, 'U1', 'Garhwa', 'Garhwa', 'Garhwa Town', '822114', 200],
      ['DHIU-JH-004', 'ADM202404', 'Zaid Siddiqui', 'Tariq Siddiqui', '9835100104', chs.id, 'U4', 'Latehar', 'Barwadih', 'Barwadih', '822111', 0],
      ['DHIU-JH-005', 'ADM202405', 'Saif Khan', 'Nadeem Khan', '9835100105', chs.id, 'U2', 'Ranchi', 'Kanke', 'Kanke Road', '834008', 0],
      ['DHIU-JH-006', 'ADM202406', 'Rehan Ahmad', 'Shamim Ahmad', '9835100106', chs.id, 'U6', 'Dhanbad', 'Dhanbad', 'Wasseypur', '826001', 0],
      ['DHIU-JH-007', 'ADM202407', 'Huzaifa Qureshi', 'Javed Qureshi', '9835100107', chs.id, 'U7', 'Palamu', 'Lesliganj', 'Lesliganj Bazar', '822118', 0],
      ['DHIU-JH-008', 'ADM202408', 'Arshad Hussain', 'Rashid Hussain', '9835100108', sms.id, 'S1', 'Giridih', 'Giridih', 'Giridih Town', '815301', 0],
      ['DHIU-JH-009', 'ADM202409', 'Taufeeq Ansari', 'Kamruddin Ansari', '9835100109', sms.id, 'S2', 'Hazaribagh', 'Barhi', 'Barhi', '825405', 0],
      ['DHIU-JH-010', 'ADM202410', 'Faisal Karim', 'Abdul Karim', '9835100110', pg.id, 'PG1', 'Palamu', 'Patan', 'Patan Khas', '822123', 1000],
      ['DHIU-JH-011', 'ADM202411', 'Noman Akhtar', 'Parvez Akhtar', '9835100111', chs.id, 'U3', 'Garhwa', 'Ranka', 'Ranka Bazar', '822125', 0],
      ['DHIU-JH-012', 'ADM202412', 'Suhail Sheikh', 'Anwar Sheikh', '9835100112', pg.id, 'PG2', 'Latehar', 'Latehar', 'Chandwa', '829203', 0],
    ] as const;

    const insertStudent = db.prepare(`
      INSERT INTO students (student_uid, admission_no, full_name, father_name, phone, whatsapp, course_id, class_id, state_id, district_id, block_id, village_id, pin_code, opening_balance, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    `);

    const studentIds: number[] = [];
    for (const st of sampleStudents) {
      const distId = getDistrict(st[7]);
      const blkId = getBlock(distId, st[8]);
      const vilId = getVillage(blkId, st[9]);
      const res = insertStudent.run(
        st[0], st[1], st[2], st[3], st[4], st[4], st[5], getClass(st[5], st[6]),
        jh.id, distId, blkId, vilId, st[10], st[11]
      );
      studentIds.push(Number(res.lastInsertRowid));
    }

    // Active Journey
    const jRes = db.prepare(`
      INSERT INTO journeys (journey_code, name, description, start_date, end_date, duration_days, departure_station, destination_station, train_number, train_name, manager_user_id, status, grace_end_date)
      VALUES ('JRN-2026-12', 'December Vacation Journey 2026', 'Winter vacation group journey from DHIU Kerala to Jharkhand via 13352 Dhanbad Express', '2026-12-15', '2026-12-28', 14, 'Shoranur Jn (SRR)', 'Ranchi / Daltonganj (RNC/DTO)', '13352', 'Alappuzha - Dhanbad Express', ?, 'Ticket Booking', '2027-01-02')
    `).run(adminUser.id);
    const journeyId = Number(jRes.lastInsertRowid);

    const jsInsert = db.prepare(`INSERT INTO journey_students (journey_id, student_id) VALUES (?, ?)`);
    for (const sid of studentIds) jsInsert.run(journeyId, sid);

    // Coaches
    db.prepare(`INSERT INTO coaches (journey_id, coach_name, coach_type, total_berths) VALUES (?, 'S1', 'SL', 72)`).run(journeyId);
    db.prepare(`INSERT INTO coaches (journey_id, coach_name, coach_type, total_berths) VALUES (?, 'S2', 'SL', 72)`).run(journeyId);
    db.prepare(`INSERT INTO coaches (journey_id, coach_name, coach_type, total_berths) VALUES (?, 'B1', '3A', 64)`).run(journeyId);

    // Tickets
    const t1 = Number(db.prepare(`
      INSERT INTO tickets (journey_id, pnr, train_number, train_name, journey_date, boarding_station, destination_station, booking_date, total_fare, created_by)
      VALUES (?, '6428193045', '13352', 'Alappuzha - Dhanbad Express', '2026-12-15', 'SRR', 'RNC', '2026-11-20', 4800, ?)
    `).run(journeyId, adminUser.id).lastInsertRowid);

    const t2 = Number(db.prepare(`
      INSERT INTO tickets (journey_id, pnr, train_number, train_name, journey_date, boarding_station, destination_station, booking_date, total_fare, created_by)
      VALUES (?, '6428193088', '13352', 'Alappuzha - Dhanbad Express', '2026-12-15', 'SRR', 'RNC', '2026-11-21', 4200, ?)
    `).run(journeyId, adminUser.id).lastInsertRowid);

    const tpInsert = db.prepare(`
      INSERT INTO ticket_passengers (ticket_id, journey_id, student_id, passenger_name, coach, seat_number, berth_type, booking_status, fare)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seatSpecs: Array<[number, number, string, string, number | null, string, string, number]> = [
      [t1, studentIds[0], 'Ayaan Ansari', 'S1', 17, 'LB', 'Confirmed', 960],
      [t1, studentIds[1], 'Danish Raza', 'S1', 18, 'MB', 'Confirmed', 960],
      [t1, studentIds[2], 'Farhan Alam', 'S1', 19, 'UB', 'Confirmed', 960],
      [t1, studentIds[3], 'Zaid Siddiqui', 'S1', 23, 'SL', 'Confirmed', 960],
      [t1, studentIds[4], 'Saif Khan', 'S1', 24, 'SU', 'Confirmed', 960],
      [t2, studentIds[5], 'Rehan Ahmad', 'S2', 9, 'LB', 'Confirmed', 960],
      [t2, studentIds[6], 'Huzaifa Qureshi', 'S2', 10, 'MB', 'Confirmed', 960],
      [t2, studentIds[7], 'Arshad Hussain', 'S2', 11, 'UB', 'RAC', 960],
      [t2, studentIds[8], 'Taufeeq Ansari', 'S2', null, 'LB', 'Waiting List', 960],
      [t2, studentIds[9], 'Faisal Karim', 'B1', 12, 'LB', 'Confirmed', 2450],
    ];
    for (const sp of seatSpecs) tpInsert.run(sp[0], journeyId, sp[1], sp[2], sp[3], sp[4], sp[5], sp[6], sp[7]);

    // Khatabook Transactions
    const catTicket = (db.prepare(`SELECT id FROM expense_categories WHERE name = 'Railway Ticket'`).get() as { id: number }).id;
    const catFood = (db.prepare(`SELECT id FROM expense_categories WHERE name = 'Food'`).get() as { id: number }).id;
    const catBus = (db.prepare(`SELECT id FROM expense_categories WHERE name = 'Bus'`).get() as { id: number }).id;

    const txInsert = db.prepare(`
      INSERT INTO transactions (tx_code, journey_id, student_id, tx_type, category_id, title, amount, payment_method, reference_no, tx_date, tx_time, paid_by, paid_to, description, recorded_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    sampleStudents.slice(0, 10).forEach((st, i) => {
      const method = i % 2 === 0 ? 'UPI' : 'CASH';
      const amt = i === 9 ? 4000 : 2500;
      txInsert.run(
        `TX-2026-IN-${100 + i}`, journeyId, studentIds[i], 'INCOME', null,
        `Journey Deposit - ${st[2]}`, amt, method, method === 'UPI' ? `UPI${882010 + i}` : null,
        '2026-11-25', '10:30:00', st[2], 'DHIU Journey Fund', 'Initial travel & ticket advance deposit', adminUser.id
      );
    });

    // Ticket personal expenses for first 5 students
    sampleStudents.slice(0, 5).forEach((st, i) => {
      txInsert.run(
        `TX-2026-EX-${200 + i}`, journeyId, studentIds[i], 'EXPENSE', catTicket,
        `Railway Ticket PNR 6428193045 - ${st[2]}`, 960, 'UPI', 'IRCTC-TXN-901',
        '2026-11-26', '14:15:00', 'DHIU Journey Fund', 'IRCTC', '13352 Sleeper ticket fare', adminUser.id
      );
    });

    // Food personal expense
    txInsert.run(
      'TX-2026-EX-301', journeyId, studentIds[0], 'EXPENSE', catFood,
      'Train Meal Pack - Ayaan Ansari', 220, 'CASH', null,
      '2026-12-01', '19:10:00', 'Ayaan Ansari', 'IRCTC Pantry', 'Dinner box order', adminUser.id
    );

    // Group Expense: Bus from Ranchi to Daltonganj (₹4,800 shared equally by first 8 students = ₹600 each)
    const geRes = db.prepare(`
      INSERT INTO group_expenses (journey_id, expense_name, category_id, total_amount, allocation_method, payment_method, expense_date, expense_time, paid_by, paid_to, description, recorded_by)
      VALUES (?, 'Ranchi to Palamu Charter Bus Advance', ?, 4800, 'EQUAL', 'UPI', '2026-12-02', '11:20:00', 'Main Admin', 'Jharkhand Travels', 'Group bus booking from Ranchi station to Daltonganj', ?)
    `).run(journeyId, catBus, adminUser.id);
    const geId = Number(geRes.lastInsertRowid);

    db.prepare(`
      INSERT INTO transactions (tx_code, journey_id, student_id, tx_type, category_id, title, amount, payment_method, reference_no, tx_date, tx_time, paid_by, paid_to, description, group_expense_id, recorded_by)
      VALUES ('TX-2026-GRP-1', ?, NULL, 'EXPENSE', ?, 'Group Expense: Ranchi to Palamu Charter Bus Advance', 4800, 'UPI', 'UPI-BUS-7712', '2026-12-02', '11:20:00', 'Main Admin', 'Jharkhand Travels', 'Allocated across 8 students (₹600 each)', ?, ?)
    `).run(journeyId, catBus, geId, adminUser.id);

    const gemInsert = db.prepare(`
      INSERT INTO group_expense_members (group_expense_id, student_id, share_amount, paid_amount, settlement_status)
      VALUES (?, ?, 600, 600, 'Settled')
    `);
    for (let i = 0; i < 8; i++) gemInsert.run(geId, studentIds[i]);

    // Notification & Announcement
    db.prepare(`
      INSERT INTO announcements (title, message, journey_id, created_by)
      VALUES ('December Vacation Journey 2026 Schedule', 'Students travelling on 13352 Dhanbad Express must report at Shoranur Junction 45 minutes prior to departure.', ?, ?)
    `).run(journeyId, adminUser.id);

    logAudit(adminUser, 'SAMPLE_DATASET_LOADED', 'Settings', journeyId, { students: studentIds.length, journey: 'JRN-2026-12' });
  });

  runSeed();
  return { skipped: false, message: 'Sample Jharkhand journey dataset created successfully.' };
}
