export type NavModule =
  | 'dashboard'
  | 'journeys'
  | 'students'
  | 'tickets'
  | 'coaches'
  | 'live-train'
  | 'rnc-dto-trains'
  | 'khatabook'
  | 'group-expenses'
  | 'reports'
  | 'notifications'
  | 'google-sheets'
  | 'users'
  | 'settings'
  | 'archived';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  role_id: number;
  role_slug: string;
  role_name: string;
  is_main_admin: boolean;
  read_only: boolean;
  permissions: string[];
}

export interface MetaPayload {
  courses: Array<{ id: number; code: string; name: string }>;
  classes: Array<{ id: number; course_id: number; course_code: string; name: string; sort_order: number }>;
  states: Array<{ id: number; name: string }>;
  districts: Array<{ id: number; state_id: number; name: string }>;
  blocks: Array<{ id: number; district_id: number; name: string }>;
  villages: Array<{ id: number; block_id: number; name: string; post_office: string | null; pin_code: string | null }>;
  expenseCategories: Array<{ id: number; name: string; is_system: number }>;
  roles: Array<{ id: number; name: string; slug: string; description: string }>;
  permissions: Array<{ id: number; code: string; module: string; label: string }>;
}

export interface StudentSummary {
  id: number;
  student_uid: string;
  admission_no: string | null;
  full_name: string;
  father_name: string | null;
  phone: string | null;
  whatsapp: string | null;
  photo_path: string | null;
  status: 'Active' | 'Inactive' | 'Archived';
  opening_balance: number;
  registration_date: string;
  course_code: string | null;
  class_name: string | null;
  state_name: string | null;
  district_name: string | null;
  block_name: string | null;
  village_name: string | null;
  pin_code: string | null;
  total_received: number;
  cash_received: number;
  online_received: number;
  personal_expenses: number;
  group_expenses: number;
  total_expenses: number;
  total_refunds: number;
  balance: number;
  pending_amount: number;
  last_payment_date: string | null;
}

export interface Journey {
  id: number;
  journey_code: string;
  name: string;
  description: string | null;
  start_date: string;
  end_date: string;
  duration_days: number;
  departure_station: string;
  destination_station: string;
  train_number: string | null;
  train_name: string | null;
  manager_name: string | null;
  status: string;
  grace_end_date: string | null;
  archived_at: string | null;
  notes: string | null;
  total_students: number;
  ticketed_students: number;
  confirmed_seats: number;
  total_coaches: number;
  total_collected: number;
  total_expenses: number;
  total_refunds: number;
}

export interface TicketPassenger {
  id: number;
  ticket_id: number;
  journey_id: number;
  student_id: number | null;
  passenger_name: string;
  coach: string | null;
  seat_number: number | null;
  berth_type: string | null;
  booking_status: 'Confirmed' | 'RAC' | 'Waiting List' | 'Cancelled' | 'Not Booked';
  fare: number;
  pnr: string;
  train_number: string;
  train_name: string | null;
  journey_date: string;
  boarding_station: string;
  destination_station: string;
  document_path: string | null;
  booking_date: string | null;
  student_uid: string | null;
  student_name: string | null;
  photo_path: string | null;
  course_code: string | null;
  class_name: string | null;
  district_name: string | null;
  village_name: string | null;
  journey_name: string;
}

export interface Transaction {
  id: number;
  tx_code: string;
  journey_id: number | null;
  student_id: number | null;
  tx_type: 'INCOME' | 'EXPENSE' | 'REFUND' | 'ADJUSTMENT';
  category_id: number | null;
  category_name: string | null;
  title: string;
  amount: number;
  payment_method: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER_ONLINE';
  reference_no: string | null;
  tx_date: string;
  tx_time: string;
  paid_by: string | null;
  paid_to: string | null;
  description: string | null;
  receipt_path: string | null;
  group_expense_id: number | null;
  student_uid: string | null;
  student_name: string | null;
  journey_name: string | null;
  recorded_by_name: string | null;
}
