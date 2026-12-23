'use strict';

class EmployeeService {
  constructor(dbManager) {
    this.dbManager = dbManager;
  }

  list({ includeInactive = true, search = '', department = '', boardingPlace = '' } = {}) {
    const conditions = [];
    const params = [];

    if (!includeInactive) {
      conditions.push('e.is_active = 1');
    }
    if (department && department !== 'all') {
      conditions.push('e.department = ?');
      params.push(department);
    }
    if (boardingPlace && boardingPlace !== 'all') {
      if (boardingPlace === '__none__') {
        conditions.push("COALESCE(TRIM(e.boarding_place), '') = ''");
      } else {
        conditions.push('e.boarding_place = ? COLLATE NOCASE');
        params.push(boardingPlace);
      }
    }
    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      conditions.push('(e.emp_code LIKE ? OR e.full_name LIKE ? OR e.device_user_id LIKE ? OR e.department LIKE ? OR e.designation LIKE ? OR e.boarding_place LIKE ? OR e.bus_no LIKE ?)');
      params.push(q, q, q, q, q, q, q);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return this.dbManager.getDb().prepare(`
      SELECT e.*, s.name AS shift_name, s.start_time AS shift_start, s.end_time AS shift_end, s.is_overnight AS shift_is_overnight
      FROM employees e
      LEFT JOIN shifts s ON s.id = e.shift_id
      ${where}
      ORDER BY e.is_active DESC, e.emp_code ASC
    `).all(...params);
  }

  getById(id) {
    return this.dbManager.getDb().prepare(`
      SELECT e.*, s.name AS shift_name, s.start_time AS shift_start, s.end_time AS shift_end, s.is_overnight AS shift_is_overnight
      FROM employees e
      LEFT JOIN shifts s ON s.id = e.shift_id
      WHERE e.id = ?
    `).get(id);
  }

  getDepartments() {
    const db = this.dbManager.getDb();
    const rows = db.prepare(`
      SELECT name FROM departments
      UNION
      SELECT DISTINCT department AS name FROM employees WHERE department IS NOT NULL AND department <> ''
      ORDER BY name COLLATE NOCASE ASC
    `).all();
    return rows.map((r) => r.name);
  }

  getBoardingPlaces() {
    const rows = this.dbManager.getDb().prepare(`
      SELECT name FROM boarding_places
      UNION
      SELECT DISTINCT TRIM(boarding_place) AS name
      FROM employees
      WHERE boarding_place IS NOT NULL AND TRIM(boarding_place) <> ''
      ORDER BY name COLLATE NOCASE ASC
    `).all();
    return rows.map((r) => r.name);
  }

  listBoardingPlaces() {
    return this.dbManager.getDb().prepare(`
      SELECT b.id, b.name,
             (SELECT COUNT(*) FROM employees e WHERE TRIM(e.boarding_place) = b.name COLLATE NOCASE) AS emp_count
      FROM boarding_places b
      ORDER BY b.name COLLATE NOCASE ASC
    `).all();
  }

