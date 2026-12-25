'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { SCHEMA_SQL, DEFAULT_SETTINGS, DEFAULT_SHIFTS } = require('./schema');
const { hashPassword } = require('../security/auth');

class DatabaseManager {
  constructor(dbPath) {
    this.dbPath = dbPath;
    this.db = null;
  }

  init() {
    const dir = path.dirname(this.dbPath);
    fs.mkdirSync(dir, { recursive: true });

    this.db = new Database(this.dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('busy_timeout = 5000');

    this.db.exec(SCHEMA_SQL);
    this.runMigrations();
    this.seedDefaults();
    return this.db;
  }

  runMigrations() {
    const addColIfMissing = (table, col, ddl) => {
      const cols = this.db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
      if (!cols.includes(col)) {
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
      }
    };

    // Shifts upgrades
    addColIfMissing('shifts', 'allowance_per_day', 'allowance_per_day REAL NOT NULL DEFAULT 0');

    // Employees manufacturing HR & statutory upgrades
    addColIfMissing('employees', 'gender', "gender TEXT DEFAULT ''");
    addColIfMissing('employees', 'dob', "dob TEXT DEFAULT ''");
    addColIfMissing('employees', 'employment_type', "employment_type TEXT NOT NULL DEFAULT 'Permanent'");
    addColIfMissing('employees', 'address', "address TEXT DEFAULT ''");
    addColIfMissing('employees', 'boarding_place', "boarding_place TEXT DEFAULT ''");
    addColIfMissing('employees', 'bus_no', "bus_no TEXT DEFAULT ''");
    addColIfMissing('employees', 'emergency_contact_name', "emergency_contact_name TEXT DEFAULT ''");
    addColIfMissing('employees', 'emergency_contact_phone', "emergency_contact_phone TEXT DEFAULT ''");
    addColIfMissing('employees', 'exit_date', "exit_date TEXT DEFAULT ''");
    addColIfMissing('employees', 'exit_reason', "exit_reason TEXT DEFAULT ''");
    addColIfMissing('employees', 'salary_date', 'salary_date INTEGER');
    addColIfMissing('employees', 'bank_name', "bank_name TEXT DEFAULT ''");
    addColIfMissing('employees', 'account_number', "account_number TEXT DEFAULT ''");
    addColIfMissing('employees', 'ifsc_code', "ifsc_code TEXT DEFAULT ''");
    addColIfMissing('employees', 'uan_number', "uan_number TEXT DEFAULT ''");
    addColIfMissing('employees', 'esic_number', "esic_number TEXT DEFAULT ''");
    addColIfMissing('employees', 'pan_number', "pan_number TEXT DEFAULT ''");
    addColIfMissing('employees', 'aadhaar_last4', "aadhaar_last4 TEXT DEFAULT ''");
    addColIfMissing('employees', 'pf_applicable', 'pf_applicable INTEGER NOT NULL DEFAULT 1');
    addColIfMissing('employees', 'esi_applicable', 'esi_applicable INTEGER NOT NULL DEFAULT 1');
    addColIfMissing('employees', 'pt_applicable', 'pt_applicable INTEGER NOT NULL DEFAULT 1');

    // Payroll runs statutory totals
    addColIfMissing('payroll_runs', 'total_pf_employee', 'total_pf_employee REAL NOT NULL DEFAULT 0');
    addColIfMissing('payroll_runs', 'total_pf_employer', 'total_pf_employer REAL NOT NULL DEFAULT 0');
    addColIfMissing('payroll_runs', 'total_esi_employee', 'total_esi_employee REAL NOT NULL DEFAULT 0');
    addColIfMissing('payroll_runs', 'total_esi_employer', 'total_esi_employer REAL NOT NULL DEFAULT 0');
    addColIfMissing('payroll_runs', 'total_pt', 'total_pt REAL NOT NULL DEFAULT 0');

    // Payroll items breakdown columns
    addColIfMissing('payroll_items', 'basic_pay', 'basic_pay REAL NOT NULL DEFAULT 0');
    addColIfMissing('payroll_items', 'hra_allowance_pay', 'hra_allowance_pay REAL NOT NULL DEFAULT 0');
    addColIfMissing('payroll_items', 'shift_allowance_days', 'shift_allowance_days INTEGER NOT NULL DEFAULT 0');
    addColIfMissing('payroll_items', 'shift_allowance_pay', 'shift_allowance_pay REAL NOT NULL DEFAULT 0');
    addColIfMissing('payroll_items', 'attendance_bonus', 'attendance_bonus REAL NOT NULL DEFAULT 0');
    addColIfMissing('payroll_items', 'pf_employee', 'pf_employee REAL NOT NULL DEFAULT 0');
    addColIfMissing('payroll_items', 'pf_employer', 'pf_employer REAL NOT NULL DEFAULT 0');
    addColIfMissing('payroll_items', 'esi_employee', 'esi_employee REAL NOT NULL DEFAULT 0');
    addColIfMissing('payroll_items', 'esi_employer', 'esi_employer REAL NOT NULL DEFAULT 0');
    addColIfMissing('payroll_items', 'pt_amount', 'pt_amount REAL NOT NULL DEFAULT 0');

    // Migrate old leaves CHECK constraint to allow sick, casual, comp_off
    const leavesSql = this.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='leaves'").get();
    if (leavesSql && leavesSql.sql && !leavesSql.sql.includes('comp_off')) {
      this.db.pragma('foreign_keys = OFF');
      const migrateLeaves = this.db.transaction(() => {
        this.db.exec(`
          CREATE TABLE leaves_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
            start_date TEXT NOT NULL,
            end_date TEXT NOT NULL,
            leave_type TEXT NOT NULL CHECK (leave_type IN ('paid', 'unpaid', 'sick', 'casual', 'comp_off')),
            reason TEXT DEFAULT '',
            approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
          );
          INSERT INTO leaves_new (id, employee_id, start_date, end_date, leave_type, reason, approved_by, created_at)
          SELECT id, employee_id, start_date, end_date, leave_type, reason, approved_by, created_at FROM leaves;
          DROP TABLE leaves;
          ALTER TABLE leaves_new RENAME TO leaves;
          CREATE INDEX IF NOT EXISTS idx_leaves_emp_dates ON leaves(employee_id, start_date, end_date);
        `);
      });
      migrateLeaves();
      this.db.pragma('foreign_keys = ON');
    }
  }

  getDb() {
    if (!this.db) {
      throw new Error('Database not initialized.');
    }
    return this.db;
  }

  seedDefaults() {
    const insertSetting = this.db.prepare(
      'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
    );
    const seedSettingsTx = this.db.transaction(() => {
      for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        insertSetting.run(key, String(value));
      }
    });
    seedSettingsTx();

    const userCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
    if (userCount === 0) {
      const insertUser = this.db.prepare(`
        INSERT INTO users (username, full_name, password_hash, role, is_active)
        VALUES (?, ?, ?, ?, 1)
      `);
      insertUser.run('admin', 'SURYA CODE Administrator', hashPassword('admin123'), 'admin');
      insertUser.run('staff', 'HR / Attendance Staff', hashPassword('staff123'), 'staff');
    }

    const shiftCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM shifts').get().cnt;
    if (shiftCount === 0) {
      const insertShift = this.db.prepare(`
        INSERT INTO shifts (name, start_time, end_time, break_minutes, grace_minutes, is_overnight, weekly_off_days, standard_hours, allowance_per_day, is_active)
        VALUES (@name, @start_time, @end_time, @break_minutes, @grace_minutes, @is_overnight, @weekly_off_days, @standard_hours, @allowance_per_day, 1)
      `);
      const seedShiftsTx = this.db.transaction(() => {
        for (const shift of DEFAULT_SHIFTS) {
          insertShift.run(shift);
        }
      });
      seedShiftsTx();
    }

    // Seed departments & designations from defaults and any existing employee rows
    const insertDept = this.db.prepare('INSERT OR IGNORE INTO departments (name) VALUES (?)');
    const insertDesig = this.db.prepare('INSERT OR IGNORE INTO designations (name) VALUES (?)');
    const seedMastersTx = this.db.transaction(() => {
      const deptCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM departments').get().cnt;
      if (deptCount === 0) {
        for (const d of ['General', 'Engineering', 'Operations', 'Production', 'Support', 'HR', 'Accounts', 'Sales']) {
          insertDept.run(d);
        }
      }
      const desigCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM designations').get().cnt;
      if (desigCount === 0) {
        for (const g of ['Staff', 'Senior Developer', 'Operations Executive', 'Technician', 'Night Support Engineer', 'Manager', 'Accountant', 'HR Executive']) {
          insertDesig.run(g);
        }
      }
      const existingDepts = this.db.prepare("SELECT DISTINCT department FROM employees WHERE department IS NOT NULL AND department <> ''").all();
      for (const r of existingDepts) insertDept.run(r.department);
      const existingDesigs = this.db.prepare("SELECT DISTINCT designation FROM employees WHERE designation IS NOT NULL AND designation <> ''").all();
      for (const r of existingDesigs) insertDesig.run(r.designation);

      const insertBp = this.db.prepare('INSERT OR IGNORE INTO boarding_places (name) VALUES (?)');
      const existingBps = this.db.prepare("SELECT DISTINCT TRIM(boarding_place) AS name FROM employees WHERE boarding_place IS NOT NULL AND TRIM(boarding_place) <> ''").all();
      for (const r of existingBps) insertBp.run(r.name);

      // Backfill initial shift history for existing employees without history rows
      const empsWithoutHist = this.db.prepare(`
        SELECT e.id, e.shift_id, e.joining_date, s.name AS shift_name, s.start_time, s.end_time
        FROM employees e
        LEFT JOIN shifts s ON s.id = e.shift_id
        WHERE e.shift_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM employee_shift_history h WHERE h.employee_id = e.id)
      `).all();
      const insertHist = this.db.prepare(`
        INSERT INTO employee_shift_history (employee_id, shift_id, shift_name, shift_timings, effective_from, source, notes)
        VALUES (?, ?, ?, ?, ?, 'initial', 'Initial shift assignment')
      `);
      for (const emp of empsWithoutHist) {
        insertHist.run(
          emp.id,
          emp.shift_id,
          emp.shift_name || 'Shift',
          emp.start_time && emp.end_time ? `${emp.start_time}–${emp.end_time}` : '',
          emp.joining_date || new Date().toISOString().slice(0, 10)
        );
      }

      // Backfill sample boarding places & bus numbers on EMP001–EMP030 if blank (for existing DBs)
      const demoRoutes = [
        ['Guindy', 'Bus 1'], ['Velachery', 'Bus 1'], ['Tambaram', 'Bus 2'], ['Chromepet', 'Bus 2'],
        ['Porur', 'Bus 3'], ['Avadi', 'Bus 3'], ['Ambattur', 'Bus 4'], ['Anna Nagar', 'Bus 4'],
        ['Perambur', 'Bus 5'], ['Own Transport', '']
      ];
      const empsMissingBp = this.db.prepare(
        "SELECT id, emp_code FROM employees WHERE COALESCE(TRIM(boarding_place), '') = '' AND emp_code GLOB 'EMP0[0-3][0-9]' ORDER BY emp_code ASC"
      ).all();
      const updBp = this.db.prepare('UPDATE employees SET boarding_place = ?, bus_no = ? WHERE id = ?');
      for (const emp of empsMissingBp) {
        const num = Math.max(1, parseInt(emp.emp_code.slice(3), 10) || 1);
        const [bp, bus] = demoRoutes[(num - 1) % demoRoutes.length];
        updBp.run(bp, bus, emp.id);
      }

      // Sync boarding_places master table after backfill
      const allBps = this.db.prepare("SELECT DISTINCT TRIM(boarding_place) AS name FROM employees WHERE boarding_place IS NOT NULL AND TRIM(boarding_place) <> ''").all();
      for (const r of allBps) insertBp.run(r.name);

      // Seed inventory_categories master table
      const insertInvCat = this.db.prepare('INSERT OR IGNORE INTO inventory_categories (name) VALUES (?)');
      const invCatCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM inventory_categories').get().cnt;
      if (invCatCount === 0) {
        for (const c of ['Raw Material', 'Finished Goods', 'Spare Parts', 'Consumables', 'Packaging', 'Tools']) {
          insertInvCat.run(c);
        }
      }
      const existingInvCats = this.db.prepare("SELECT DISTINCT TRIM(category) AS name FROM inventory_products WHERE category IS NOT NULL AND TRIM(category) <> ''").all();
      for (const r of existingInvCats) insertInvCat.run(r.name);
    });
    seedMastersTx();
  }

