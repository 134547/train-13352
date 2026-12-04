import { db } from './db.ts';

export const DEFAULT_SPREADSHEET_TITLE = 'DHIU Jharkhand Journey Database';

export interface SheetTableSchema {
  tableName: string;
  label: string;
  category: 'Core' | 'Travel' | 'Finance' | 'Reference' | 'System';
  columns: string[];
  intColumns?: string[];
  numColumns?: string[];
  whereClause?: string;
  orderBy?: string;
}

export const SHEET_TABLE_SCHEMAS: SheetTableSchema[] = [
  {
    tableName: 'students',
    label: 'Students Directory',
    category: 'Core',
    columns: [
      'id', 'student_uid', 'admission_no', 'full_name', 'photo_path', 'father_name',
      'phone', 'whatsapp', 'course_id', 'class_id', 'state_id', 'district_id',
      'block_id', 'village_id', 'post_office', 'pin_code', 'additional_address',
      'opening_balance', 'registration_date', 'notes', 'status', 'created_at', 'updated_at',
    ],
    intColumns: ['id', 'course_id', 'class_id', 'state_id', 'district_id', 'block_id', 'village_id'],
    numColumns: ['opening_balance'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'journeys',
    label: 'Journeys',
    category: 'Core',
    columns: [
      'id', 'journey_code', 'name', 'description', 'start_date', 'end_date',
      'duration_days', 'departure_station', 'destination_station', 'train_number',
      'train_name', 'manager_user_id', 'status', 'grace_end_date', 'archived_at',
      'notes', 'created_at', 'updated_at',
    ],
    intColumns: ['id', 'duration_days', 'manager_user_id'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'journey_students',
    label: 'Journey Participants',
    category: 'Core',
    columns: ['id', 'journey_id', 'student_id', 'joined_at', 'notes'],
    intColumns: ['id', 'journey_id', 'student_id'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'tickets',
    label: 'Railway Tickets (PNR)',
    category: 'Travel',
    columns: [
      'id', 'journey_id', 'pnr', 'train_number', 'train_name', 'journey_date',
      'boarding_station', 'destination_station', 'booking_date', 'total_fare',
      'document_path', 'document_type', 'notes', 'created_by', 'created_at',
    ],
    intColumns: ['id', 'journey_id', 'created_by'],
    numColumns: ['total_fare'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'coaches',
    label: 'Train Coaches',
    category: 'Travel',
    columns: ['id', 'journey_id', 'coach_name', 'coach_type', 'total_berths'],
    intColumns: ['id', 'journey_id', 'total_berths'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'ticket_passengers',
    label: 'Passenger Seats & Berths',
    category: 'Travel',
    columns: [
      'id', 'ticket_id', 'journey_id', 'student_id', 'passenger_name',
      'coach', 'seat_number', 'berth_type', 'booking_status', 'fare',
      'is_verified', 'notes', 'created_at',
    ],
    intColumns: ['id', 'ticket_id', 'journey_id', 'student_id', 'seat_number', 'is_verified'],
    numColumns: ['fare'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'transactions',
    label: 'Khatabook Ledger',
    category: 'Finance',
    columns: [
      'id', 'tx_code', 'journey_id', 'student_id', 'tx_type', 'category_id',
      'title', 'amount', 'payment_method', 'reference_no', 'tx_date', 'tx_time',
      'paid_by', 'paid_to', 'description', 'receipt_path', 'group_expense_id',
      'recorded_by', 'is_void', 'created_at',
    ],
    intColumns: ['id', 'journey_id', 'student_id', 'category_id', 'group_expense_id', 'recorded_by', 'is_void'],
    numColumns: ['amount'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'group_expenses',
    label: 'Group Expenses',
    category: 'Finance',
    columns: [
      'id', 'journey_id', 'expense_name', 'category_id', 'total_amount',
      'allocation_method', 'payment_method', 'expense_date', 'expense_time',
      'paid_by', 'paid_to', 'description', 'receipt_path', 'recorded_by', 'created_at',
    ],
    intColumns: ['id', 'journey_id', 'category_id', 'recorded_by'],
    numColumns: ['total_amount'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'group_expense_members',
    label: 'Group Expense Splits',
    category: 'Finance',
    columns: ['id', 'group_expense_id', 'student_id', 'share_amount', 'paid_amount', 'settlement_status'],
    intColumns: ['id', 'group_expense_id', 'student_id'],
    numColumns: ['share_amount', 'paid_amount'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'expense_categories',
    label: 'Expense Categories',
    category: 'Reference',
    columns: ['id', 'name', 'is_system'],
    intColumns: ['id', 'is_system'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'courses',
    label: 'Academic Courses',
    category: 'Reference',
    columns: ['id', 'code', 'name', 'is_system'],
    intColumns: ['id', 'is_system'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'academic_classes',
    label: 'Academic Classes',
    category: 'Reference',
    columns: ['id', 'course_id', 'name', 'sort_order'],
    intColumns: ['id', 'course_id', 'sort_order'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'states',
    label: 'States',
    category: 'Reference',
    columns: ['id', 'name'],
    intColumns: ['id'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'districts',
    label: 'Districts',
    category: 'Reference',
    columns: ['id', 'state_id', 'name'],
    intColumns: ['id', 'state_id'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'blocks',
    label: 'Blocks',
    category: 'Reference',
    columns: ['id', 'district_id', 'name'],
    intColumns: ['id', 'district_id'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'villages',
    label: 'Villages & PIN Codes',
    category: 'Reference',
    columns: ['id', 'block_id', 'name', 'post_office', 'pin_code'],
    intColumns: ['id', 'block_id'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'trains',
    label: 'Train Schedules Master',
    category: 'Travel',
    columns: [
      'id', 'train_number', 'train_name', 'train_type', 'origin_code', 'origin_name',
      'destination_code', 'destination_name', 'running_days', 'is_daily', 'is_special',
      'ranchi_dep', 'daltonganj_arr', 'rnc_dto_duration', 'distance_km', 'source_name',
      'effective_date', 'updated_at',
    ],
    intColumns: ['id', 'is_daily', 'is_special', 'distance_km'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'train_stations',
    label: 'Train Station Stops',
    category: 'Travel',
    columns: [
      'id', 'train_number', 'seq', 'station_code', 'station_name', 'day_num',
      'scheduled_arrival', 'scheduled_departure', 'halt_minutes', 'distance_km',
    ],
    intColumns: ['id', 'seq', 'day_num', 'halt_minutes', 'distance_km'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'train_running_status',
    label: 'Live Train Snapshots',
    category: 'Travel',
    columns: [
      'id', 'train_number', 'journey_date', 'source_provider', 'current_station_code',
      'current_station_name', 'previous_station_code', 'previous_station_name',
      'next_station_code', 'next_station_name', 'delay_minutes', 'status_text',
      'platform', 'distance_travelled_km', 'distance_remaining_km', 'speed_kmh',
      'latitude', 'longitude', 'http_status', 'coach_position', 'last_updated_at',
    ],
    intColumns: ['id', 'delay_minutes', 'http_status'],
    numColumns: ['distance_travelled_km', 'distance_remaining_km', 'speed_kmh', 'latitude', 'longitude'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'notifications',
    label: 'Notifications',
    category: 'System',
    columns: ['id', 'type', 'title', 'message', 'journey_id', 'is_read', 'created_at'],
    intColumns: ['id', 'journey_id', 'is_read'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'announcements',
    label: 'Announcements',
    category: 'System',
    columns: ['id', 'title', 'message', 'journey_id', 'created_by', 'created_at'],
    intColumns: ['id', 'journey_id', 'created_by'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'audit_logs',
    label: 'Audit Logs',
    category: 'System',
    columns: ['id', 'user_id', 'user_name', 'action', 'module', 'record_id', 'details', 'created_at'],
    intColumns: ['id', 'user_id'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'report_templates',
    label: 'Saved Report Templates',
    category: 'System',
    columns: [
      'id', 'name', 'data_source', 'filters_json', 'columns_json',
      'sort_by', 'sort_dir', 'created_by', 'created_at', 'updated_at',
    ],
    intColumns: ['id', 'created_by'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'report_history',
    label: 'Report Export History',
    category: 'System',
    columns: [
      'id', 'report_code', 'report_name', 'report_type', 'generated_by_id',
      'generated_by_name', 'filters_json', 'export_format', 'row_count', 'status', 'generated_at',
    ],
    intColumns: ['id', 'generated_by_id', 'row_count'],
    orderBy: 'id ASC',
  },
  {
    tableName: 'application_settings',
    label: 'App Settings (Non-Secret)',
    category: 'System',
    columns: ['key', 'value', 'is_secret', 'updated_at'],
    intColumns: ['is_secret'],
    whereClause: 'is_secret = 0',
    orderBy: 'key ASC',
  },
  {
    tableName: 'users',
    label: 'Users Directory (Safe Profile)',
    category: 'System',
    columns: [
      'id', 'username', 'full_name', 'email', 'phone', 'role_id',
      'is_main_admin', 'read_only', 'is_active', 'student_id', 'created_at',
    ],
    intColumns: ['id', 'role_id', 'is_main_admin', 'read_only', 'is_active', 'student_id'],
    orderBy: 'id ASC',
  },
];

const SCHEMA_BY_NAME = new Map<string, SheetTableSchema>(
  SHEET_TABLE_SCHEMAS.map((s) => [s.tableName, s])
);

const dirtyTables = new Set<string>();

export function markTablesDirty(tables: string[]) {
  for (const t of tables) {
    if (SCHEMA_BY_NAME.has(t)) dirtyTables.add(t);
  }
}

export function inferDirtyTablesFromApiMutation(method: string, reqPath: string): string[] {
  const m = method.toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(m)) return [];
  const p = reqPath.toLowerCase();
  if (p.startsWith('/google-sheets') || p.startsWith('/auth') || p.startsWith('/search')) return [];
  if (p.startsWith('/students')) return ['students', 'journey_students'];
  if (p.startsWith('/journeys')) return ['journeys', 'journey_students', 'notifications'];
  if (p.startsWith('/tickets')) return ['tickets', 'coaches', 'ticket_passengers', 'notifications'];
  if (p.startsWith('/coaches')) return ['coaches', 'ticket_passengers'];
  if (p.startsWith('/transactions')) return ['transactions', 'notifications'];
  if (p.startsWith('/group-expenses')) return ['group_expenses', 'group_expense_members', 'transactions'];
  if (p.startsWith('/notifications')) return ['notifications'];
  if (p.startsWith('/announcements')) return ['announcements'];
  if (p.startsWith('/reports/templates')) return ['report_templates'];
  if (p.startsWith('/reports/')) return ['report_history'];
  if (p.startsWith('/users')) return ['users'];
  if (p.startsWith('/trains')) return ['trains', 'train_stations', 'train_running_status'];
  if (p.startsWith('/meta')) return ['academic_classes', 'districts', 'blocks', 'villages', 'expense_categories'];
  if (p.startsWith('/settings/seed-sample')) return SHEET_TABLE_SCHEMAS.map((s) => s.tableName);
  if (p.startsWith('/settings')) return ['application_settings'];
  if (p.startsWith('/automation')) return ['journeys', 'notifications'];
  return [];
}

function validateSpreadsheetId(id: string): string {
  const trimmed = id.trim();
  if (!/^[a-zA-Z0-9_-]{10,120}$/.test(trimmed)) {
    throw new Error('Invalid Google Spreadsheet ID format.');
  }
  return trimmed;
}

function quoteSheetTab(tabName: string): string {
  return `'${tabName.replace(/'/g, "''")}'`;
}

function getSettingValue(key: string): string {
  const row = db.prepare(`SELECT value FROM application_settings WHERE key = ?`).get(key) as { value: string } | undefined;
  return row?.value?.trim() || '';
}

function saveSettingValue(key: string, value: string) {
  db.prepare(`
    INSERT INTO application_settings (key, value, is_secret, updated_at)
    VALUES (?, ?, 0, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(key, value);
}

async function googleApiJson<T = unknown>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const resp = await fetch(url, {
    ...init,
    headers,
    signal: AbortSignal.timeout(25_000),
  });
  const text = await resp.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { error: { message: text } };
  }
  if (!resp.ok) {
    const errObj = parsed as { error?: { message?: string; status?: string } };
    const msg = errObj?.error?.message || `Google API returned HTTP ${resp.status}`;
    const err = new Error(msg) as Error & { statusCode?: number };
    err.statusCode = resp.status;
    throw err;
  }
  return parsed as T;
}

export function getLocalDatabaseSummary() {
  const tables = SHEET_TABLE_SCHEMAS.map((schema) => {
    const whereSql = schema.whereClause ? `WHERE ${schema.whereClause}` : '';
    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM ${schema.tableName} ${whereSql}`).get() as { cnt: number };
    return {
      tableName: schema.tableName,
      label: schema.label,
      category: schema.category,
      columns: schema.columns,
      rowCount: Number(countRow?.cnt || 0),
      dirty: dirtyTables.has(schema.tableName),
    };
  });

  return {
    spreadsheetTitle: DEFAULT_SPREADSHEET_TITLE,
    spreadsheetId: getSettingValue('google_spreadsheet_id') || null,
    spreadsheetUrl: getSettingValue('google_spreadsheet_url') || null,
    lastSyncedAt: getSettingValue('google_last_synced_at') || null,
    lastSyncDirection: getSettingValue('google_last_sync_direction') || null,
    dirtyTables: Array.from(dirtyTables),
    dirtyCount: dirtyTables.size,
    tables,
  };
}

export async function discoverSpreadsheetInDrive(accessToken: string) {
  const savedId = getSettingValue('google_spreadsheet_id');
  if (savedId) {
    try {
      const safeId = validateSpreadsheetId(savedId);
      const meta = await googleApiJson<{
        spreadsheetId: string;
        spreadsheetUrl: string;
        properties?: { title?: string };
        sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
      }>(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(safeId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`,
        accessToken
      );
      return {
        found: true,
        spreadsheetId: meta.spreadsheetId,
        spreadsheetUrl: meta.spreadsheetUrl,
        title: meta.properties?.title || DEFAULT_SPREADSHEET_TITLE,
        existingTabs: (meta.sheets || []).map((s) => String(s.properties?.title || '')).filter(Boolean),
      };
    } catch {
      // Saved ID not accessible or deleted; fall back to Drive search
    }
  }

  const q = `name='${DEFAULT_SPREADSHEET_TITLE.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`;
  const driveRes = await googleApiJson<{
    files?: Array<{ id: string; name: string; webViewLink?: string }>;
  }>(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&orderBy=modifiedTime desc&pageSize=5`,
    accessToken
  );

  const match = driveRes.files?.[0];
  if (!match) {
    return {
      found: false,
      spreadsheetId: null,
      spreadsheetUrl: null,
      title: DEFAULT_SPREADSHEET_TITLE,
      existingTabs: [] as string[],
    };
  }

  const safeId = validateSpreadsheetId(match.id);
  const meta = await googleApiJson<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(safeId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`,
    accessToken
  );

  saveSettingValue('google_spreadsheet_id', meta.spreadsheetId);
  saveSettingValue('google_spreadsheet_url', meta.spreadsheetUrl);

  return {
    found: true,
    spreadsheetId: meta.spreadsheetId,
    spreadsheetUrl: meta.spreadsheetUrl,
    title: meta.properties?.title || match.name,
    existingTabs: (meta.sheets || []).map((s) => String(s.properties?.title || '')).filter(Boolean),
  };
}

function getLiveTableColumns(tableName: string, requestedCols: string[]): string[] {
  const info = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  const existing = new Set(info.map((c) => c.name));
  return requestedCols.filter((c) => existing.has(c));
}

function readTableMatrix(schema: SheetTableSchema): Array<Array<string | number>> {
  const validCols = getLiveTableColumns(schema.tableName, schema.columns);
  if (validCols.length === 0) return [schema.columns];

  const whereSql = schema.whereClause ? `WHERE ${schema.whereClause}` : '';
  const orderSql = schema.orderBy ? `ORDER BY ${schema.orderBy}` : '';
  const colsSql = validCols.join(', ');
  const rows = db
    .prepare(`SELECT ${colsSql} FROM ${schema.tableName} ${whereSql} ${orderSql}`)
    .all() as Array<Record<string, unknown>>;

  const headerRow = [...validCols];
  const dataRows = rows.map((row) =>
    validCols.map((col) => {
      const val = row[col];
      if (val === null || val === undefined) return '';
      if (typeof val === 'number') return val;
      return String(val);
    })
  );
  return [headerRow, ...dataRows];
}

async function formatHeadersForNewSheets(
  accessToken: string,
  spreadsheetId: string,
  sheetIds: number[]
) {
  if (sheetIds.length === 0) return;
  const requests = sheetIds.map((sheetId) => ({
    repeatCell: {
      range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
      cell: {
        userEnteredFormat: {
          backgroundColor: { red: 0.043, green: 0.098, blue: 0.22 },
          textFormat: {
            foregroundColor: { red: 1, green: 1, blue: 1 },
            bold: true,
            fontSize: 10,
          },
        },
      },
      fields: 'userEnteredFormat(backgroundColor,textFormat)',
    },
  }));

  await googleApiJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ requests }),
    }
  );
}

export async function initializeAndSyncGoogleSpreadsheet(
  accessToken: string,
  options?: { overwriteExisting?: boolean }
) {
  const discovered = await discoverSpreadsheetInDrive(accessToken);
  let spreadsheetId = discovered.spreadsheetId;
  let spreadsheetUrl = discovered.spreadsheetUrl || '';
  const newlyCreatedSheetIds: number[] = [];

  if (!spreadsheetId) {
    // Create brand-new Google Spreadsheet with all 26 structured database tabs
    const created = await googleApiJson<{
      spreadsheetId: string;
      spreadsheetUrl: string;
      sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
    }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
      method: 'POST',
      body: JSON.stringify({
        properties: {
          title: DEFAULT_SPREADSHEET_TITLE,
          locale: 'en_GB',
          timeZone: 'Asia/Kolkata',
        },
        sheets: SHEET_TABLE_SCHEMAS.map((s) => ({
          properties: {
            title: s.tableName,
            gridProperties: {
              rowCount: 1000,
              columnCount: Math.max(s.columns.length + 2, 10),
              frozenRowCount: 1,
            },
          },
        })),
      }),
    });

    spreadsheetId = validateSpreadsheetId(created.spreadsheetId);
    spreadsheetUrl = created.spreadsheetUrl;
    for (const sh of created.sheets || []) {
      if (typeof sh.properties?.sheetId === 'number') {
        newlyCreatedSheetIds.push(sh.properties.sheetId);
      }
    }
    saveSettingValue('google_spreadsheet_id', spreadsheetId);
    saveSettingValue('google_spreadsheet_url', spreadsheetUrl);
  } else {
    // Add any missing table tabs to the existing spreadsheet
    const existingSet = new Set(discovered.existingTabs);
    const missingSchemas = SHEET_TABLE_SCHEMAS.filter((s) => !existingSet.has(s.tableName));
    if (missingSchemas.length > 0) {
      const batchResp = await googleApiJson<{
        replies?: Array<{ addSheet?: { properties?: { sheetId?: number } } }>;
      }>(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({
            requests: missingSchemas.map((s) => ({
              addSheet: {
                properties: {
                  title: s.tableName,
                  gridProperties: {
                    rowCount: 1000,
                    columnCount: Math.max(s.columns.length + 2, 10),
                    frozenRowCount: 1,
                  },
                },
              },
            })),
          }),
        }
      );
      for (const rep of batchResp.replies || []) {
        if (typeof rep.addSheet?.properties?.sheetId === 'number') {
          newlyCreatedSheetIds.push(rep.addSheet.properties.sheetId);
        }
      }
    }
  }

  if (newlyCreatedSheetIds.length > 0) {
    await formatHeadersForNewSheets(accessToken, spreadsheetId, newlyCreatedSheetIds);
  }

  // Push all 26 tables (or only if newly created / overwrite requested)
  const shouldWrite = !discovered.found || Boolean(options?.overwriteExisting) || newlyCreatedSheetIds.length > 0;
  let totalRowsWritten = 0;
  if (shouldWrite) {
    const pushRes = await pushTablesToGoogleSheets(
      accessToken,
      !discovered.found || options?.overwriteExisting
        ? SHEET_TABLE_SCHEMAS.map((s) => s.tableName)
        : SHEET_TABLE_SCHEMAS.filter((s) => !discovered.existingTabs.includes(s.tableName)).map((s) => s.tableName),
      spreadsheetId
    );
    totalRowsWritten = pushRes.totalRowsWritten;
  }

  return {
    spreadsheetId,
    spreadsheetUrl,
    title: DEFAULT_SPREADSHEET_TITLE,
    createdNewSpreadsheet: !discovered.found,
    tabsAdded: newlyCreatedSheetIds.length,
    totalRowsWritten,
  };
}

export async function pushTablesToGoogleSheets(
  accessToken: string,
  requestedTables?: string[],
  explicitSpreadsheetId?: string
) {
  let spreadsheetId = explicitSpreadsheetId ? validateSpreadsheetId(explicitSpreadsheetId) : '';
  let spreadsheetUrl = getSettingValue('google_spreadsheet_url');

  if (!spreadsheetId) {
    const disc = await discoverSpreadsheetInDrive(accessToken);
    if (!disc.found || !disc.spreadsheetId) {
      const initRes = await initializeAndSyncGoogleSpreadsheet(accessToken, { overwriteExisting: true });
      return {
        spreadsheetId: initRes.spreadsheetId,
        spreadsheetUrl: initRes.spreadsheetUrl,
        tablesSynced: SHEET_TABLE_SCHEMAS.map((s) => s.tableName),
        totalRowsWritten: initRes.totalRowsWritten,
        syncedAt: new Date().toISOString(),
      };
    }
    spreadsheetId = validateSpreadsheetId(disc.spreadsheetId);
    spreadsheetUrl = disc.spreadsheetUrl || spreadsheetUrl;
  }

  const targetNames =
    requestedTables && requestedTables.length > 0
      ? requestedTables.filter((t) => SCHEMA_BY_NAME.has(t))
      : dirtyTables.size > 0
      ? Array.from(dirtyTables)
      : SHEET_TABLE_SCHEMAS.map((s) => s.tableName);

  const schemas = targetNames
    .map((name) => SCHEMA_BY_NAME.get(name))
    .filter((s): s is SheetTableSchema => Boolean(s));

  if (schemas.length === 0) {
    return {
      spreadsheetId,
      spreadsheetUrl,
      tablesSynced: [] as string[],
      totalRowsWritten: 0,
      syncedAt: new Date().toISOString(),
    };
  }

  // Ensure any missing tabs exist before writing values
  const meta = await googleApiJson<{
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties`,
    accessToken
  );
  const existingTabs = new Set((meta.sheets || []).map((s) => String(s.properties?.title || '')));
  const missing = schemas.filter((s) => !existingTabs.has(s.tableName));
  if (missing.length > 0) {
    const added = await googleApiJson<{
      replies?: Array<{ addSheet?: { properties?: { sheetId?: number } } }>;
    }>(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missing.map((s) => ({
            addSheet: {
              properties: {
                title: s.tableName,
                gridProperties: {
                  rowCount: 1000,
                  columnCount: Math.max(s.columns.length + 2, 10),
                  frozenRowCount: 1,
                },
              },
            },
          })),
        }),
      }
    );
    const addedIds = (added.replies || [])
      .map((r) => r.addSheet?.properties?.sheetId)
      .filter((id): id is number => typeof id === 'number');
    if (addedIds.length > 0) {
      await formatHeadersForNewSheets(accessToken, spreadsheetId, addedIds);
    }
  }

  // Clear target tabs first in one batchClear call so deleted rows are removed from Sheets too
  const clearRanges = schemas.map((s) => quoteSheetTab(s.tableName));
  await googleApiJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ ranges: clearRanges }),
    }
  );

  // Batch write values in chunks of 10 tabs per call
  let totalRowsWritten = 0;
  const CHUNK_SIZE = 10;
  for (let i = 0; i < schemas.length; i += CHUNK_SIZE) {
    const chunk = schemas.slice(i, i + CHUNK_SIZE);
    const dataPayload = chunk.map((schema) => {
      const matrix = readTableMatrix(schema);
      totalRowsWritten += Math.max(0, matrix.length - 1);
      return {
        range: `${quoteSheetTab(schema.tableName)}!A1`,
        majorDimension: 'ROWS',
        values: matrix,
      };
    });

    await googleApiJson(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: dataPayload,
        }),
      }
    );
  }

  for (const s of schemas) dirtyTables.delete(s.tableName);
  const nowIso = new Date().toISOString();
  saveSettingValue('google_spreadsheet_id', spreadsheetId);
  if (spreadsheetUrl) saveSettingValue('google_spreadsheet_url', spreadsheetUrl);
  saveSettingValue('google_last_synced_at', nowIso);
  saveSettingValue('google_last_sync_direction', 'PUSH_TO_SHEETS');

  return {
    spreadsheetId,
    spreadsheetUrl,
    tablesSynced: schemas.map((s) => s.tableName),
    totalRowsWritten,
    syncedAt: nowIso,
  };
}

export async function previewSheetTableFromGoogle(accessToken: string, tableName: string) {
  const schema = SCHEMA_BY_NAME.get(tableName);
  if (!schema) throw new Error(`Unknown table: ${tableName}`);

  const disc = await discoverSpreadsheetInDrive(accessToken);
  if (!disc.found || !disc.spreadsheetId) {
    throw new Error('Google Sheets database has not been created yet.');
  }
  if (!disc.existingTabs.includes(schema.tableName)) {
    return { tableName: schema.tableName, columns: schema.columns, rows: [] as Record<string, unknown>[] };
  }

  const range = `${quoteSheetTab(schema.tableName)}!1:500`;
  const resp = await googleApiJson<{ values?: unknown[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(disc.spreadsheetId)}/values/${encodeURIComponent(range)}?valueRenderOption=UNFORMATTED_VALUE`,
    accessToken
  );

  const values = resp.values || [];
  if (values.length === 0) {
    return { tableName: schema.tableName, columns: schema.columns, rows: [] as Record<string, unknown>[] };
  }

  const headers = values[0].map((h) => String(h || ''));
  const rows = values.slice(1).map((rawRow) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = rawRow[idx] ?? '';
    });
    return obj;
  });

  return { tableName: schema.tableName, columns: headers, rows };
}

function coerceSheetCell(
  raw: unknown,
  col: string,
  schema: SheetTableSchema
): string | number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (schema.intColumns?.includes(col)) {
    const n = Number(raw);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  }
  if (schema.numColumns?.includes(col)) {
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }
  return String(raw);
}

export async function pullDatabaseFromGoogleSheets(accessToken: string) {
  const disc = await discoverSpreadsheetInDrive(accessToken);
  if (!disc.found || !disc.spreadsheetId) {
    throw new Error('Google Sheets database was not found in Drive. Create it first.');
  }

  const spreadsheetId = validateSpreadsheetId(disc.spreadsheetId);
  const availableSchemas = SHEET_TABLE_SCHEMAS.filter((s) => disc.existingTabs.includes(s.tableName));
  if (availableSchemas.length === 0) {
    throw new Error('No recognized table tabs found inside the Google Spreadsheet.');
  }

  // Fetch all table sheets in chunks of 10 via values:batchGet
  const parsedTables = new Map<string, { schema: SheetTableSchema; records: Array<Record<string, string | number | null>> }>();
  const CHUNK_SIZE = 10;
  for (let i = 0; i < availableSchemas.length; i += CHUNK_SIZE) {
    const chunk = availableSchemas.slice(i, i + CHUNK_SIZE);
    const params = chunk.map((s) => `ranges=${encodeURIComponent(quoteSheetTab(s.tableName))}`).join('&');
    const batchData = await googleApiJson<{
      valueRanges?: Array<{ range: string; values?: unknown[][] }>;
    }>(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${params}&valueRenderOption=UNFORMATTED_VALUE`,
      accessToken
    );

    const ranges = batchData.valueRanges || [];
    chunk.forEach((schema, idx) => {
      const vr = ranges[idx];
      const matrix = vr?.values || [];
      if (matrix.length <= 1) {
        parsedTables.set(schema.tableName, { schema, records: [] });
        return;
      }
      const headers = matrix[0].map((h) => String(h || '').trim());
      const records: Array<Record<string, string | number | null>> = [];
      for (const rowArr of matrix.slice(1)) {
        if (!Array.isArray(rowArr) || rowArr.every((v) => v === '' || v === null || v === undefined)) {
          continue;
        }
        const rec: Record<string, string | number | null> = {};
        let hasValidColumn = false;
        for (const col of schema.columns) {
          const hIdx = headers.indexOf(col);
          if (hIdx >= 0) {
            rec[col] = coerceSheetCell(rowArr[hIdx], col, schema);
            hasValidColumn = true;
          }
        }
        if (hasValidColumn) records.push(rec);
      }
      parsedTables.set(schema.tableName, { schema, records });
    });
  }

  let totalRowsLoaded = 0;
  const tablesLoaded: string[] = [];

  // Temporarily disable FK checks during bulk transaction restore
  db.pragma('foreign_keys = OFF');
  try {
    const restoreTx = db.transaction(() => {
      for (const { schema, records } of parsedTables.values()) {
        // Never blindly clear tables with zero rows if it's critical reference data unless spreadsheet explicitly exists
        if (schema.tableName === 'users') {
          // Preserve existing local password_hash safely while updating profile metadata
          for (const rec of records) {
            if (!rec.username) continue;
            const existing = db.prepare(`SELECT id FROM users WHERE username = ?`).get(rec.username) as { id: number } | undefined;
            if (existing) {
              db.prepare(`
                UPDATE users SET full_name = COALESCE(?, full_name), email = ?, phone = ?, is_active = COALESCE(?, is_active)
                WHERE id = ?
              `).run(rec.full_name, rec.email, rec.phone, rec.is_active, existing.id);
            } else {
              db.prepare(`
                INSERT OR IGNORE INTO users (id, username, full_name, email, phone, role_id, is_main_admin, read_only, is_active, student_id, created_at)
                VALUES (?, ?, ?, ?, ?, COALESCE(?, 2), COALESCE(?, 0), COALESCE(?, 1), COALESCE(?, 1), ?, COALESCE(?, datetime('now')))
              `).run(
                rec.id, rec.username, rec.full_name, rec.email, rec.phone,
                rec.role_id, rec.is_main_admin, rec.read_only, rec.is_active, rec.student_id, rec.created_at
              );
            }
            totalRowsLoaded++;
          }
          tablesLoaded.push(schema.tableName);
          continue;
        }

        if (schema.tableName === 'application_settings') {
          db.prepare(`DELETE FROM application_settings WHERE is_secret = 0 AND key NOT LIKE 'google_%'`).run();
          const upsert = db.prepare(`
            INSERT INTO application_settings (key, value, is_secret, updated_at)
            VALUES (?, ?, 0, COALESCE(?, datetime('now')))
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
          `);
          for (const rec of records) {
            if (!rec.key || String(rec.key).startsWith('google_')) continue;
            upsert.run(String(rec.key), String(rec.value ?? ''), rec.updated_at);
            totalRowsLoaded++;
          }
          tablesLoaded.push(schema.tableName);
          continue;
        }

        // Standard operational/reference table replacement
        db.prepare(`DELETE FROM ${schema.tableName}`).run();
        if (records.length > 0) {
          const cols = getLiveTableColumns(schema.tableName, schema.columns);
          if (cols.length > 0) {
            const placeholders = cols.map(() => '?').join(', ');
            const insertStmt = db.prepare(
              `INSERT OR REPLACE INTO ${schema.tableName} (${cols.join(', ')}) VALUES (${placeholders})`
            );
            for (const rec of records) {
              insertStmt.run(...cols.map((c) => rec[c] ?? null));
              totalRowsLoaded++;
            }
          }
        }
        tablesLoaded.push(schema.tableName);
      }
    });
    restoreTx();
  } finally {
    db.pragma('foreign_keys = ON');
  }

  dirtyTables.clear();
  const nowIso = new Date().toISOString();
  saveSettingValue('google_spreadsheet_id', spreadsheetId);
  if (disc.spreadsheetUrl) saveSettingValue('google_spreadsheet_url', disc.spreadsheetUrl);
  saveSettingValue('google_last_synced_at', nowIso);
  saveSettingValue('google_last_sync_direction', 'PULL_FROM_SHEETS');

  return {
    spreadsheetId,
    spreadsheetUrl: disc.spreadsheetUrl,
    tablesLoaded,
    totalRowsLoaded,
    syncedAt: nowIso,
  };
}
