import { db } from './db.ts';

export interface ReportFilter {
  journeyId?: number | null;
  studentId?: number | null;
  courseId?: number | null;
  classId?: number | null;
  stateId?: number | null;
  districtId?: number | null;
  blockId?: number | null;
  villageId?: number | null;
  trainNumber?: string | null;
  pnr?: string | null;
  coach?: string | null;
  berthType?: string | null;
  paymentMethod?: string | null;
  categoryId?: number | null;
  txType?: string | null;
  status?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  includeArchived?: boolean;
}

export function getReportingOverview(journeyId?: number | null) {
  const jFilter = journeyId ? 'WHERE j.id = ?' : '';
  const jParam = journeyId ? [journeyId] : [];

  const totalStudents = (db.prepare(`SELECT COUNT(*) as c FROM students`).get() as { c: number }).c;
  const activeStudents = (db.prepare(`SELECT COUNT(*) as c FROM students WHERE status = 'Active'`).get() as { c: number }).c;
  const totalJourneys = (db.prepare(`SELECT COUNT(*) as c FROM journeys`).get() as { c: number }).c;
  const activeJourneys = (db.prepare(`SELECT COUNT(*) as c FROM journeys WHERE status != 'Archived'`).get() as { c: number }).c;
  const completedJourneys = (db.prepare(`SELECT COUNT(*) as c FROM journeys WHERE status = 'Completed'`).get() as { c: number }).c;
  const archivedJourneys = (db.prepare(`SELECT COUNT(*) as c FROM journeys WHERE status = 'Archived'`).get() as { c: number }).c;

  const tpWhere = journeyId ? 'WHERE tp.journey_id = ?' : '';
  const ticketCounts = db.prepare(`
    SELECT
      COUNT(*) as total_passengers,
      SUM(CASE WHEN booking_status = 'Confirmed' THEN 1 ELSE 0 END) as confirmed,
      SUM(CASE WHEN booking_status = 'RAC' THEN 1 ELSE 0 END) as rac,
      SUM(CASE WHEN booking_status = 'Waiting List' THEN 1 ELSE 0 END) as waiting_list,
      SUM(CASE WHEN booking_status = 'Cancelled' THEN 1 ELSE 0 END) as cancelled,
      SUM(CASE WHEN seat_number IS NOT NULL THEN 1 ELSE 0 END) as assigned_seats
    FROM ticket_passengers tp
    ${tpWhere}
  `).get(...jParam) as Record<string, number | null>;

  const totalTickets = (db.prepare(`SELECT COUNT(*) as c FROM tickets ${journeyId ? 'WHERE journey_id = ?' : ''}`).get(...jParam) as { c: number }).c;

  // Students without confirmed/RAC/WL tickets (in active/selected journey or overall)
  const studentsWithoutTickets = journeyId
    ? (db.prepare(`
        SELECT COUNT(*) as c FROM journey_students js
        WHERE js.journey_id = ?
          AND NOT EXISTS (
            SELECT 1 FROM ticket_passengers tp
            WHERE tp.journey_id = js.journey_id AND tp.student_id = js.student_id AND tp.booking_status IN ('Confirmed','RAC','Waiting List')
          )
      `).get(journeyId) as { c: number }).c
    : (db.prepare(`
        SELECT COUNT(*) as c FROM students s
        WHERE s.status = 'Active'
          AND NOT EXISTS (
            SELECT 1 FROM ticket_passengers tp
            WHERE tp.student_id = s.id AND tp.booking_status IN ('Confirmed','RAC','Waiting List')
          )
      `).get() as { c: number }).c;

  const totalCoaches = (db.prepare(`
    SELECT COUNT(DISTINCT coach) as c FROM ticket_passengers
    WHERE coach IS NOT NULL AND coach != '' ${journeyId ? 'AND journey_id = ?' : ''}
  `).get(...jParam) as { c: number }).c;

  const txWhere = journeyId ? 'AND t.journey_id = ?' : '';
  const fin = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN t.tx_type = 'INCOME' THEN t.amount ELSE 0 END), 0) as total_collected,
      COALESCE(SUM(CASE WHEN t.tx_type = 'INCOME' AND t.payment_method = 'CASH' THEN t.amount ELSE 0 END), 0) as cash_received,
      COALESCE(SUM(CASE WHEN t.tx_type = 'INCOME' AND t.payment_method != 'CASH' THEN t.amount ELSE 0 END), 0) as online_received,
      COALESCE(SUM(CASE WHEN t.tx_type = 'EXPENSE' AND t.group_expense_id IS NULL THEN t.amount ELSE 0 END), 0) as personal_expenses,
      COALESCE(SUM(CASE WHEN t.tx_type = 'EXPENSE' AND t.group_expense_id IS NOT NULL THEN t.amount ELSE 0 END), 0) as group_expenses,
      COALESCE(SUM(CASE WHEN t.tx_type = 'EXPENSE' THEN t.amount ELSE 0 END), 0) as total_expenses,
      COALESCE(SUM(CASE WHEN t.tx_type = 'EXPENSE' AND t.payment_method = 'CASH' THEN t.amount ELSE 0 END), 0) as cash_expenses,
      COALESCE(SUM(CASE WHEN t.tx_type = 'EXPENSE' AND t.payment_method != 'CASH' THEN t.amount ELSE 0 END), 0) as online_expenses,
      COALESCE(SUM(CASE WHEN t.tx_type = 'REFUND' THEN t.amount ELSE 0 END), 0) as total_refunds,
      COALESCE(SUM(CASE WHEN t.tx_type = 'REFUND' AND t.payment_method = 'CASH' THEN t.amount ELSE 0 END), 0) as cash_refunds,
      COALESCE(SUM(CASE WHEN t.tx_type = 'REFUND' AND t.payment_method != 'CASH' THEN t.amount ELSE 0 END), 0) as online_refunds
    FROM transactions t
    WHERE t.is_void = 0 ${txWhere}
  `).get(...jParam) as Record<string, number>;

  // Pending student balances (students whose expenses + group shares > opening + received)
  const studentLedgers = getStudentLedgerSummaries(journeyId);
  const totalPendingPayments = studentLedgers.reduce((acc, s) => acc + (s.balance < 0 ? Math.abs(s.balance) : 0), 0);
  const totalRemainingBalance = (fin.total_collected || 0) - (fin.total_expenses || 0) - (fin.total_refunds || 0);
  const cashBalance = (fin.cash_received || 0) - (fin.cash_expenses || 0) - (fin.cash_refunds || 0);
  const onlineBalance = (fin.online_received || 0) - (fin.online_expenses || 0) - (fin.online_refunds || 0);

  // Charts
  const courseStats = db.prepare(`
    SELECT c.code as name, c.name as full_name, COUNT(s.id) as students
    FROM courses c
    LEFT JOIN students s ON s.course_id = c.id
    GROUP BY c.id
    ORDER BY c.id
  `).all();

  const classStats = db.prepare(`
    SELECT ac.name as class_name, c.code as course_code, COUNT(s.id) as students,
      SUM(CASE WHEN EXISTS (SELECT 1 FROM ticket_passengers tp WHERE tp.student_id = s.id AND tp.booking_status = 'Confirmed') THEN 1 ELSE 0 END) as confirmed_tickets
    FROM academic_classes ac
    JOIN courses c ON c.id = ac.course_id
    LEFT JOIN students s ON s.class_id = ac.id
    GROUP BY ac.id
    ORDER BY c.id, ac.sort_order
  `).all();

  const districtStats = db.prepare(`
    SELECT d.id as district_id, d.name as district, COUNT(s.id) as students
    FROM districts d
    JOIN students s ON s.district_id = d.id
    GROUP BY d.id
    ORDER BY students DESC, d.name ASC
  `).all();

  const coachStats = db.prepare(`
    SELECT COALESCE(tp.coach, 'Unassigned') as coach,
      COUNT(*) as passengers,
      SUM(CASE WHEN tp.booking_status = 'Confirmed' THEN 1 ELSE 0 END) as confirmed
    FROM ticket_passengers tp
    ${tpWhere}
    GROUP BY tp.coach
    ORDER BY coach ASC
  `).all(...jParam);

  const monthlyTrend = db.prepare(`
    SELECT substr(t.tx_date, 1, 7) as month,
      COALESCE(SUM(CASE WHEN t.tx_type = 'INCOME' THEN t.amount ELSE 0 END), 0) as income,
      COALESCE(SUM(CASE WHEN t.tx_type = 'EXPENSE' THEN t.amount ELSE 0 END), 0) as expense
    FROM transactions t
    WHERE t.is_void = 0 ${txWhere}
    GROUP BY substr(t.tx_date, 1, 7)
    ORDER BY month ASC
  `).all(...jParam);

  const paymentMethods = db.prepare(`
    SELECT t.payment_method as method,
      COALESCE(SUM(CASE WHEN t.tx_type = 'INCOME' THEN t.amount ELSE 0 END), 0) as income,
      COALESCE(SUM(CASE WHEN t.tx_type = 'EXPENSE' THEN t.amount ELSE 0 END), 0) as expense,
      COUNT(*) as tx_count
    FROM transactions t
    WHERE t.is_void = 0 ${txWhere}
    GROUP BY t.payment_method
  `).all(...jParam);

  const expenseCategories = db.prepare(`
    SELECT COALESCE(ec.name, 'Uncategorized') as category,
      COALESCE(SUM(t.amount), 0) as amount,
      COUNT(*) as count
    FROM transactions t
    LEFT JOIN expense_categories ec ON ec.id = t.category_id
    WHERE t.is_void = 0 AND t.tx_type = 'EXPENSE' ${txWhere}
    GROUP BY ec.id
    ORDER BY amount DESC
  `).all(...jParam);

  const journeyComparison = db.prepare(`
    SELECT j.id, j.journey_code, j.name, j.status, j.start_date, j.end_date,
      (SELECT COUNT(*) FROM journey_students js WHERE js.journey_id = j.id) as students,
      (SELECT COUNT(*) FROM ticket_passengers tp WHERE tp.journey_id = j.id AND tp.booking_status = 'Confirmed') as confirmed_tickets,
      COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.journey_id = j.id AND t.is_void = 0 AND t.tx_type = 'INCOME'), 0) as income,
      COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.journey_id = j.id AND t.is_void = 0 AND t.tx_type = 'EXPENSE'), 0) as expenses
    FROM journeys j
    ${jFilter}
    ORDER BY j.start_date DESC
  `).all(...jParam);

  return {
    metrics: {
      totalStudents,
      activeStudents,
      totalJourneys,
      activeJourneys,
      completedJourneys,
      archivedJourneys,
      totalTickets,
      totalTicketPassengers: ticketCounts.total_passengers || 0,
      confirmedTickets: ticketCounts.confirmed || 0,
      racTickets: ticketCounts.rac || 0,
      waitingListTickets: ticketCounts.waiting_list || 0,
      cancelledTickets: ticketCounts.cancelled || 0,
      studentsWithoutTickets,
      totalCoaches,
      totalAssignedSeats: ticketCounts.assigned_seats || 0,
      totalMoneyCollected: fin.total_collected || 0,
      totalCashReceived: fin.cash_received || 0,
      totalOnlinePayments: fin.online_received || 0,
      totalPersonalExpenses: fin.personal_expenses || 0,
      totalGroupExpenses: fin.group_expenses || 0,
      totalJourneyExpenses: fin.total_expenses || 0,
      totalRefunds: fin.total_refunds || 0,
      totalPendingPayments,
      totalRemainingBalance,
      cashBalance,
      onlineBalance,
    },
    charts: {
      courseStats,
      classStats,
      districtStats,
      ticketStats: [
        { name: 'Confirmed', value: ticketCounts.confirmed || 0 },
        { name: 'RAC', value: ticketCounts.rac || 0 },
        { name: 'Waiting List', value: ticketCounts.waiting_list || 0 },
        { name: 'Cancelled', value: ticketCounts.cancelled || 0 },
        { name: 'Without Ticket', value: studentsWithoutTickets },
      ],
      coachStats,
      monthlyTrend,
      paymentMethods,
      expenseCategories,
      journeyComparison,
    },
  };
}

export function getStudentLedgerSummaries(journeyId?: number | null) {
  const jTx = journeyId ? 'AND t.journey_id = ?' : '';
  const jGe = journeyId ? 'AND ge.journey_id = ?' : '';
  const params = journeyId ? [journeyId, journeyId, journeyId, journeyId, journeyId, journeyId] : [];

  const rows = db.prepare(`
    SELECT
      s.id, s.student_uid, s.admission_no, s.full_name, s.father_name, s.phone, s.whatsapp, s.photo_path, s.status,
      s.opening_balance, s.registration_date,
      c.code AS course_code, ac.name AS class_name,
      st.name AS state_name, d.name AS district_name, b.name AS block_name, v.name AS village_name,
      s.pin_code,
      COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.student_id = s.id AND t.is_void = 0 AND t.tx_type = 'INCOME' ${jTx}), 0) AS total_received,
      COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.student_id = s.id AND t.is_void = 0 AND t.tx_type = 'INCOME' AND t.payment_method = 'CASH' ${jTx}), 0) AS cash_received,
      COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.student_id = s.id AND t.is_void = 0 AND t.tx_type = 'INCOME' AND t.payment_method != 'CASH' ${jTx}), 0) AS online_received,
      COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.student_id = s.id AND t.is_void = 0 AND t.tx_type = 'EXPENSE' AND t.group_expense_id IS NULL ${jTx}), 0) AS personal_expenses,
      COALESCE((SELECT SUM(gem.share_amount) FROM group_expense_members gem JOIN group_expenses ge ON ge.id = gem.group_expense_id WHERE gem.student_id = s.id ${jGe}), 0) AS group_expenses,
      COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.student_id = s.id AND t.is_void = 0 AND t.tx_type = 'REFUND' ${jTx}), 0) AS total_refunds,
      (SELECT MAX(t.tx_date) FROM transactions t WHERE t.student_id = s.id AND t.is_void = 0 AND t.tx_type = 'INCOME') AS last_payment_date
    FROM students s
    LEFT JOIN courses c ON c.id = s.course_id
    LEFT JOIN academic_classes ac ON ac.id = s.class_id
    LEFT JOIN states st ON st.id = s.state_id
    LEFT JOIN districts d ON d.id = s.district_id
    LEFT JOIN blocks b ON b.id = s.block_id
    LEFT JOIN villages v ON v.id = s.village_id
    ${journeyId ? 'WHERE EXISTS (SELECT 1 FROM journey_students js WHERE js.student_id = s.id AND js.journey_id = ?)' : ''}
    ORDER BY s.full_name ASC
  `).all(...(journeyId ? [...params, journeyId] : [])) as Array<Record<string, unknown>>;

  return rows.map((r) => {
    const opening = journeyId ? 0 : Number(r.opening_balance || 0);
    const received = Number(r.total_received || 0);
    const personal = Number(r.personal_expenses || 0);
    const group = Number(r.group_expenses || 0);
    const refunds = Number(r.total_refunds || 0);
    const totalExpenses = personal + group;
    const balance = opening + received - totalExpenses - refunds;
    return {
      ...r,
      id: Number(r.id),
      opening_balance: opening,
      total_received: received,
      personal_expenses: personal,
      group_expenses: group,
      total_expenses: totalExpenses,
      total_refunds: refunds,
      balance,
      pending_amount: balance < 0 ? Math.abs(balance) : 0,
    };
  });
}

export function getStudentCompleteReport(studentId: number, journeyId?: number | null) {
  const student = db.prepare(`
    SELECT s.*, c.code AS course_code, c.name AS course_name, ac.name AS class_name,
           st.name AS state_name, d.name AS district_name, b.name AS block_name, v.name AS village_name
    FROM students s
    LEFT JOIN courses c ON c.id = s.course_id
    LEFT JOIN academic_classes ac ON ac.id = s.class_id
    LEFT JOIN states st ON st.id = s.state_id
    LEFT JOIN districts d ON d.id = s.district_id
    LEFT JOIN blocks b ON b.id = s.block_id
    LEFT JOIN villages v ON v.id = s.village_id
    WHERE s.id = ?
  `).get(studentId) as Record<string, unknown> | undefined;

  if (!student) return null;

  const journeys = db.prepare(`
    SELECT j.*, tp.coach, tp.seat_number, tp.berth_type, tp.booking_status AS ticket_status, tp.fare AS ticket_amount,
           tk.pnr, tk.train_number AS ticket_train_number, tk.train_name AS ticket_train_name,
           tk.journey_date, tk.boarding_station, tk.destination_station AS ticket_destination
    FROM journey_students js
    JOIN journeys j ON j.id = js.journey_id
    LEFT JOIN ticket_passengers tp ON tp.journey_id = j.id AND tp.student_id = js.student_id
    LEFT JOIN tickets tk ON tk.id = tp.ticket_id
    WHERE js.student_id = ? ${journeyId ? 'AND j.id = ?' : ''}
    ORDER BY j.start_date DESC
  `).all(...(journeyId ? [studentId, journeyId] : [studentId]));

  // Combine direct transactions + allocated group expense shares chronologically
  const directTx = db.prepare(`
    SELECT t.id, t.tx_code, t.tx_date AS date, t.tx_time AS time, t.tx_type, t.title, t.amount,
           t.payment_method, ec.name AS category_name, t.description, t.reference_no, t.receipt_path,
           u.full_name AS recorded_by_name, j.name AS journey_name
    FROM transactions t
    LEFT JOIN expense_categories ec ON ec.id = t.category_id
    LEFT JOIN users u ON u.id = t.recorded_by
    LEFT JOIN journeys j ON j.id = t.journey_id
    WHERE t.student_id = ? AND t.is_void = 0 ${journeyId ? 'AND t.journey_id = ?' : ''}
  `).all(...(journeyId ? [studentId, journeyId] : [studentId])) as Array<Record<string, unknown>>;

  const groupAlloc = db.prepare(`
    SELECT gem.id, ge.expense_date AS date, ge.expense_time AS time, 'GROUP_SHARE' AS tx_type,
           ('Group Share: ' || ge.expense_name) AS title, gem.share_amount AS amount,
           ge.payment_method, ec.name AS category_name, ge.description, NULL AS reference_no,
           ge.receipt_path, u.full_name AS recorded_by_name, j.name AS journey_name
    FROM group_expense_members gem
    JOIN group_expenses ge ON ge.id = gem.group_expense_id
    LEFT JOIN expense_categories ec ON ec.id = ge.category_id
    LEFT JOIN users u ON u.id = ge.recorded_by
    LEFT JOIN journeys j ON j.id = ge.journey_id
    WHERE gem.student_id = ? ${journeyId ? 'AND ge.journey_id = ?' : ''}
  `).all(...(journeyId ? [studentId, journeyId] : [studentId])) as Array<Record<string, unknown>>;

  const ledgerRaw = [...directTx.map((x) => ({
    ...x,
    date: String(x.date || ''),
    time: String(x.time || ''),
    tx_code: String(x.tx_code),
    debit: x.tx_type === 'EXPENSE' || x.tx_type === 'REFUND' ? Number(x.amount) : 0,
    credit: x.tx_type === 'INCOME' ? Number(x.amount) : 0,
  })), ...groupAlloc.map((g) => ({
    ...g,
    date: String(g.date || ''),
    time: String(g.time || ''),
    tx_code: `GRP-SHARE-${g.id}`,
    debit: Number(g.amount),
    credit: 0,
  }))].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  const openingBalance = journeyId ? 0 : Number(student.opening_balance || 0);
  let running = openingBalance;
  const statement = ledgerRaw.map((row) => {
    running = running + row.credit - row.debit;
    return { ...row, running_balance: running };
  });

  const ledgerSummary = getStudentLedgerSummaries(journeyId).find((s) => Number(s.id) === studentId);

  return {
    student,
    journeys,
    financial: ledgerSummary || {
      opening_balance: openingBalance,
      total_received: 0,
      cash_received: 0,
      online_received: 0,
      personal_expenses: 0,
      group_expenses: 0,
      total_refunds: 0,
      balance: openingBalance,
      pending_amount: 0,
    },
    transactions: statement,
  };
}

export function getJourneyMasterReport(journeyId: number) {
  const journey = db.prepare(`
    SELECT j.*, u.full_name AS manager_name
    FROM journeys j
    LEFT JOIN users u ON u.id = j.manager_user_id
    WHERE j.id = ?
  `).get(journeyId) as Record<string, unknown> | undefined;

  if (!journey) return null;

  const overview = getReportingOverview(journeyId);
  const students = getStudentLedgerSummaries(journeyId);
  const tickets = db.prepare(`
    SELECT tk.*, COUNT(tp.id) AS passenger_count
    FROM tickets tk
    LEFT JOIN ticket_passengers tp ON tp.ticket_id = tk.id
    WHERE tk.journey_id = ?
    GROUP BY tk.id
    ORDER BY tk.journey_date ASC, tk.pnr ASC
  `).all(journeyId);

  const passengers = db.prepare(`
    SELECT tp.*, tk.pnr, tk.train_number, tk.train_name, tk.journey_date, tk.boarding_station, tk.destination_station,
           s.student_uid, s.full_name AS student_name, c.code AS course_code, ac.name AS class_name, d.name AS district_name, v.name AS village_name
    FROM ticket_passengers tp
    JOIN tickets tk ON tk.id = tp.ticket_id
    LEFT JOIN students s ON s.id = tp.student_id
    LEFT JOIN courses c ON c.id = s.course_id
    LEFT JOIN academic_classes ac ON ac.id = s.class_id
    LEFT JOIN districts d ON d.id = s.district_id
    LEFT JOIN villages v ON v.id = s.village_id
    WHERE tp.journey_id = ?
    ORDER BY tp.coach ASC, tp.seat_number ASC
  `).all(journeyId);

  const groupExpenses = db.prepare(`
    SELECT ge.*, ec.name AS category_name
    FROM group_expenses ge
    LEFT JOIN expense_categories ec ON ec.id = ge.category_id
    WHERE ge.journey_id = ?
    ORDER BY ge.expense_date DESC
  `).all(journeyId) as Array<Record<string, unknown>>;

  for (const ge of groupExpenses) {
    ge.members = db.prepare(`
      SELECT gem.*, s.student_uid, s.full_name
      FROM group_expense_members gem
      JOIN students s ON s.id = gem.student_id
      WHERE gem.group_expense_id = ?
    `).all(Number(ge.id));
  }

  const transactions = db.prepare(`
    SELECT t.*, ec.name AS category_name, s.full_name AS student_name, s.student_uid, u.full_name AS recorded_by_name
    FROM transactions t
    LEFT JOIN expense_categories ec ON ec.id = t.category_id
    LEFT JOIN students s ON s.id = t.student_id
    LEFT JOIN users u ON u.id = t.recorded_by
    WHERE t.journey_id = ? AND t.is_void = 0
    ORDER BY t.tx_date ASC, t.tx_time ASC
  `).all(journeyId);

  const activityLogs = db.prepare(`
    SELECT * FROM audit_logs
    WHERE (module = 'Journeys' AND record_id = ?) OR details LIKE ?
    ORDER BY created_at DESC LIMIT 100
  `).all(String(journeyId), `%journey_id":${journeyId}%`);

  return {
    journey,
    overview,
    students,
    tickets,
    passengers,
    groupExpenses,
    transactions,
    activityLogs,
    generatedAt: new Date().toISOString(),
  };
}