  seedDemoEmployeesIfEmpty() {
    const empCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM employees').get().cnt;
    if (empCount > 0) return { seeded: false, count: 0 };

    const dayShift = this.db.prepare('SELECT id FROM shifts WHERE is_overnight = 0 ORDER BY id LIMIT 1').get();
    const nightShift = this.db.prepare('SELECT id FROM shifts WHERE is_overnight = 1 ORDER BY id LIMIT 1').get();

    const demoEmployees = [
      {
        emp_code: 'EMP001',
        device_user_id: '101',
        full_name: 'Arun Kumar',
        department: 'Engineering',
        designation: 'Senior Developer',
        phone: '9876543210',
        email: 'arun@suryacode.com',
        joining_date: '2025-01-10',
        shift_id: dayShift ? dayShift.id : null,
        salary_type: 'monthly',
        salary_rate: 48000
      },
      {
        emp_code: 'EMP002',
        device_user_id: '102',
        full_name: 'Priya Sharma',
        department: 'Operations',
        designation: 'Operations Executive',
        phone: '9876543211',
        email: 'priya@suryacode.com',
        joining_date: '2025-02-01',
        shift_id: dayShift ? dayShift.id : null,
        salary_type: 'monthly',
        salary_rate: 30000
      },
      {
        emp_code: 'EMP003',
        device_user_id: '103',
        full_name: 'Karthik Raja',
        department: 'Production',
        designation: 'Technician',
        phone: '9876543212',
        email: 'karthik@suryacode.com',
        joining_date: '2025-03-15',
        shift_id: dayShift ? dayShift.id : null,
        salary_type: 'hourly',
        salary_rate: 200
      },
      {
        emp_code: 'EMP004',
        device_user_id: '104',
        full_name: 'Deepak Nair',
        department: 'Support',
        designation: 'Night Support Engineer',
        phone: '9876543213',
        email: 'deepak@suryacode.com',
        joining_date: '2025-04-01',
        shift_id: nightShift ? nightShift.id : (dayShift ? dayShift.id : null),
        salary_type: 'monthly',
        salary_rate: 36000
      }
    ];

    const insert = this.db.prepare(`
      INSERT INTO employees (
        emp_code, device_user_id, full_name, department, designation,
        phone, email, joining_date, shift_id, salary_type, salary_rate, is_active
      ) VALUES (
        @emp_code, @device_user_id, @full_name, @department, @designation,
        @phone, @email, @joining_date, @shift_id, @salary_type, @salary_rate, 1
      )
    `);
    const tx = this.db.transaction(() => {
      for (const emp of demoEmployees) insert.run(emp);
    });
    tx();
    return { seeded: true, count: demoEmployees.length };
  }

