'use strict';

const { addDays, formatDate, getDateRange, parseDateTime } = require('../services/attendance-engine');

/**
 * Deterministic pseudo-random generator so demo data is realistic and repeatable.
 */
function createRng(seed = 20261001) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function timeFromMins(totalMins) {
  const m = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}:00`;
}

const DEMO_EMPLOYEES = [
  ['EMP001', '101', 'Arun Kumar', 'Male', '1992-05-14', 'Permanent', 'Engineering', 'Senior Developer', 'General Shift', 'monthly', 48000, 5, '2024-01-10', 'HDFC', '5010012345001', 'HDFC0001021', '100987650001', '310012340001', 'ABCDE1001F', '4521'],
  ['EMP002', '102', 'Priya Sharma', 'Female', '1995-08-22', 'Permanent', 'Operations', 'Operations Executive', 'General Shift', 'monthly', 30000, 5, '2024-02-01', 'ICICI', '0042012345002', 'ICIC0000042', '100987650002', '310012340002', 'ABCDE1002F', '8812'],
  ['EMP003', '103', 'Karthik Raja', 'Male', '1993-11-03', 'Permanent', 'Production', 'Technician', 'Shift A (Morning)', 'hourly', 200, 7, '2024-03-15', 'SBI', '309812345003', 'SBIN0001234', '100987650003', '310012340003', 'ABCDE1003F', '3349'],
  ['EMP004', '104', 'Deepak Nair', 'Male', '1991-02-19', 'Permanent', 'Support', 'Night Support Engineer', 'Night Shift', 'monthly', 36000, 5, '2024-04-01', 'Axis Bank', '919012345004', 'UTIB0000456', '100987650004', '310012340004', 'ABCDE1004F', '7720'],
  ['EMP005', '105', 'Suresh Babu', 'Male', '1989-07-08', 'Permanent', 'Production', 'Production Supervisor', 'Shift A (Morning)', 'monthly', 34000, 5, '2023-06-12', 'SBI', '309812345005', 'SBIN0001234', '100987650005', '310012340005', 'ABCDE1005F', '1189'],
  ['EMP006', '106', 'Lakshmi Narayanan', 'Male', '1988-09-30', 'Permanent', 'Production', 'CNC Programmer', 'Shift A (Morning)', 'monthly', 32000, 5, '2023-09-01', 'Indian Bank', '650112345006', 'IDIB000C102', '100987650006', '310012340006', 'ABCDE1006F', '2240'],
  ['EMP007', '107', 'Kavitha Murugan', 'Female', '1996-03-11', 'Permanent', 'Quality Control', 'QC Inspector', 'General Shift', 'monthly', 24000, 5, '2024-05-10', 'HDFC', '5010012345007', 'HDFC0001021', '100987650007', '310012340007', 'ABCDE1007F', '9045'],
  ['EMP008', '108', 'Ramesh Krishnan', 'Male', '1994-12-25', 'Contract', 'Production', 'Machine Operator', 'Shift B (Evening)', 'hourly', 135, 7, '2024-07-01', 'Canara Bank', '110012345008', 'CNRB0001102', '100987650008', '310012340008', 'ABCDE1008F', '5531'],
  ['EMP009', '109', 'Anitha Selvam', 'Female', '1997-04-17', 'Permanent', 'Assembly', 'Assembly Technician', 'Shift A (Morning)', 'monthly', 19500, 5, '2024-08-19', 'SBI', '309812345009', 'SBIN0001234', '100987650009', '310012340009', 'ABCDE1009F', '6102'],
  ['EMP010', '110', 'Vijay Anand', 'Male', '1990-10-05', 'Permanent', 'Maintenance', 'Maintenance Engineer', 'General Shift', 'monthly', 38000, 5, '2022-11-14', 'ICICI', '0042012345010', 'ICIC0000042', '100987650010', '310012340010', 'ABCDE1010F', '4892'],
  ['EMP011', '111', 'Manoj Kumar', 'Male', '1996-01-28', 'Contract', 'Production', 'Welder', 'Shift B (Evening)', 'hourly', 145, 7, '2024-10-01', 'SBI', '309812345011', 'SBIN0001234', '', '310012340011', 'ABCDE1011F', '7234'],
  ['EMP012', '112', 'Revathi Subramanian', 'Female', '1993-06-14', 'Staff', 'Accounts', 'Accountant', 'General Shift', 'monthly', 31000, 5, '2023-04-03', 'HDFC', '5010012345012', 'HDFC0001021', '100987650012', '', 'ABCDE1012F', '3910'],
  ['EMP013', '113', 'Saravanan P', 'Male', '1992-03-09', 'Permanent', 'Warehouse', 'Store Keeper', 'General Shift', 'monthly', 22500, 5, '2023-08-21', 'Indian Bank', '650112345013', 'IDIB000C102', '100987650013', '310012340013', 'ABCDE1013F', '1678'],
  ['EMP014', '114', 'Divya Bharathi', 'Female', '1998-09-12', 'Trainee', 'Quality Control', 'QC Trainee', 'General Shift', 'monthly', 14000, 7, '2025-06-01', 'Canara Bank', '110012345014', 'CNRB0001102', '', '310012340014', 'ABCDE1014F', '8450'],
  ['EMP015', '115', 'Prakash Raj', 'Male', '1987-12-01', 'Permanent', 'Maintenance', 'Senior Electrician', 'Night Shift', 'monthly', 29000, 5, '2022-02-15', 'SBI', '309812345015', 'SBIN0001234', '100987650015', '310012340015', 'ABCDE1015F', '2098'],
  ['EMP016', '116', 'Murugesan K', 'Male', '1995-02-16', 'Daily Wage', 'Warehouse', 'Forklift Operator', 'Shift A (Morning)', 'hourly', 120, 7, '2025-01-12', 'IOB', '0412012345016', 'IOBA0000412', '', '310012340016', '', '9923'],
  ['EMP017', '117', 'Shanthi Devi', 'Female', '1994-08-04', 'Staff', 'HR', 'HR Executive', 'General Shift', 'monthly', 28000, 5, '2023-11-01', 'Axis Bank', '919012345017', 'UTIB0000456', '100987650017', '', 'ABCDE1017F', '3401'],
  ['EMP018', '118', 'Gopinath R', 'Male', '1991-05-29', 'Permanent', 'Production', 'Machine Operator', 'Night Shift', 'monthly', 21000, 5, '2024-01-20', 'SBI', '309812345018', 'SBIN0001234', '100987650018', '310012340018', 'ABCDE1018F', '6612'],
  ['EMP019', '119', 'Nithya Sri', 'Female', '1999-01-15', 'Trainee', 'Assembly', 'Assembly Trainee', 'Shift A (Morning)', 'monthly', 13000, 7, '2025-07-10', 'HDFC', '5010012345019', 'HDFC0001021', '', '310012340019', '', '4115'],
  ['EMP020', '120', 'Balamurugan V', 'Male', '1986-04-23', 'Permanent', 'Operations', 'Plant Coordinator', 'General Shift', 'monthly', 42000, 5, '2021-09-06', 'ICICI', '0042012345020', 'ICIC0000042', '100987650020', '', 'ABCDE1020F', '5270'],
  ['EMP021', '121', 'Senthil Kumar', 'Male', '1993-10-11', 'Permanent', 'Assembly', 'Line Leader', 'Shift B (Evening)', 'monthly', 26500, 5, '2023-05-15', 'SBI', '309812345021', 'SBIN0001234', '100987650021', '310012340021', 'ABCDE1021F', '7841'],
  ['EMP022', '122', 'Vennila M', 'Female', '1996-11-27', 'Contract', 'Assembly', 'Assembly Technician', 'Shift B (Evening)', 'hourly', 115, 7, '2024-11-05', 'Canara Bank', '110012345022', 'CNRB0001102', '', '310012340022', '', '1934'],
  ['EMP023', '123', 'Dinesh Karthik', 'Male', '1992-07-19', 'Permanent', 'Engineering', 'CAD Engineer', 'General Shift', 'monthly', 40000, 5, '2023-03-01', 'HDFC', '5010012345023', 'HDFC0001021', '100987650023', '', 'ABCDE1023F', '6087'],
  ['EMP024', '124', 'Thirumalai S', 'Male', '1990-02-08', 'Permanent', 'Production', 'CNC Operator', 'Night Shift', 'monthly', 23500, 5, '2022-12-10', 'SBI', '309812345024', 'SBIN0001234', '100987650024', '310012340024', 'ABCDE1024F', '2756'],
  ['EMP025', '125', 'Meenakshi Sundaram', 'Female', '1995-04-02', 'Permanent', 'Quality Control', 'Quality Engineer', 'Shift B (Evening)', 'monthly', 30500, 5, '2024-03-04', 'Axis Bank', '919012345025', 'UTIB0000456', '100987650025', '', 'ABCDE1025F', '8320'],
  ['EMP026', '126', 'Harish Kumar', 'Male', '1997-06-21', 'Daily Wage', 'Warehouse', 'Packing Helper', 'Shift A (Morning)', 'hourly', 100, 7, '2025-02-01', 'IOB', '0412012345026', 'IOBA0000412', '', '310012340026', '', '4409'],
  ['EMP027', '127', 'Sathish Kumar', 'Male', '1993-01-31', 'Permanent', 'Maintenance', 'Fitter', 'Shift B (Evening)', 'hourly', 155, 7, '2024-06-15', 'SBI', '309812345027', 'SBIN0001234', '100987650027', '310012340027', 'ABCDE1027F', '9162'],
  ['EMP028', '128', 'Geetha Rani', 'Female', '1991-09-18', 'Staff', 'Accounts', 'Payroll Officer', 'General Shift', 'monthly', 33000, 5, '2023-07-01', 'ICICI', '0042012345028', 'ICIC0000042', '100987650028', '', 'ABCDE1028F', '5017'],
  ['EMP029', '129', 'Naveen Raj', 'Male', '1995-12-10', 'Contract', 'Support', 'Security Supervisor', 'Night Shift', 'monthly', 20000, 5, '2024-09-01', 'Indian Bank', '650112345029', 'IDIB000C102', '100987650029', '310012340029', 'ABCDE1029F', '3644'],
  ['EMP030', '130', 'Aishwarya L', 'Female', '1998-03-05', 'Permanent', 'Engineering', 'Junior Developer', 'General Shift', 'monthly', 27000, 5, '2025-01-15', 'HDFC', '5010012345030', 'HDFC0001021', '100987650030', '', 'ABCDE1030F', '7129']
];

const DEMO_SHIFTS = [
  { name: 'General Shift', start_time: '09:00', end_time: '18:00', break_minutes: 60, grace_minutes: 10, is_overnight: 0, weekly_off_days: '[0]', standard_hours: 8, allowance_per_day: 0 },
  { name: 'Night Shift', start_time: '22:00', end_time: '07:00', break_minutes: 60, grace_minutes: 15, is_overnight: 1, weekly_off_days: '[0]', standard_hours: 8, allowance_per_day: 100 },
  { name: 'Shift A (Morning)', start_time: '06:00', end_time: '14:30', break_minutes: 30, grace_minutes: 10, is_overnight: 0, weekly_off_days: '[0]', standard_hours: 8, allowance_per_day: 0 },
  { name: 'Shift B (Evening)', start_time: '14:00', end_time: '22:30', break_minutes: 30, grace_minutes: 10, is_overnight: 0, weekly_off_days: '[0]', standard_hours: 8, allowance_per_day: 50 }
];

function seedFullDemoDataset({
  dbManager,
  settingsService,
  attendanceService,
  payrollService,
  force = false
}) {
  const db = dbManager.getDb();
  if (!force && settingsService.get('demo_30_seeded') === '1') {
    return { skipped: true, reason: 'Already seeded' };
  }

  const rng = createRng(20261221);
  const todayStr = formatDate(new Date());
  const startDate = '2026-10-01';
  const endDate = todayStr >= '2026-12-21' ? todayStr : '2026-12-21';
  const adminUser = db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get();
  const adminId = adminUser ? adminUser.id : null;

  // 1. Ensure 4 plant shifts exist
  const upsertShift = db.prepare(`
    INSERT INTO shifts (name, start_time, end_time, break_minutes, grace_minutes, is_overnight, weekly_off_days, standard_hours, allowance_per_day, is_active)
    VALUES (@name, @start_time, @end_time, @break_minutes, @grace_minutes, @is_overnight, @weekly_off_days, @standard_hours, @allowance_per_day, 1)
    ON CONFLICT(name) DO UPDATE SET
      allowance_per_day = excluded.allowance_per_day
  `);
  for (const s of DEMO_SHIFTS) upsertShift.run(s);
  const shiftRows = db.prepare('SELECT * FROM shifts').all();
  const shiftByName = new Map(shiftRows.map((s) => [s.name, s]));

  // 2. Ensure departments, designations & boarding places + 30 employees exist
  const insDept = db.prepare('INSERT OR IGNORE INTO departments (name) VALUES (?)');
  const insDesig = db.prepare('INSERT OR IGNORE INTO designations (name) VALUES (?)');
  const insBp = db.prepare('INSERT OR IGNORE INTO boarding_places (name) VALUES (?)');
  const findEmp = db.prepare('SELECT id, shift_id, bank_name FROM employees WHERE emp_code = ?');
  const insEmp = db.prepare(`
    INSERT INTO employees (
      emp_code, device_user_id, full_name, gender, dob, employment_type,
      department, designation, phone, email, address, boarding_place, bus_no,
      emergency_contact_name, emergency_contact_phone,
      joining_date, salary_date, shift_id, salary_type, salary_rate,
      bank_name, account_number, ifsc_code, uan_number, esic_number,
      pan_number, aadhaar_last4, pf_applicable, esi_applicable, pt_applicable, is_active
    ) VALUES (
      @emp_code, @device_user_id, @full_name, @gender, @dob, @employment_type,
      @department, @designation, @phone, @email, @address, @boarding_place, @bus_no,
      @emergency_contact_name, @emergency_contact_phone,
      @joining_date, @salary_date, @shift_id, @salary_type, @salary_rate,
      @bank_name, @account_number, @ifsc_code, @uan_number, @esic_number,
      @pan_number, @aadhaar_last4, @pf_applicable, @esi_applicable, @pt_applicable, 1
    )
  `);
  const enrichExisting = db.prepare(`
    UPDATE employees SET
      gender = CASE WHEN COALESCE(gender, '') = '' THEN @gender ELSE gender END,
      dob = CASE WHEN COALESCE(dob, '') = '' THEN @dob ELSE dob END,
      employment_type = @employment_type,
      salary_date = COALESCE(salary_date, @salary_date),
      bank_name = CASE WHEN COALESCE(bank_name, '') = '' THEN @bank_name ELSE bank_name END,
      account_number = CASE WHEN COALESCE(account_number, '') = '' THEN @account_number ELSE account_number END,
      ifsc_code = CASE WHEN COALESCE(ifsc_code, '') = '' THEN @ifsc_code ELSE ifsc_code END,
      uan_number = CASE WHEN COALESCE(uan_number, '') = '' THEN @uan_number ELSE uan_number END,
      esic_number = CASE WHEN COALESCE(esic_number, '') = '' THEN @esic_number ELSE esic_number END,
      pan_number = CASE WHEN COALESCE(pan_number, '') = '' THEN @pan_number ELSE pan_number END,
      aadhaar_last4 = CASE WHEN COALESCE(aadhaar_last4, '') = '' THEN @aadhaar_last4 ELSE aadhaar_last4 END,
      address = CASE WHEN COALESCE(address, '') = '' THEN @address ELSE address END,
      boarding_place = CASE WHEN COALESCE(boarding_place, '') = '' THEN @boarding_place ELSE boarding_place END,
      bus_no = CASE WHEN COALESCE(bus_no, '') = '' THEN @bus_no ELSE bus_no END,
      emergency_contact_name = CASE WHEN COALESCE(emergency_contact_name, '') = '' THEN @emergency_contact_name ELSE emergency_contact_name END,
      emergency_contact_phone = CASE WHEN COALESCE(emergency_contact_phone, '') = '' THEN @emergency_contact_phone ELSE emergency_contact_phone END
    WHERE id = @id
  `);

  const DEMO_ROUTES = [
    ['Guindy', 'Bus 1'],
    ['Velachery', 'Bus 1'],
    ['Tambaram', 'Bus 2'],
    ['Chromepet', 'Bus 2'],
    ['Porur', 'Bus 3'],
    ['Avadi', 'Bus 3'],
    ['Ambattur', 'Bus 4'],
    ['Anna Nagar', 'Bus 4'],
    ['Perambur', 'Bus 5'],
    ['Own Transport', '']
  ];

  const empMap = new Map();
  const seedEmpsTx = db.transaction(() => {
    DEMO_EMPLOYEES.forEach((row, idx) => {
      const [
        emp_code, device_user_id, full_name, gender, dob, employment_type,
        department, designation, shiftName, salary_type, salary_rate,
        salary_date, joining_date, bank_name, account_number, ifsc_code,
        uan_number, esic_number, pan_number, aadhaar_last4
      ] = row;

      insDept.run(department);
      insDesig.run(designation);

      const shift = shiftByName.get(shiftName) || shiftRows[0];
      const [boarding_place, bus_no] = DEMO_ROUTES[idx % DEMO_ROUTES.length];
      if (boarding_place) insBp.run(boarding_place);
      const payload = {
        emp_code,
        device_user_id,
        full_name,
        gender,
        dob,
        employment_type,
        department,
        designation,
        phone: `98401${String(10000 + idx).slice(0, 5)}`,
        email: `${full_name.toLowerCase().replace(/[^a-z]+/g, '.')}@suryacode.com`,
        address: `${12 + idx}, ${boarding_place} Main Road, Chennai, TN`,
        boarding_place,
        bus_no,
        emergency_contact_name: `Family of ${full_name.split(' ')[0]}`,
        emergency_contact_phone: `94440${String(20000 + idx).slice(0, 5)}`,
        joining_date,
        salary_date,
        shift_id: shift.id,
        salary_type,
        salary_rate,
        bank_name,
        account_number,
        ifsc_code,
        uan_number,
        esic_number,
        pan_number,
        aadhaar_last4,
        pf_applicable: uan_number ? 1 : 0,
        esi_applicable: esic_number ? 1 : 0,
        pt_applicable: salary_rate >= 15000 || salary_type === 'hourly' ? 1 : 0
      };

      const existing = findEmp.get(emp_code);
      if (existing) {
        enrichExisting.run({ ...payload, id: existing.id });
        empMap.set(emp_code, { ...payload, id: existing.id, shift });
      } else {
        const info = insEmp.run(payload);
        empMap.set(emp_code, { ...payload, id: Number(info.lastInsertRowid), shift });
      }
    });
  });
  seedEmpsTx();

  const employees = [...empMap.values()];

  // 3. Seed Shift History (initial + realistic mid-Nov shift transfers)
  const insShiftHist = db.prepare(`
    INSERT INTO employee_shift_history (employee_id, shift_id, shift_name, shift_timings, effective_from, source, notes, changed_by, changed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const histCount = db.prepare('SELECT COUNT(*) AS cnt FROM employee_shift_history').get().cnt;
  if (histCount <= 4) {
    const histTx = db.transaction(() => {
      db.prepare('DELETE FROM employee_shift_history').run();
      const general = shiftByName.get('General Shift');
      const shiftA = shiftByName.get('Shift A (Morning)');
      const shiftB = shiftByName.get('Shift B (Evening)');
      const night = shiftByName.get('Night Shift');

      const transfers = {
        EMP003: { from: general, date: '2026-10-15', src: 'bulk_assign', note: 'Moved to Morning Production line' },
        EMP008: { from: shiftA, date: '2026-11-01', src: 'bulk_assign', note: 'Evening shift rotation (Nov)' },
        EMP015: { from: general, date: '2026-11-02', src: 'manual_edit', note: 'Assigned to Night Maintenance coverage' },
        EMP018: { from: shiftB, date: '2026-11-10', src: 'manual_edit', note: 'Night CNC line requirement' },
        EMP021: { from: shiftA, date: '2026-11-16', src: 'bulk_assign', note: 'Promoted to Shift B Line Leader' },
        EMP025: { from: general, date: '2026-12-01', src: 'manual_edit', note: 'Evening QC inspection coverage' }
      };

      for (const emp of employees) {
        const tr = transfers[emp.emp_code];
        if (tr && tr.from) {
          insShiftHist.run(emp.id, tr.from.id, tr.from.name, `${tr.from.start_time}–${tr.from.end_time}`, emp.joining_date, 'initial', 'Initial shift on joining', adminId, `${emp.joining_date} 09:00:00`);
          insShiftHist.run(emp.id, emp.shift.id, emp.shift.name, `${emp.shift.start_time}–${emp.shift.end_time}`, tr.date, tr.src, tr.note, adminId, `${tr.date} 09:15:00`);
        } else {
          insShiftHist.run(emp.id, emp.shift.id, emp.shift.name, `${emp.shift.start_time}–${emp.shift.end_time}`, emp.joining_date, 'initial', 'Initial shift assignment', adminId, `${emp.joining_date} 09:00:00`);
        }
      }
      void night;
    });
    histTx();
  }

  // 4. Holidays (Oct–Dec 2026)
  const holidays = [
    ['2026-10-02', 'Gandhi Jayanti', 1, 'National Holiday'],
    ['2026-10-20', 'Ayudha Pooja / Dussehra', 1, 'Plant Festival Holiday'],
    ['2026-11-08', 'Diwali', 1, 'Festival of Lights (Paid Holiday)'],
    ['2026-12-25', 'Christmas', 1, 'Annual Paid Holiday']
  ];
  const holidaySet = new Set(holidays.map((h) => h[0]));
  const insHol = db.prepare(`
    INSERT OR IGNORE INTO holidays (holiday_date, name, is_paid, description)
    VALUES (?, ?, ?, ?)
  `);
  for (const h of holidays) insHol.run(...h);

  // 5. Leaves (Oct–Dec 2026) — paid, sick, casual, comp_off, unpaid
  const leaveSpecs = [
    ['EMP002', '2026-10-08', '2026-10-09', 'casual', 'Family function'],
    ['EMP005', '2026-10-14', '2026-10-14', 'sick', 'Viral fever'],
    ['EMP007', '2026-10-22', '2026-10-23', 'paid', 'Planned vacation'],
    ['EMP009', '2026-10-27', '2026-10-27', 'unpaid', 'Personal urgent work'],
    ['EMP011', '2026-10-16', '2026-10-16', 'comp_off', 'Worked Sunday maintenance'],
    ['EMP004', '2026-11-04', '2026-11-05', 'paid', 'Earned leave'],
    ['EMP010', '2026-11-12', '2026-11-12', 'sick', 'Medical checkup'],
    ['EMP013', '2026-11-17', '2026-11-18', 'casual', 'Home shifting'],
    ['EMP016', '2026-11-19', '2026-11-19', 'unpaid', 'Personal leave'],
    ['EMP020', '2026-11-24', '2026-11-24', 'comp_off', 'Worked Diwali eve support'],
    ['EMP024', '2026-11-26', '2026-11-27', 'sick', 'Hospital recovery'],
    ['EMP006', '2026-12-03', '2026-12-04', 'paid', 'Annual leave'],
    ['EMP014', '2026-12-09', '2026-12-09', 'casual', 'College exam'],
    ['EMP019', '2026-12-11', '2026-12-12', 'sick', 'Flu'],
    ['EMP022', '2026-12-15', '2026-12-15', 'unpaid', 'Personal work'],
    ['EMP028', '2026-12-18', '2026-12-18', 'comp_off', 'Sunday payroll closing'],
    ['EMP030', '2026-12-21', '2026-12-21', 'casual', 'Personal appointment']
  ];
  const leaveByEmpDate = new Map();
  const insLeave = db.prepare(`
    INSERT INTO leaves (employee_id, start_date, end_date, leave_type, reason, approved_by)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const existingLeaveCount = db.prepare('SELECT COUNT(*) AS cnt FROM leaves').get().cnt;
  const seedLeavesTx = db.transaction(() => {
    for (const [code, sDate, eDate, lType, reason] of leaveSpecs) {
      const emp = empMap.get(code);
      if (!emp) continue;
      if (existingLeaveCount === 0) insLeave.run(emp.id, sDate, eDate, lType, reason, adminId);
      for (const d of getDateRange(sDate, eDate)) {
        leaveByEmpDate.set(`${emp.id}:${d}`, lType);
      }
    }
  });
  seedLeavesTx();

  // 6. Gate Passes (Oct–Dec 2026)
  const gatePassCount = db.prepare('SELECT COUNT(*) AS cnt FROM gate_passes').get().cnt;
  if (gatePassCount === 0) {
    const insGp = db.prepare(`
      INSERT INTO gate_passes (employee_id, pass_date, out_time, in_time, pass_type, minutes, reason, approved_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const gps = [
      ['EMP002', '2026-10-12', '11:00', '12:30', 'official', 90, 'Bank branch NEFT verification'],
      ['EMP005', '2026-10-24', '15:00', '16:15', 'official', 75, 'Raw material vendor inspection'],
      ['EMP008', '2026-11-06', '16:00', '17:00', 'medical', 60, 'First-aid clinic follow-up'],
      ['EMP012', '2026-11-11', '14:00', '15:45', 'official', 105, 'Auditor office submission'],
      ['EMP017', '2026-11-20', '12:00', '13:15', 'personal', 75, 'School pickup'],
      ['EMP021', '2026-12-05', '17:00', '18:00', 'official', 60, 'Spare parts pickup'],
      ['EMP023', '2026-12-14', '10:30', '12:00', 'official', 90, 'Client drawing review'],
      ['EMP003', '2026-12-21', '11:00', '12:00', 'personal', 60, 'Personal bank work'],
      ['EMP013', '2026-12-21', '14:30', '15:30', 'official', 60, 'Transport dispatch gate']
    ];
    for (const [code, dt, o, i, t, mins, rsn] of gps) {
      const emp = empMap.get(code);
      if (emp) insGp.run(emp.id, dt, o, i, t, mins, rsn, adminId);
    }
  }

  // 7. Generate raw punches from 2026-10-01 to today (2026-12-21)
  // Missing punches placed ONLY in December (for EMP002, EMP008, EMP016) so Oct & Nov lock cleanly!
  const decMissingSet = new Set(['EMP002:2026-12-14', 'EMP008:2026-12-16', 'EMP016:2026-12-18']);
  const punchRowsToInsert = [];
  const dates = getDateRange(startDate, endDate);

  for (const dateStr of dates) {
    const dow = parseDateTime(`${dateStr} 12:00:00`).getDay();
    const isSunday = dow === 0;
    const isHoliday = holidaySet.has(dateStr);
    const isToday = dateStr === todayStr;

    for (let idx = 0; idx < employees.length; idx++) {
      const emp = employees[idx];
      if (isSunday || isHoliday) continue;
      if (leaveByEmpDate.has(`${emp.id}:${dateStr}`)) continue;

      const s = emp.shift;
      const [sh, sm] = s.start_time.split(':').map(Number);
      const [eh, em] = s.end_time.split(':').map(Number);
      const startMin = sh * 60 + sm;
      let endMin = eh * 60 + em;
      if (s.is_overnight || endMin <= startMin) endMin += 1440;

      // Explicit missing punch in December (held for review demo)
      if (decMissingSet.has(`${emp.emp_code}:${dateStr}`)) {
        const inTime = timeFromMins(startMin + Math.floor(rng() * 8) - 2);
        punchRowsToInsert.push({ uid: emp.device_user_id, time: `${dateStr} ${inTime}`, type: 'IN' });
        continue;
      }

      // Today: simulate realistic live plant floor
      if (isToday) {
        if (s.is_overnight) continue; // night shift hasn't punched IN yet
        if (idx % 11 === 0) continue; // absent today
        const late = idx === 1 || idx === 6 || idx === 12;
        const inMin = startMin + (late ? 20 + Math.floor(rng() * 25) : -5 + Math.floor(rng() * 12));
        punchRowsToInsert.push({ uid: emp.device_user_id, time: `${dateStr} ${timeFromMins(inMin)}`, type: 'IN' });
        // Leave most employees "Currently Inside" today (no OUT yet)
        if (idx === 4 || idx === 13) {
          punchRowsToInsert.push({ uid: emp.device_user_id, time: `${dateStr} ${timeFromMins(endMin)}`, type: 'OUT' });
        }
        continue;
      }

      // Small realistic absence chance (~4%) — keep EMP001/EMP007/EMP028 spotless for Attendance Bonus showcase!
      const perfectEmp = emp.emp_code === 'EMP001' || emp.emp_code === 'EMP007' || emp.emp_code === 'EMP028';
      if (!perfectEmp && rng() < 0.045) continue;

      // Late arrival (~10%)
      const isLate = rng() < 0.10;
      const inOffset = isLate ? (18 + Math.floor(rng() * 32)) : (-6 + Math.floor(rng() * 13));
      const actualIn = startMin + inOffset;

      // Overtime (~22%, 1h to 3h extra; clamp non-overnight shifts before 23:45 so punch stays on same calendar day)
      const isOt = !isLate && rng() < 0.22;
      const otMins = isOt ? (60 + Math.floor(rng() * 3) * 45) : Math.floor(rng() * 12);
      let actualOut = endMin + otMins;
      if (!s.is_overnight && actualOut > 1425) {
        actualOut = Math.min(actualOut, 1425);
      }
      const outDate = actualOut >= 1440 ? addDays(dateStr, 1) : dateStr;

      // Lunch-break punch-out pairs (~25% of day-shift workers)
      const punchBreak = !s.is_overnight && s.break_minutes >= 30 && rng() < 0.25;
      if (punchBreak) {
        const bOut = startMin + 240 + Math.floor(rng() * 10);
        const bIn = bOut + s.break_minutes + (Math.floor(rng() * 7) - 3);
        punchRowsToInsert.push({ uid: emp.device_user_id, time: `${dateStr} ${timeFromMins(actualIn)}`, type: 'IN' });
        punchRowsToInsert.push({ uid: emp.device_user_id, time: `${dateStr} ${timeFromMins(bOut)}`, type: 'BREAK_OUT' });
        punchRowsToInsert.push({ uid: emp.device_user_id, time: `${dateStr} ${timeFromMins(bIn)}`, type: 'BREAK_IN' });
        punchRowsToInsert.push({ uid: emp.device_user_id, time: `${outDate} ${timeFromMins(actualOut)}`, type: 'OUT' });
      } else {
        punchRowsToInsert.push({ uid: emp.device_user_id, time: `${dateStr} ${timeFromMins(actualIn)}`, type: 'IN' });
        punchRowsToInsert.push({ uid: emp.device_user_id, time: `${outDate} ${timeFromMins(actualOut)}`, type: 'OUT' });
      }
    }
  }

  // One unmapped device user sample
  punchRowsToInsert.push({ uid: '999', time: `${todayStr} 09:05:00`, type: 'AUTO' });

  const findDup = db.prepare('SELECT id FROM raw_punches WHERE device_user_id = ? AND punch_time = ? AND is_deleted = 0');
  const findEmpByUid = db.prepare('SELECT id FROM employees WHERE device_user_id = ?');
  const insPunch = db.prepare(`
    INSERT INTO raw_punches (device_user_id, employee_id, punch_time, punch_type, source, device_ip, raw_line, created_by)
    VALUES (?, ?, ?, ?, 'device', '192.168.1.201', 'Demo Plant Data', ?)
  `);

  let insertedPunches = 0;
  const punchTx = db.transaction(() => {
    for (const p of punchRowsToInsert) {
      if (findDup.get(p.uid, p.time)) continue;
      const empRow = findEmpByUid.get(p.uid);
      insPunch.run(p.uid, empRow ? empRow.id : null, p.time, p.type, adminId);
      insertedPunches += 1;
    }
  });
  punchTx();

  // 8. Seed a few realistic manual correction audit log entries
  const auditCount = db.prepare('SELECT COUNT(*) AS cnt FROM attendance_audit_log').get().cnt;
  if (auditCount === 0) {
    const insAudit = db.prepare(`
      INSERT INTO attendance_audit_log (employee_id, work_date, action, before_json, after_json, reason, performed_by, performed_at)
      VALUES (?, ?, 'add_punch', '{}', ?, ?, ?, ?)
    `);
    const audits = [
      ['EMP005', '2026-10-16', '{"punch_time":"2026-10-16 14:32:00"}', 'Biometric sensor glitch during Shift A exit', '2026-10-16 17:10:00'],
      ['EMP010', '2026-10-28', '{"punch_time":"2026-10-28 09:00:00"}', 'Power outage at main gate terminal', '2026-10-28 11:20:00'],
      ['EMP013', '2026-11-14', '{"punch_time":"2026-11-14 18:05:00"}', 'Verified by Warehouse supervisor register', '2026-11-15 09:30:00'],
      ['EMP021', '2026-11-21', '{"punch_time":"2026-11-21 22:30:00"}', 'Forgot OUT punch after extended line run', '2026-11-22 10:15:00'],
      ['EMP007', '2026-12-08', '{"punch_time":"2026-12-08 09:02:00"}', 'Card/finger wet from QC lab', '2026-12-08 12:00:00']
    ];
    for (const [code, wd, afterJ, rsn, when] of audits) {
      const emp = empMap.get(code);
      if (emp) insAudit.run(emp.id, wd, afterJ, rsn, adminId, when);
    }
  }

  // 9. Payroll Adjustments (Diwali Bonus in Nov, advances & canteen/uniform deductions)
  const adjCount = db.prepare('SELECT COUNT(*) AS cnt FROM payroll_adjustments').get().cnt;
  if (adjCount === 0) {
    const insAdj = db.prepare(`
      INSERT INTO payroll_adjustments (employee_id, payroll_month, adj_type, title, amount, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const adjs = [
      ['EMP001', '2026-10', 'addition', 'Project Delivery Bonus', 3000, 'Q3 release'],
      ['EMP003', '2026-10', 'advance', 'Mid-month Salary Advance', 2000, 'Cash voucher #104'],
      ['EMP008', '2026-10', 'deduction', 'Safety Shoes & Uniform', 650, 'New issue'],
      ['EMP011', '2026-10', 'deduction', 'Canteen Coupon Bill', 450, 'October canteen'],
      ['EMP001', '2026-11', 'addition', 'Diwali Bonus', 5000, 'Annual festival bonus'],
      ['EMP002', '2026-11', 'addition', 'Diwali Bonus', 3500, 'Annual festival bonus'],
      ['EMP005', '2026-11', 'addition', 'Diwali Bonus', 4000, 'Annual festival bonus'],
      ['EMP006', '2026-11', 'addition', 'Diwali Bonus', 4000, 'Annual festival bonus'],
      ['EMP010', '2026-11', 'addition', 'Diwali Bonus', 4500, 'Annual festival bonus'],
      ['EMP016', '2026-11', 'advance', 'Festival Advance', 1500, 'Cash voucher #142'],
      ['EMP022', '2026-11', 'deduction', 'Canteen Coupon Bill', 380, 'November canteen'],
      ['EMP004', '2026-12', 'advance', 'Emergency Advance', 3000, 'Voucher #189'],
      ['EMP013', '2026-12', 'addition', 'Inventory Audit Allowance', 1200, 'Year-end count'],
      ['EMP026', '2026-12', 'deduction', 'Uniform Replacement', 500, 'December issue']
    ];
    for (const [code, mo, t, title, amt, notes] of adjs) {
      const emp = empMap.get(code);
      if (emp) insAdj.run(emp.id, mo, t, title, amt, notes, adminId);
    }
  }

  // 10. Enable practical manufacturing defaults (Attendance Bonus ₹1,000, PF/ESI/PT ON)
  settingsService.setMany({
    pf_enabled: '1',
    esi_enabled: '1',
    pt_enabled: '1',
    attendance_bonus_enabled: '1',
    attendance_bonus_amount: '1000',
    last_sync_at: `${todayStr} 09:30:00`,
    demo_30_seeded: '1'
  });

  // 11. Compute attendance across Oct 1 → today
  attendanceService.recomputeRange(startDate, endDate);

  // 12. Generate Oct (LOCKED), Nov (LOCKED), Dec (DRAFT with held missing punches!)
  const adminObj = adminId ? { id: adminId } : null;
  for (const month of ['2026-10', '2026-11']) {
    const existingRun = db.prepare('SELECT status FROM payroll_runs WHERE payroll_month = ?').get(month);
    if (!existingRun) {
      const r = payrollService.generatePayroll(month);
      if (r.run && r.run.held_count === 0) {
        payrollService.lockPayroll(month, adminObj);
      }
    }
  }
  const decRun = db.prepare('SELECT status FROM payroll_runs WHERE payroll_month = ?').get('2026-12');
  if (!decRun || decRun.status === 'draft') {
    payrollService.generatePayroll('2026-12');
  }

  // 13. Add a sample device sync log entry
  db.prepare(`
    INSERT INTO device_sync_logs (sync_type, status, total_read, inserted_count, duplicate_count, unmapped_count, message, performed_by)
    VALUES ('mock', 'success', ?, ?, 0, 1, 'Demo plant dataset loaded (30 employees, Oct–Dec 2026 punches, holidays, leaves, payrolls).', ?)
  `).run(punchRowsToInsert.length, insertedPunches, adminId);

  return {
    skipped: false,
    employees: employees.length,
    punchesInserted: insertedPunches,
    dateRange: `${startDate} to ${endDate}`
  };
}

module.exports = { seedFullDemoDataset, DEMO_EMPLOYEES };
