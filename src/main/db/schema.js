'use strict';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'staff')) DEFAULT 'staff',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  break_minutes INTEGER NOT NULL DEFAULT 60,
  grace_minutes INTEGER NOT NULL DEFAULT 10,
  is_overnight INTEGER NOT NULL DEFAULT 0,
  weekly_off_days TEXT NOT NULL DEFAULT '[0]',
  standard_hours REAL,
  allowance_per_day REAL NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS designations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS boarding_places (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  emp_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  device_user_id TEXT UNIQUE,
  full_name TEXT NOT NULL,
  gender TEXT DEFAULT '',
  dob TEXT DEFAULT '',
  employment_type TEXT NOT NULL DEFAULT 'Permanent',
  department TEXT NOT NULL DEFAULT 'General',
  designation TEXT NOT NULL DEFAULT 'Staff',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  boarding_place TEXT DEFAULT '',
  bus_no TEXT DEFAULT '',
  emergency_contact_name TEXT DEFAULT '',
  emergency_contact_phone TEXT DEFAULT '',
  joining_date TEXT NOT NULL,
  exit_date TEXT DEFAULT '',
  exit_reason TEXT DEFAULT '',
  salary_date INTEGER,
  shift_id INTEGER REFERENCES shifts(id) ON DELETE SET NULL,
  salary_type TEXT NOT NULL CHECK (salary_type IN ('monthly', 'hourly')) DEFAULT 'monthly',
  salary_rate REAL NOT NULL DEFAULT 0,
  bank_name TEXT DEFAULT '',
  account_number TEXT DEFAULT '',
  ifsc_code TEXT DEFAULT '',
  uan_number TEXT DEFAULT '',
  esic_number TEXT DEFAULT '',
  pan_number TEXT DEFAULT '',
  aadhaar_last4 TEXT DEFAULT '',
  pf_applicable INTEGER NOT NULL DEFAULT 1,
  esi_applicable INTEGER NOT NULL DEFAULT 1,
  pt_applicable INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS employee_shift_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  shift_id INTEGER REFERENCES shifts(id) ON DELETE SET NULL,
  shift_name TEXT NOT NULL,
  shift_timings TEXT DEFAULT '',
  effective_from TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual_edit' CHECK (source IN ('initial', 'manual_edit', 'bulk_assign')),
  notes TEXT DEFAULT '',
  changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  changed_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_emp_shift_history_emp
  ON employee_shift_history(employee_id, changed_at DESC);

CREATE TABLE IF NOT EXISTS raw_punches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_user_id TEXT NOT NULL,
  employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  punch_time TEXT NOT NULL,
  punch_type TEXT NOT NULL DEFAULT 'AUTO' CHECK (punch_type IN ('AUTO', 'IN', 'OUT', 'BREAK_OUT', 'BREAK_IN')),
  source TEXT NOT NULL DEFAULT 'device' CHECK (source IN ('device', 'usb_import', 'manual', 'mock')),
  device_ip TEXT DEFAULT '',
  raw_line TEXT DEFAULT '',
  is_deleted INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_raw_punches_unique
  ON raw_punches(device_user_id, punch_time)
  WHERE is_deleted = 0;

CREATE INDEX IF NOT EXISTS idx_raw_punches_emp_time
  ON raw_punches(employee_id, punch_time);

CREATE INDEX IF NOT EXISTS idx_raw_punches_time
  ON raw_punches(punch_time);

CREATE TABLE IF NOT EXISTS attendance_days (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  work_date TEXT NOT NULL,
  shift_id INTEGER REFERENCES shifts(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN (
    'present', 'absent', 'late', 'holiday', 'paid_leave',
    'unpaid_leave', 'weekly_off', 'missing_punch', 'future'
  )),
  first_in TEXT,
  last_out TEXT,
  pairs_json TEXT NOT NULL DEFAULT '[]',
  raw_worked_minutes INTEGER NOT NULL DEFAULT 0,
  break_deducted_minutes INTEGER NOT NULL DEFAULT 0,
  worked_minutes INTEGER NOT NULL DEFAULT 0,
  regular_minutes INTEGER NOT NULL DEFAULT 0,
  overtime_minutes INTEGER NOT NULL DEFAULT 0,
  late_minutes INTEGER NOT NULL DEFAULT 0,
  missing_punch_flag INTEGER NOT NULL DEFAULT 0,
  manual_override_flag INTEGER NOT NULL DEFAULT 0,
  is_currently_inside INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  computed_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  UNIQUE(employee_id, work_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_days_date
  ON attendance_days(work_date);

CREATE TABLE IF NOT EXISTS attendance_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  work_date TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('add_punch', 'edit_punch', 'delete_punch', 'mark_status')),
  before_json TEXT,
  after_json TEXT,
  reason TEXT NOT NULL,
  performed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  performed_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_audit_emp_date
  ON attendance_audit_log(employee_id, work_date);

CREATE TABLE IF NOT EXISTS holidays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  holiday_date TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_paid INTEGER NOT NULL DEFAULT 1,
  description TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS leaves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('paid', 'unpaid', 'sick', 'casual', 'comp_off')),
  reason TEXT DEFAULT '',
  approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_leaves_emp_dates
  ON leaves(employee_id, start_date, end_date);

CREATE TABLE IF NOT EXISTS gate_passes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  pass_date TEXT NOT NULL,
  out_time TEXT NOT NULL,
  in_time TEXT DEFAULT '',
  pass_type TEXT NOT NULL CHECK (pass_type IN ('official', 'personal', 'medical')) DEFAULT 'official',
  minutes INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_gate_passes_date
  ON gate_passes(pass_date, employee_id);

CREATE TABLE IF NOT EXISTS payroll_adjustments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  payroll_month TEXT NOT NULL,
  adj_type TEXT NOT NULL CHECK (adj_type IN ('advance', 'addition', 'deduction')),
  title TEXT NOT NULL,
  amount REAL NOT NULL CHECK (amount >= 0),
  notes TEXT DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_payroll_adj_month_emp
  ON payroll_adjustments(payroll_month, employee_id);

CREATE TABLE IF NOT EXISTS payroll_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payroll_month TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('draft', 'locked')) DEFAULT 'draft',
  rules_snapshot_json TEXT NOT NULL DEFAULT '{}',
  total_employees INTEGER NOT NULL DEFAULT 0,
  held_count INTEGER NOT NULL DEFAULT 0,
  total_gross REAL NOT NULL DEFAULT 0,
  total_deductions REAL NOT NULL DEFAULT 0,
  total_pf_employee REAL NOT NULL DEFAULT 0,
  total_pf_employer REAL NOT NULL DEFAULT 0,
  total_esi_employee REAL NOT NULL DEFAULT 0,
  total_esi_employer REAL NOT NULL DEFAULT 0,
  total_pt REAL NOT NULL DEFAULT 0,
  total_net REAL NOT NULL DEFAULT 0,
  locked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  locked_at TEXT,
  generated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS payroll_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payroll_run_id INTEGER NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
  payroll_month TEXT NOT NULL,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  emp_snapshot_json TEXT NOT NULL DEFAULT '{}',
  working_days_in_month INTEGER NOT NULL DEFAULT 0,
  present_days INTEGER NOT NULL DEFAULT 0,
  absent_days INTEGER NOT NULL DEFAULT 0,
  late_days INTEGER NOT NULL DEFAULT 0,
  paid_holiday_days INTEGER NOT NULL DEFAULT 0,
  paid_leave_days INTEGER NOT NULL DEFAULT 0,
  unpaid_leave_days INTEGER NOT NULL DEFAULT 0,
  weekly_off_days INTEGER NOT NULL DEFAULT 0,
  missing_punch_days INTEGER NOT NULL DEFAULT 0,
  held_for_review INTEGER NOT NULL DEFAULT 0,
  standard_daily_hours REAL NOT NULL DEFAULT 8,
  hourly_rate REAL NOT NULL DEFAULT 0,
  regular_hours REAL NOT NULL DEFAULT 0,
  overtime_hours REAL NOT NULL DEFAULT 0,
  paid_leave_holiday_hours REAL NOT NULL DEFAULT 0,
  payable_hours REAL NOT NULL DEFAULT 0,
  regular_pay REAL NOT NULL DEFAULT 0,
  basic_pay REAL NOT NULL DEFAULT 0,
  hra_allowance_pay REAL NOT NULL DEFAULT 0,
  overtime_pay REAL NOT NULL DEFAULT 0,
  paid_leave_holiday_pay REAL NOT NULL DEFAULT 0,
  shift_allowance_days INTEGER NOT NULL DEFAULT 0,
  shift_allowance_pay REAL NOT NULL DEFAULT 0,
  attendance_bonus REAL NOT NULL DEFAULT 0,
  additions_total REAL NOT NULL DEFAULT 0,
  advances_total REAL NOT NULL DEFAULT 0,
  pf_employee REAL NOT NULL DEFAULT 0,
  pf_employer REAL NOT NULL DEFAULT 0,
  esi_employee REAL NOT NULL DEFAULT 0,
  esi_employer REAL NOT NULL DEFAULT 0,
  pt_amount REAL NOT NULL DEFAULT 0,
  deductions_total REAL NOT NULL DEFAULT 0,
  gross_pay REAL NOT NULL DEFAULT 0,
  net_pay REAL NOT NULL DEFAULT 0,
  daily_breakdown_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT DEFAULT '',
  UNIQUE(payroll_run_id, employee_id)
);