export function runCustomReportQuery(params: {
  dataSource: string;
  filters: ReportFilter;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}) {
  const { dataSource, filters, sortBy, sortDir = 'asc', page = 1, pageSize = 100 } = params;
  const dir = sortDir === 'desc' ? 'DESC' : 'ASC';
  let rows: Array<Record<string, unknown>> = [];

  if (dataSource === 'students' || dataSource === 'khatabook' || dataSource === 'payments') {
    rows = getStudentLedgerSummaries(filters.journeyId);
    rows = rows.filter((r) => {
      if (filters.studentId && Number(r.id) !== filters.studentId) return false;
      if (filters.courseId) {
        const c = db.prepare(`SELECT code FROM courses WHERE id = ?`).get(filters.courseId) as { code: string } | undefined;
        if (c && r.course_code !== c.code) return false;
      }
      if (filters.classId) {
        const ac = db.prepare(`SELECT name FROM academic_classes WHERE id = ?`).get(filters.classId) as { name: string } | undefined;
        if (ac && r.class_name !== ac.name) return false;
      }
      if (filters.districtId) {
        const d = db.prepare(`SELECT name FROM districts WHERE id = ?`).get(filters.districtId) as { name: string } | undefined;
        if (d && r.district_name !== d.name) return false;
      }
      if (filters.status && r.status !== filters.status) return false;
      if (dataSource === 'payments' && Number(r.pending_amount || 0) <= 0) return false;
      return true;
    });
  } else if (dataSource === 'journeys') {
    rows = db.prepare(`
      SELECT j.*,
        (SELECT COUNT(*) FROM journey_students js WHERE js.journey_id = j.id) AS total_students,
        (SELECT COUNT(*) FROM ticket_passengers tp WHERE tp.journey_id = j.id AND tp.booking_status = 'Confirmed') AS confirmed_tickets,
        COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.journey_id = j.id AND t.is_void = 0 AND t.tx_type = 'INCOME'), 0) AS total_income,
        COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.journey_id = j.id AND t.is_void = 0 AND t.tx_type = 'EXPENSE'), 0) AS total_expenses
      FROM journeys j
      ORDER BY j.start_date DESC
    `).all() as Array<Record<string, unknown>>;
  } else if (dataSource === 'tickets' || dataSource === 'coaches' || dataSource === 'seats') {
    const conds: string[] = ['1=1'];
    const args: unknown[] = [];
    if (filters.journeyId) { conds.push('tp.journey_id = ?'); args.push(filters.journeyId); }
    if (filters.studentId) { conds.push('tp.student_id = ?'); args.push(filters.studentId); }
    if (filters.coach) { conds.push('tp.coach = ?'); args.push(filters.coach); }
    if (filters.berthType) { conds.push('tp.berth_type = ?'); args.push(filters.berthType); }
    if (filters.status) { conds.push('tp.booking_status = ?'); args.push(filters.status); }
    if (filters.pnr) { conds.push('tk.pnr LIKE ?'); args.push(`%${filters.pnr}%`); }
    if (filters.trainNumber) { conds.push('tk.train_number = ?'); args.push(filters.trainNumber); }
    if (filters.districtId) { conds.push('s.district_id = ?'); args.push(filters.districtId); }
    if (filters.courseId) { conds.push('s.course_id = ?'); args.push(filters.courseId); }
    if (filters.classId) { conds.push('s.class_id = ?'); args.push(filters.classId); }

    rows = db.prepare(`
      SELECT tp.id, tk.pnr, tk.train_number, tk.train_name, tk.journey_date, tk.boarding_station, tk.destination_station,
             tp.coach, tp.seat_number, tp.berth_type, tp.booking_status, tp.fare,
             s.student_uid, COALESCE(s.full_name, tp.passenger_name) AS student_name,
             c.code AS course_code, ac.name AS class_name, d.name AS district_name, v.name AS village_name,
             j.name AS journey_name
      FROM ticket_passengers tp
      JOIN tickets tk ON tk.id = tp.ticket_id
      JOIN journeys j ON j.id = tp.journey_id
      LEFT JOIN students s ON s.id = tp.student_id
      LEFT JOIN courses c ON c.id = s.course_id
      LEFT JOIN academic_classes ac ON ac.id = s.class_id
      LEFT JOIN districts d ON d.id = s.district_id
      LEFT JOIN villages v ON v.id = s.village_id
      WHERE ${conds.join(' AND ')}
      ORDER BY tp.coach ASC, tp.seat_number ASC
    `).all(...args) as Array<Record<string, unknown>>;
  } else if (dataSource === 'transactions' || dataSource === 'expenses') {
    const conds: string[] = ['t.is_void = 0'];
    const args: unknown[] = [];
    if (dataSource === 'expenses') conds.push(`t.tx_type = 'EXPENSE'`);
    if (filters.journeyId) { conds.push('t.journey_id = ?'); args.push(filters.journeyId); }
    if (filters.studentId) { conds.push('t.student_id = ?'); args.push(filters.studentId); }
    if (filters.paymentMethod) {
      if (filters.paymentMethod === 'ONLINE') conds.push(`t.payment_method != 'CASH'`);
      else { conds.push('t.payment_method = ?'); args.push(filters.paymentMethod); }
    }
    if (filters.txType) { conds.push('t.tx_type = ?'); args.push(filters.txType); }
    if (filters.categoryId) { conds.push('t.category_id = ?'); args.push(filters.categoryId); }
    if (filters.startDate) { conds.push('t.tx_date >= ?'); args.push(filters.startDate); }
    if (filters.endDate) { conds.push('t.tx_date <= ?'); args.push(filters.endDate); }

    rows = db.prepare(`
      SELECT t.id, t.tx_code, t.tx_date, t.tx_time, t.tx_type, t.title, t.amount, t.payment_method,
             t.reference_no, t.paid_by, t.paid_to, t.description,
             ec.name AS category_name, s.student_uid, s.full_name AS student_name,
             j.name AS journey_name, u.full_name AS recorded_by_name
      FROM transactions t
      LEFT JOIN expense_categories ec ON ec.id = t.category_id
      LEFT JOIN students s ON s.id = t.student_id
      LEFT JOIN journeys j ON j.id = t.journey_id
      LEFT JOIN users u ON u.id = t.recorded_by
      WHERE ${conds.join(' AND ')}
      ORDER BY t.tx_date DESC, t.tx_time DESC
    `).all(...args) as Array<Record<string, unknown>>;
  } else if (dataSource === 'group_expenses') {
    const conds: string[] = ['1=1'];
    const args: unknown[] = [];
    if (filters.journeyId) { conds.push('ge.journey_id = ?'); args.push(filters.journeyId); }
    if (filters.startDate) { conds.push('ge.expense_date >= ?'); args.push(filters.startDate); }
    if (filters.endDate) { conds.push('ge.expense_date <= ?'); args.push(filters.endDate); }
    rows = db.prepare(`
      SELECT ge.id, ge.expense_name, ec.name AS category_name, ge.total_amount, ge.allocation_method,
             ge.payment_method, ge.expense_date, ge.expense_time, ge.paid_by, ge.paid_to, j.name AS journey_name,
             (SELECT COUNT(*) FROM group_expense_members gem WHERE gem.group_expense_id = ge.id) AS member_count,
             (SELECT COALESCE(SUM(gem.paid_amount), 0) FROM group_expense_members gem WHERE gem.group_expense_id = ge.id) AS settled_amount
      FROM group_expenses ge
      LEFT JOIN expense_categories ec ON ec.id = ge.category_id
      LEFT JOIN journeys j ON j.id = ge.journey_id
      WHERE ${conds.join(' AND ')}
      ORDER BY ge.expense_date DESC
    `).all(...args) as Array<Record<string, unknown>>;
  } else if (dataSource === 'trains') {
    rows = db.prepare(`SELECT * FROM trains ORDER BY train_number ASC`).all() as Array<Record<string, unknown>>;
  } else if (dataSource === 'audit_logs') {
    const conds: string[] = ['1=1'];
    const args: unknown[] = [];
    if (filters.startDate) { conds.push('date(created_at) >= ?'); args.push(filters.startDate); }
    if (filters.endDate) { conds.push('date(created_at) <= ?'); args.push(filters.endDate); }
    rows = db.prepare(`SELECT * FROM audit_logs WHERE ${conds.join(' AND ')} ORDER BY created_at DESC LIMIT 500`).all(...args) as Array<Record<string, unknown>>;
  }

  // Optional in-memory sorting on validated field
  if (sortBy && rows.length > 0 && Object.prototype.hasOwnProperty.call(rows[0], sortBy)) {
    rows.sort((a, b) => {
      const av = a[sortBy];
      const bv = b[sortBy];
      if (typeof av === 'number' && typeof bv === 'number') {
        return dir === 'ASC' ? av - bv : bv - av;
      }
      return dir === 'ASC'
        ? String(av ?? '').localeCompare(String(bv ?? ''))
        : String(bv ?? '').localeCompare(String(av ?? ''));
    });
  }

  const total = rows.length;
  const offset = (Math.max(1, page) - 1) * pageSize;
  const paginated = rows.slice(offset, offset + pageSize);

  return { rows: paginated, allRows: rows, total, page, pageSize };
}