  async backupTo(destinationPath) {
    if (!destinationPath) {
      throw new Error('Backup destination path is required.');
    }
    fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
    if (fs.existsSync(destinationPath)) {
      fs.unlinkSync(destinationPath);
    }
    await this.db.backup(destinationPath);
    return { path: destinationPath, size: fs.statSync(destinationPath).size };
  }

  restoreFrom(sourcePath) {
    if (!sourcePath || !fs.existsSync(sourcePath)) {
      throw new Error('Backup file does not exist.');
    }

    // Validate the backup file is a readable SQLite DB with our tables
    const testDb = new Database(sourcePath, { readonly: true });
    try {
      const check = testDb.pragma('quick_check', { simple: true });
      if (check !== 'ok') {
        throw new Error(`Backup integrity check failed: ${check}`);
      }
      const hasUsers = testDb.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='users'"
      ).get();
      if (!hasUsers) {
        throw new Error('Selected file is not a valid SURYA CODE Attendance & Payroll database.');
      }
    } finally {
      testDb.close();
    }

    // Save a safety copy of the current DB before replacing
    const safetyPath = `${this.dbPath}.pre-restore-${Date.now()}.bak`;
    this.db.pragma('wal_checkpoint(TRUNCATE)');
    this.db.close();
    this.db = null;

    try {
      if (fs.existsSync(this.dbPath)) {
        fs.copyFileSync(this.dbPath, safetyPath);
      }
      for (const ext of ['-wal', '-shm']) {
        if (fs.existsSync(this.dbPath + ext)) {
          fs.unlinkSync(this.dbPath + ext);
        }
      }
      fs.copyFileSync(sourcePath, this.dbPath);
      this.init();
      return { restored: true, safetyBackup: safetyPath };
    } catch (err) {
      if (fs.existsSync(safetyPath)) {
        fs.copyFileSync(safetyPath, this.dbPath);
      }
      this.init();
      throw new Error(`Restore failed (rolled back): ${err.message}`);
    }
  }

  close() {
    if (this.db) {
      try {
        this.db.pragma('wal_checkpoint(PASSIVE)');
      } catch (_err) {
        // Ignore checkpoint error during shutdown
      }
      this.db.close();
      this.db = null;
    }
  }
}

module.exports = { DatabaseManager };