CREATE TABLE IF NOT EXISTS device_sync_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sync_type TEXT NOT NULL CHECK (sync_type IN ('manual', 'auto', 'usb_import', 'mock', 'test')),
  status TEXT NOT NULL CHECK (status IN ('success', 'error')),
  total_read INTEGER NOT NULL DEFAULT 0,
  inserted_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  unmapped_count INTEGER NOT NULL DEFAULT 0,
  message TEXT DEFAULT '',
  performed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  started_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  finished_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS inventory_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS inventory_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Raw Material',
  unit TEXT NOT NULL DEFAULT 'Pcs',
  current_stock REAL NOT NULL DEFAULT 0,
  min_stock REAL NOT NULL DEFAULT 0,
  unit_price REAL NOT NULL DEFAULT 0,
  location TEXT DEFAULT '',
  supplier TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES inventory_products(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('IN', 'OUT', 'ADJUST')),
  quantity REAL NOT NULL,
  before_stock REAL NOT NULL,
  after_stock REAL NOT NULL,
  unit_price REAL NOT NULL DEFAULT 0,
  reference_no TEXT DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  movement_date TEXT NOT NULL,
  performed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_inv_movements_prod_date
  ON inventory_movements(product_id, movement_date DESC, id DESC);
`;

const DEFAULT_SETTINGS = {
  company_name: 'SURYA CODE',
  company_website: 'suryacode.com',
  company_email: 'suryacode26@gmail.com',
  company_phone: '',
  company_address: 'India',
  currency_symbol: '₹',
  currency_code: 'INR',

  // Salary rules (all editable in Settings)
  standard_daily_hours: '8',
  overtime_multiplier: '1.5',
  deduct_fixed_break_if_not_punched: '1',
  break_detection_min_gap_minutes: '15',
  late_penalty_enabled: '0',
  late_penalty_per_minute: '0',
  hold_missing_punch_days: '1',
  working_days_mode: 'calendar_minus_weekly_off', // or 'fixed'
  fixed_working_days_per_month: '26',
  min_duplicate_punch_seconds: '60',

  // Manufacturing & Indian Statutory Compliance (all editable in Settings)
  basic_salary_percent: '50',
  pf_enabled: '0',
  pf_employee_percent: '12',
  pf_employer_percent: '12',
  pf_wage_ceiling: '15000',
  esi_enabled: '0',
  esi_employee_percent: '0.75',
  esi_employer_percent: '3.25',
  esi_wage_ceiling: '21000',
  pt_enabled: '0',
  pt_min_gross: '15000',
  pt_amount: '200',
  attendance_bonus_enabled: '0',
  attendance_bonus_amount: '1000',

  // eSSL device settings
  device_model: 'eSSL / ZKTeco TCP 4370',
  device_ip: '192.168.1.201',
  device_port: '4370',
  device_comm_key: '0',
  device_protocol: 'tcp',
  device_timeout_ms: '10000',
  device_inport: '4000',
  device_mock_mode: '1',
  auto_sync_enabled: '0',
  auto_sync_interval_min: '5',
  last_sync_at: ''
};

const DEFAULT_SHIFTS = [
  {
    name: 'General Shift',
    start_time: '09:00',
    end_time: '18:00',
    break_minutes: 60,
    grace_minutes: 10,
    is_overnight: 0,
    weekly_off_days: '[0]',
    standard_hours: 8,
    allowance_per_day: 0
  },
  {
    name: 'Night Shift',
    start_time: '22:00',
    end_time: '07:00',
    break_minutes: 60,
    grace_minutes: 15,
    is_overnight: 1,
    weekly_off_days: '[0]',
    standard_hours: 8,
    allowance_per_day: 100
  }
];

module.exports = {
  SCHEMA_SQL,
  DEFAULT_SETTINGS,
  DEFAULT_SHIFTS
};