  addBoardingPlace(name) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Boarding place name is required.');
    const db = this.dbManager.getDb();
    try {
      const info = db.prepare('INSERT INTO boarding_places (name) VALUES (?)').run(clean);
      return { id: Number(info.lastInsertRowid), name: clean, emp_count: 0 };
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint')) {
        throw new Error(`Boarding place "${clean}" already exists.`);
      }
      throw err;
    }
  }

  deleteBoardingPlace(id) {
    const db = this.dbManager.getDb();
    const row = db.prepare('SELECT id, name FROM boarding_places WHERE id = ?').get(Number(id));
    if (!row) throw new Error('Boarding place not found.');
    const used = db.prepare('SELECT COUNT(*) AS cnt FROM employees WHERE TRIM(boarding_place) = ? COLLATE NOCASE').get(row.name).cnt;
    if (used > 0) {
      throw new Error(`Cannot delete "${row.name}": ${used} employee(s) are assigned to it.`);
    }
    db.prepare('DELETE FROM boarding_places WHERE id = ?').run(row.id);
    return { deleted: true };
  }

  listDepartments() {
    return this.dbManager.getDb().prepare(`
      SELECT d.id, d.name,
             (SELECT COUNT(*) FROM employees e WHERE e.department = d.name COLLATE NOCASE) AS emp_count
      FROM departments d
      ORDER BY d.name COLLATE NOCASE ASC
    `).all();
  }

  addDepartment(name) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Department name is required.');
    const db = this.dbManager.getDb();
    try {
      const info = db.prepare('INSERT INTO departments (name) VALUES (?)').run(clean);
      return { id: Number(info.lastInsertRowid), name: clean, emp_count: 0 };
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint')) {
        throw new Error(`Department "${clean}" already exists.`);
      }
      throw err;
    }
  }

  deleteDepartment(id) {
    const db = this.dbManager.getDb();
    const row = db.prepare('SELECT id, name FROM departments WHERE id = ?').get(Number(id));
    if (!row) throw new Error('Department not found.');
    const used = db.prepare('SELECT COUNT(*) AS cnt FROM employees WHERE department = ? COLLATE NOCASE').get(row.name).cnt;
    if (used > 0) {
      throw new Error(`Cannot delete "${row.name}": ${used} employee(s) are assigned to it.`);
    }
    db.prepare('DELETE FROM departments WHERE id = ?').run(row.id);
    return { deleted: true };
  }

  listDesignations() {
    return this.dbManager.getDb().prepare(`
      SELECT g.id, g.name,
             (SELECT COUNT(*) FROM employees e WHERE e.designation = g.name COLLATE NOCASE) AS emp_count
      FROM designations g
      ORDER BY g.name COLLATE NOCASE ASC
    `).all();
  }

  addDesignation(name) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Designation name is required.');
    const db = this.dbManager.getDb();
    try {
      const info = db.prepare('INSERT INTO designations (name) VALUES (?)').run(clean);
      return { id: Number(info.lastInsertRowid), name: clean, emp_count: 0 };
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint')) {
        throw new Error(`Designation "${clean}" already exists.`);
      }
      throw err;
    }
  }

  deleteDesignation(id) {
    const db = this.dbManager.getDb();
    const row = db.prepare('SELECT id, name FROM designations WHERE id = ?').get(Number(id));
    if (!row) throw new Error('Designation not found.');
    const used = db.prepare('SELECT COUNT(*) AS cnt FROM employees WHERE designation = ? COLLATE NOCASE').get(row.name).cnt;
    if (used > 0) {
      throw new Error(`Cannot delete "${row.name}": ${used} employee(s) are assigned to it.`);
    }
    db.prepare('DELETE FROM designations WHERE id = ?').run(row.id);
    return { deleted: true };
  }

  recordShiftHistory(employeeId, shiftId, { source = 'manual_edit', notes = '', effectiveFrom = '', changedBy = null } = {}) {
    const db = this.dbManager.getDb();
    if (!shiftId) return;
    const shift = db.prepare('SELECT id, name, start_time, end_time FROM shifts WHERE id = ?').get(Number(shiftId));
    if (!shift) return;
    const dateStr = effectiveFrom && /^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)
      ? effectiveFrom
      : new Date().toISOString().slice(0, 10);
    db.prepare(`
      INSERT INTO employee_shift_history (
        employee_id, shift_id, shift_name, shift_timings, effective_from, source, notes, changed_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      Number(employeeId),
      shift.id,
      shift.name,
      `${shift.start_time}–${shift.end_time}`,
      dateStr,
      source,
      notes,
      changedBy || null
    );
  }

  save(data, performedBy = null) {
    const db = this.dbManager.getDb();
    const empCode = String(data.emp_code || '').trim();
    const fullName = String(data.full_name || '').trim();
    const joiningDate = String(data.joining_date || '').trim();
    const deviceUserId = String(data.device_user_id || '').trim() || null;

    if (!empCode) throw new Error('Employee ID is required.');
    if (!fullName) throw new Error('Employee full name is required.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(joiningDate)) {
      throw new Error('Joining date must use YYYY-MM-DD format.');
    }

    let salaryDate = null;
    if (data.salary_date !== '' && data.salary_date != null) {
      const parsedDay = Number(data.salary_date);
      if (!Number.isInteger(parsedDay) || parsedDay < 1 || parsedDay > 31) {
        throw new Error('Salary date must be a day of the month between 1 and 31.');
      }
      salaryDate = parsedDay;
    }

    const allowedGenders = new Set(['', 'Male', 'Female', 'Other']);
    const genderRaw = String(data.gender || '').trim();
    const gender = allowedGenders.has(genderRaw) ? genderRaw : '';

    const salaryType = data.salary_type === 'hourly' ? 'hourly' : 'monthly';
    const salaryRate = Number(data.salary_rate);
    if (!Number.isFinite(salaryRate) || salaryRate < 0) {
      throw new Error('Salary rate must be a valid non-negative number.');
    }

    const deptName = String(data.department || 'General').trim() || 'General';
    const desigName = String(data.designation || 'Staff').trim() || 'Staff';

    // Ensure saved department, designation & boarding place exist in master tables
    db.prepare('INSERT OR IGNORE INTO departments (name) VALUES (?)').run(deptName);
    db.prepare('INSERT OR IGNORE INTO designations (name) VALUES (?)').run(desigName);
    const boardingClean = String(data.boarding_place || '').trim();
    if (boardingClean) {
      db.prepare('INSERT OR IGNORE INTO boarding_places (name) VALUES (?)').run(boardingClean);
    }

    const allowedTypes = new Set(['Permanent', 'Contract', 'Trainee', 'Daily Wage', 'Staff']);
    const empTypeRaw = String(data.employment_type || 'Permanent').trim();
    const employmentType = allowedTypes.has(empTypeRaw) ? empTypeRaw : 'Permanent';

    const aadhaarClean = String(data.aadhaar_last4 || '').replace(/\D/g, '').slice(-4);

    const payload = {
      emp_code: empCode,
      device_user_id: deviceUserId,
      full_name: fullName,
      gender,
      dob: String(data.dob || '').trim(),
      employment_type: employmentType,
      department: deptName,
      designation: desigName,
      phone: String(data.phone || '').trim(),
      email: String(data.email || '').trim(),
      address: String(data.address || '').trim(),
      boarding_place: String(data.boarding_place || '').trim(),
      bus_no: String(data.bus_no || '').trim(),
      emergency_contact_name: String(data.emergency_contact_name || '').trim(),
      emergency_contact_phone: String(data.emergency_contact_phone || '').trim(),
      joining_date: joiningDate,
      exit_date: String(data.exit_date || '').trim(),
      exit_reason: String(data.exit_reason || '').trim(),
      salary_date: salaryDate,
      shift_id: data.shift_id ? Number(data.shift_id) : null,
      salary_type: salaryType,
      salary_rate: salaryRate,
      bank_name: String(data.bank_name || '').trim(),
      account_number: String(data.account_number || '').trim(),
      ifsc_code: String(data.ifsc_code || '').trim().toUpperCase(),
      uan_number: String(data.uan_number || '').trim(),
      esic_number: String(data.esic_number || '').trim(),
      pan_number: String(data.pan_number || '').trim().toUpperCase(),
      aadhaar_last4: aadhaarClean,
      pf_applicable: data.pf_applicable === false || data.pf_applicable === 0 ? 0 : 1,
      esi_applicable: data.esi_applicable === false || data.esi_applicable === 0 ? 0 : 1,
      pt_applicable: data.pt_applicable === false || data.pt_applicable === 0 ? 0 : 1,
      is_active: data.is_active === false || data.is_active === 0 ? 0 : 1
    };

    try {
      if (data.id) {
        const empId = Number(data.id);
        const existingEmp = db.prepare('SELECT shift_id FROM employees WHERE id = ?').get(empId);
        db.prepare(`
          UPDATE employees SET
            emp_code = @emp_code,
            device_user_id = @device_user_id,
            full_name = @full_name,
            gender = @gender,
            dob = @dob,
            employment_type = @employment_type,
            department = @department,
            designation = @designation,
            phone = @phone,
            email = @email,
            address = @address,
            boarding_place = @boarding_place,
            bus_no = @bus_no,
            emergency_contact_name = @emergency_contact_name,
            emergency_contact_phone = @emergency_contact_phone,
            joining_date = @joining_date,
            exit_date = @exit_date,
            exit_reason = @exit_reason,
            salary_date = @salary_date,
            shift_id = @shift_id,
            salary_type = @salary_type,
            salary_rate = @salary_rate,
            bank_name = @bank_name,
            account_number = @account_number,
            ifsc_code = @ifsc_code,
            uan_number = @uan_number,
            esic_number = @esic_number,
            pan_number = @pan_number,
            aadhaar_last4 = @aadhaar_last4,
            pf_applicable = @pf_applicable,
            esi_applicable = @esi_applicable,
            pt_applicable = @pt_applicable,
            is_active = @is_active,
            updated_at = datetime('now', 'localtime')
          WHERE id = @id
        `).run({ ...payload, id: empId });

        if (payload.shift_id && (!existingEmp || Number(existingEmp.shift_id) !== Number(payload.shift_id))) {
          this.recordShiftHistory(empId, payload.shift_id, {
            source: 'manual_edit',
            notes: existingEmp && existingEmp.shift_id ? 'Shift updated in employee profile' : 'Shift assigned',
            changedBy: performedBy
          });
        }

        // Retroactively link any previously unmapped punches matching the new device_user_id
        if (deviceUserId) {
          db.prepare('UPDATE raw_punches SET employee_id = ? WHERE device_user_id = ? AND employee_id IS NULL')
            .run(empId, deviceUserId);
        }
        return this.getById(empId);
      }

      const info = db.prepare(`
        INSERT INTO employees (
          emp_code, device_user_id, full_name, gender, dob, employment_type,
          department, designation, phone, email, address, boarding_place, bus_no, emergency_contact_name,
          emergency_contact_phone, joining_date, exit_date, exit_reason, salary_date,
          shift_id, salary_type, salary_rate, bank_name, account_number, ifsc_code,
          uan_number, esic_number, pan_number, aadhaar_last4,
          pf_applicable, esi_applicable, pt_applicable, is_active
        ) VALUES (
          @emp_code, @device_user_id, @full_name, @gender, @dob, @employment_type,
          @department, @designation, @phone, @email, @address, @boarding_place, @bus_no, @emergency_contact_name,
          @emergency_contact_phone, @joining_date, @exit_date, @exit_reason, @salary_date,
          @shift_id, @salary_type, @salary_rate, @bank_name, @account_number, @ifsc_code,
          @uan_number, @esic_number, @pan_number, @aadhaar_last4,
          @pf_applicable, @esi_applicable, @pt_applicable, @is_active
        )
      `).run(payload);

      const newId = Number(info.lastInsertRowid);
      if (payload.shift_id) {
        this.recordShiftHistory(newId, payload.shift_id, {
          source: 'initial',
          notes: 'Initial shift assigned on joining',
          effectiveFrom: joiningDate,
          changedBy: performedBy
        });
      }
      if (deviceUserId) {
        db.prepare('UPDATE raw_punches SET employee_id = ? WHERE device_user_id = ? AND employee_id IS NULL')
          .run(newId, deviceUserId);
      }
      return this.getById(newId);
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint failed: employees.emp_code')) {
        throw new Error(`Employee ID "${empCode}" already exists.`);
      }
      if (String(err.message).includes('UNIQUE constraint failed: employees.device_user_id')) {
        throw new Error(`Device User ID "${deviceUserId}" is already mapped to another employee.`);
      }
      throw err;
    }
  }

  toggleActive(id, isActive) {
    this.dbManager.getDb().prepare(
      "UPDATE employees SET is_active = ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
    ).run(isActive ? 1 : 0, Number(id));
    return this.getById(Number(id));
  }

  bulkAssignShift(employeeIds, shiftId, performedBy = null) {
    const db = this.dbManager.getDb();
    const ids = Array.isArray(employeeIds) ? employeeIds.map(Number).filter(Boolean) : [];
    if (ids.length === 0) throw new Error('Select at least one employee.');
    const sId = shiftId ? Number(shiftId) : null;
    const getOld = db.prepare('SELECT shift_id FROM employees WHERE id = ?');
    const stmt = db.prepare("UPDATE employees SET shift_id = ?, updated_at = datetime('now', 'localtime') WHERE id = ?");
    const tx = db.transaction(() => {
      for (const id of ids) {
        const old = getOld.get(id);
        stmt.run(sId, id);
        if (sId && (!old || Number(old.shift_id) !== sId)) {
          this.recordShiftHistory(id, sId, {
            source: 'bulk_assign',
            notes: 'Bulk shift assignment',
            changedBy: performedBy
          });
        }
      }
    });
    tx();
    return { updated: ids.length };
  }

  getEmployeeProfileHistory(employeeId) {
    const db = this.dbManager.getDb();
    const empId = Number(employeeId);
    const employee = db.prepare(`
      SELECT e.*, s.name AS shift_name, s.start_time AS shift_start, s.end_time AS shift_end,
             s.is_overnight AS shift_is_overnight, s.allowance_per_day AS shift_allowance_per_day,
             s.break_minutes AS shift_break_minutes, s.grace_minutes AS shift_grace_minutes
      FROM employees e
      LEFT JOIN shifts s ON s.id = e.shift_id
      WHERE e.id = ?
    `).get(empId);
    if (!employee) throw new Error('Employee not found.');

    const stats = db.prepare(`
      SELECT
        SUM(CASE WHEN status IN ('present', 'late', 'missing_punch') THEN 1 ELSE 0 END) AS present_days,
        SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_days,
        SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) AS late_days,
        SUM(CASE WHEN missing_punch_flag = 1 THEN 1 ELSE 0 END) AS missing_days,
        COALESCE(SUM(worked_minutes), 0) AS total_worked_minutes,
        COALESCE(SUM(overtime_minutes), 0) AS total_ot_minutes
      FROM attendance_days
      WHERE employee_id = ?
    `).get(empId);

    const shiftHistory = db.prepare(`
      SELECT h.*, u.full_name AS changed_by_name
      FROM employee_shift_history h
      LEFT JOIN users u ON u.id = h.changed_by
      WHERE h.employee_id = ?
      ORDER BY h.changed_at DESC, h.id DESC
    `).all(empId);

    const attendanceHistory = db.prepare(`
      SELECT a.*, s.name AS shift_name
      FROM attendance_days a
      LEFT JOIN shifts s ON s.id = a.shift_id
      WHERE a.employee_id = ?
      ORDER BY a.work_date DESC
      LIMIT 60
    `).all(empId);

    const leaves = db.prepare(`
      SELECT l.*, u.full_name AS approved_by_name
      FROM leaves l
      LEFT JOIN users u ON u.id = l.approved_by
      WHERE l.employee_id = ?
      ORDER BY l.start_date DESC, l.id DESC
    `).all(empId);

    const gatePasses = db.prepare(`
      SELECT g.*, u.full_name AS approved_by_name
      FROM gate_passes g
      LEFT JOIN users u ON u.id = g.approved_by
      WHERE g.employee_id = ?
      ORDER BY g.pass_date DESC, g.id DESC
    `).all(empId);

    const payrollHistory = db.prepare(`
      SELECT pi.*, pr.status AS run_status, pr.locked_at
      FROM payroll_items pi
      JOIN payroll_runs pr ON pr.id = pi.payroll_run_id
      WHERE pi.employee_id = ?
      ORDER BY pi.payroll_month DESC
    `).all(empId);

    const auditLogs = db.prepare(`
      SELECT l.*, u.full_name AS performed_by_name
      FROM attendance_audit_log l
      LEFT JOIN users u ON u.id = l.performed_by
      WHERE l.employee_id = ?
      ORDER BY l.performed_at DESC, l.id DESC
      LIMIT 100
    `).all(empId);

    return {
      employee,
      stats: {
        present_days: Number((stats && stats.present_days) || 0),
        absent_days: Number((stats && stats.absent_days) || 0),
        late_days: Number((stats && stats.late_days) || 0),
        missing_days: Number((stats && stats.missing_days) || 0),
        total_worked_hours: Math.round((Number((stats && stats.total_worked_minutes) || 0) / 60) * 100) / 100,
        total_ot_hours: Math.round((Number((stats && stats.total_ot_minutes) || 0) / 60) * 100) / 100
      },
      shiftHistory,
      attendanceHistory,
      leaves,
      gatePasses,
      payrollHistory,
      auditLogs
    };
  }

  importFromCsv(csvContent) {
    const lines = String(csvContent || '').replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) throw new Error('CSV must include a header row and at least one employee row.');

    const splitLine = (line) => line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
    const headers = splitLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
    const defaultShift = this.dbManager.getDb().prepare('SELECT id FROM shifts WHERE is_active = 1 ORDER BY id LIMIT 1').get();

    let created = 0;
    const errors = [];

    for (let i = 1; i < lines.length; i++) {
      const vals = splitLine(lines[i]);
      const row = {};
      headers.forEach((h, idx) => { row[h] = vals[idx] || ''; });
      try {
        this.save({
          emp_code: row.emp_code || row.employee_id || row.id,
          device_user_id: row.device_user_id || row.device_id || '',
          full_name: row.full_name || row.name,
          gender: row.gender || '',
          employment_type: row.employment_type || row.category || 'Permanent',
          department: row.department || 'General',
          designation: row.designation || 'Staff',
          phone: row.phone || '',
          email: row.email || '',
          address: row.address || '',
          boarding_place: row.boarding_place || row.boarding_point || '',
          bus_no: row.bus_no || row.bus_number || '',
          joining_date: row.joining_date || new Date().toISOString().slice(0, 10),
          salary_date: row.salary_date || '',
          shift_id: defaultShift ? defaultShift.id : null,
          salary_type: (row.salary_type || '').toLowerCase() === 'hourly' ? 'hourly' : 'monthly',
          salary_rate: Number(row.salary_rate || row.rate || 0),
          bank_name: row.bank_name || '',
          account_number: row.account_number || '',
          ifsc_code: row.ifsc_code || '',
          uan_number: row.uan_number || '',
          esic_number: row.esic_number || ''
        });
        created += 1;
      } catch (err) {
        errors.push(`Row ${i + 1}: ${err.message}`);
      }
    }
    return { created, errors };
  }
}

module.exports = { EmployeeService };
