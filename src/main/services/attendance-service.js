'use strict';

const {
  addDays,
  formatDate,
  formatDateTime,
  parseDateTime,
  getDateRange,
  getMonthDateRange,
  computeAttendanceDay
} = require('./attendance-engine');

class AttendanceService {
  constructor(dbManager, settingsService) {
    this.dbManager = dbManager;
    this.settingsService = settingsService;
  }

  isMonthLocked(monthStr) {
    const row = this.dbManager.getDb()
      .prepare("SELECT status FROM payroll_runs WHERE payroll_month = ? AND status = 'locked'")
      .get(monthStr);
    return Boolean(row);
  }

  assertDateUnlocked(dateStr) {
    const monthStr = String(dateStr).slice(0, 7);
    if (this.isMonthLocked(monthStr)) {
      throw new Error(`Payroll for ${monthStr} is locked. Attendance changes for a locked month are not allowed.`);
    }
  }

  /**
   * Insert raw punches into SQLite, skipping duplicates.
   * Never clears device logs.
   */
  ingestPunches(punches, { source = 'device', deviceIp = '', performedBy = null } = {}) {
    const db = this.dbManager.getDb();
    const findEmp = db.prepare('SELECT id FROM employees WHERE device_user_id = ?');
    const findDup = db.prepare(
      'SELECT id FROM raw_punches WHERE device_user_id = ? AND punch_time = ? AND is_deleted = 0'
    );
    const insertPunch = db.prepare(`
      INSERT INTO raw_punches (
        device_user_id, employee_id, punch_time, punch_type, source, device_ip, raw_line, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let inserted = 0;
    let duplicates = 0;
    let unmapped = 0;
    const touchedDates = new Set();

    const tx = db.transaction(() => {
      for (const p of (punches || [])) {
        const deviceUserId = String(p.device_user_id || '').trim();
        const dt = parseDateTime(p.punch_time);
        if (!deviceUserId || !dt) continue;
        const punchTime = formatDateTime(dt);

        if (findDup.get(deviceUserId, punchTime)) {
          duplicates += 1;
          continue;
        }

        const emp = findEmp.get(deviceUserId);
        const empId = emp ? emp.id : null;
        if (!empId) unmapped += 1;

        const validTypes = new Set(['AUTO', 'IN', 'OUT', 'BREAK_OUT', 'BREAK_IN']);
        const punchType = validTypes.has(p.punch_type) ? p.punch_type : 'AUTO';

        insertPunch.run(
          deviceUserId,
          empId,
          punchTime,
          punchType,
          p.source || source,
          deviceIp || p.device_ip || '',
          String(p.raw_line || ''),
          performedBy || null
        );
        inserted += 1;

        const dateStr = punchTime.slice(0, 10);
        touchedDates.add(dateStr);
        // Also mark previous day in case of overnight shift punch-out
        touchedDates.add(addDays(dateStr, -1));
      }
    });
    tx();

    // Recompute affected unlocked dates
    const sortedDates = [...touchedDates].sort();
    for (const d of sortedDates) {
      if (!this.isMonthLocked(d.slice(0, 7))) {
        this.recomputeDate(d);
      }
    }

    return {
      total_read: (punches || []).length,
      inserted_count: inserted,
      duplicate_count: duplicates,
      unmapped_count: unmapped
    };
  }

  recomputeDate(workDate, employeeId = null) {
    return this.recomputeRange(workDate, workDate, employeeId);
  }

  recomputeMonth(monthStr, employeeId = null) {
    const { first, last } = getMonthDateRange(monthStr);
    return this.recomputeRange(first, last, employeeId);
  }

  recomputeRange(startDate, endDate, employeeId = null) {
    const db = this.dbManager.getDb();
    const rules = this.settingsService.getRules();
    const todayStr = formatDate(new Date());

    const employees = employeeId
      ? db.prepare('SELECT * FROM employees WHERE id = ?').all(Number(employeeId))
      : db.prepare('SELECT * FROM employees WHERE is_active = 1').all();

    if (employees.length === 0) return { recomputed: 0 };

    const shiftRows = db.prepare('SELECT * FROM shifts').all();
    const shiftMap = new Map(shiftRows.map((s) => [s.id, s]));

    const holidayRows = db.prepare(
      'SELECT * FROM holidays WHERE holiday_date >= ? AND holiday_date <= ?'
    ).all(startDate, endDate);
    const holidayMap = new Map(holidayRows.map((h) => [h.holiday_date, h]));

    const leaveRows = db.prepare(
      'SELECT * FROM leaves WHERE start_date <= ? AND end_date >= ?'
    ).all(endDate, startDate);

    // Pull punches with +/- 1 day buffer for overnight shifts
    const bufStart = `${addDays(startDate, -1)} 00:00:00`;
    const bufEnd = `${addDays(endDate, 1)} 23:59:59`;
    const punchRows = employeeId
      ? db.prepare(
        'SELECT * FROM raw_punches WHERE is_deleted = 0 AND employee_id = ? AND punch_time >= ? AND punch_time <= ? ORDER BY punch_time ASC'
      ).all(Number(employeeId), bufStart, bufEnd)
      : db.prepare(
        'SELECT * FROM raw_punches WHERE is_deleted = 0 AND employee_id IS NOT NULL AND punch_time >= ? AND punch_time <= ? ORDER BY punch_time ASC'
      ).all(bufStart, bufEnd);

    const punchesByEmp = new Map();
    for (const p of punchRows) {
      if (!punchesByEmp.has(p.employee_id)) punchesByEmp.set(p.employee_id, []);
      punchesByEmp.get(p.employee_id).push(p);
    }

    const leavesByEmp = new Map();
    for (const l of leaveRows) {
      if (!leavesByEmp.has(l.employee_id)) leavesByEmp.set(l.employee_id, []);
      leavesByEmp.get(l.employee_id).push(l);
    }

    const upsert = db.prepare(`
      INSERT INTO attendance_days (
        employee_id, work_date, shift_id, status, first_in, last_out, pairs_json,
        raw_worked_minutes, break_deducted_minutes, worked_minutes, regular_minutes,
        overtime_minutes, late_minutes, missing_punch_flag, manual_override_flag,
        is_currently_inside, notes, computed_at
      ) VALUES (
        @employee_id, @work_date, @shift_id, @status, @first_in, @last_out, @pairs_json,
        @raw_worked_minutes, @break_deducted_minutes, @worked_minutes, @regular_minutes,
        @overtime_minutes, @late_minutes, @missing_punch_flag, @manual_override_flag,
        @is_currently_inside, @notes, datetime('now', 'localtime')
      )
      ON CONFLICT(employee_id, work_date) DO UPDATE SET
        shift_id = excluded.shift_id,
        status = excluded.status,
        first_in = excluded.first_in,
        last_out = excluded.last_out,
        pairs_json = excluded.pairs_json,
        raw_worked_minutes = excluded.raw_worked_minutes,
        break_deducted_minutes = excluded.break_deducted_minutes,
        worked_minutes = excluded.worked_minutes,
        regular_minutes = excluded.regular_minutes,
        overtime_minutes = excluded.overtime_minutes,
        late_minutes = excluded.late_minutes,
        missing_punch_flag = excluded.missing_punch_flag,
        manual_override_flag = excluded.manual_override_flag,
        is_currently_inside = excluded.is_currently_inside,
        notes = excluded.notes,
        computed_at = datetime('now', 'localtime')
    `);

    const dates = getDateRange(startDate, endDate).filter((d) => !this.isMonthLocked(d.slice(0, 7)));
    let recomputed = 0;

    const tx = db.transaction(() => {
      for (const emp of employees) {
        const shift = emp.shift_id ? shiftMap.get(emp.shift_id) : null;
        const empPunches = punchesByEmp.get(emp.id) || [];
        const empLeaves = leavesByEmp.get(emp.id) || [];

        for (const workDate of dates) {
          const holiday = holidayMap.get(workDate) || null;
          const leave = empLeaves.find((l) => l.start_date <= workDate && l.end_date >= workDate) || null;

          const day = computeAttendanceDay({
            employee: emp,
            shift,
            workDate,
            punches: empPunches,
            holiday,
            leave,
            rules,
            todayStr
          });

          upsert.run({
            employee_id: day.employee_id,
            work_date: day.work_date,
            shift_id: day.shift_id,
            status: day.status,
            first_in: day.first_in,
            last_out: day.last_out,
            pairs_json: day.pairs_json,
            raw_worked_minutes: day.raw_worked_minutes,
            break_deducted_minutes: day.break_deducted_minutes,
            worked_minutes: day.worked_minutes,
            regular_minutes: day.regular_minutes,
            overtime_minutes: day.overtime_minutes,
            late_minutes: day.late_minutes,
            missing_punch_flag: day.missing_punch_flag,
            manual_override_flag: day.manual_override_flag,
            is_currently_inside: day.is_currently_inside,
            notes: day.notes
          });
          recomputed += 1;
        }
      }
    });
    tx();

    return { recomputed };
  }

  getDailyAttendance(workDate, { department = '', boardingPlace = '', onlyMissing = false } = {}) {
    const db = this.dbManager.getDb();
    if (!this.isMonthLocked(workDate.slice(0, 7))) {
      this.recomputeDate(workDate);
    }

    const conditions = ['a.work_date = ?'];
    const params = [workDate];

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
    if (onlyMissing) {
      conditions.push('a.missing_punch_flag = 1');
    }

    const rows = db.prepare(`
      SELECT
        a.*,
        e.emp_code,
        e.device_user_id,
        e.full_name,
        e.department,
        e.designation,
        e.salary_type,
        e.boarding_place,
        e.bus_no,
        s.name AS shift_name,
        s.start_time AS shift_start,
        s.end_time AS shift_end,
        s.is_overnight AS shift_is_overnight
      FROM attendance_days a
      JOIN employees e ON e.id = a.employee_id
      LEFT JOIN shifts s ON s.id = a.shift_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY e.emp_code ASC
    `).all(...params);

    return rows.map((r) => ({
      ...r,
      pairs: this.safeParseJson(r.pairs_json, [])
    }));
  }

  getEmployeeDayDetail(employeeId, workDate) {
    const db = this.dbManager.getDb();
    const emp = db.prepare(`
      SELECT e.*, s.name AS shift_name, s.start_time AS shift_start, s.end_time AS shift_end, s.is_overnight AS shift_is_overnight
      FROM employees e
      LEFT JOIN shifts s ON s.id = e.shift_id
      WHERE e.id = ?
    `).get(Number(employeeId));
    if (!emp) throw new Error('Employee not found.');

    const bufStart = `${addDays(workDate, -1)} 00:00:00`;
    const bufEnd = `${addDays(workDate, 1)} 23:59:59`;
    const punches = db.prepare(`
      SELECT * FROM raw_punches
      WHERE employee_id = ? AND is_deleted = 0 AND punch_time >= ? AND punch_time <= ?
      ORDER BY punch_time ASC
    `).all(Number(employeeId), bufStart, bufEnd);

    const day = db.prepare(
      'SELECT * FROM attendance_days WHERE employee_id = ? AND work_date = ?'
    ).get(Number(employeeId), workDate);

    const audits = db.prepare(`
      SELECT l.*, u.full_name AS performed_by_name, u.username AS performed_by_username
      FROM attendance_audit_log l
      LEFT JOIN users u ON u.id = l.performed_by
      WHERE l.employee_id = ? AND l.work_date = ?
      ORDER BY l.performed_at DESC, l.id DESC
    `).all(Number(employeeId), workDate);

    return {
      employee: emp,
      day: day ? { ...day, pairs: this.safeParseJson(day.pairs_json, []) } : null,
      punches,
      audits,
      locked: this.isMonthLocked(workDate.slice(0, 7))
    };
  }

  addManualPunch({ employeeId, workDate, punchTime, punchType = 'AUTO', reason }, user) {
    const db = this.dbManager.getDb();
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) throw new Error('A reason is required for manual attendance corrections.');

    const dt = parseDateTime(punchTime);
    if (!dt) throw new Error('Valid date/time (YYYY-MM-DD HH:MM or HH:MM:SS) is required.');
    const formatted = formatDateTime(dt);

    this.assertDateUnlocked(workDate);
    this.assertDateUnlocked(formatted.slice(0, 10));

    const emp = db.prepare('SELECT id, emp_code, device_user_id FROM employees WHERE id = ?').get(Number(employeeId));
    if (!emp) throw new Error('Employee not found.');

    const devId = emp.device_user_id || `MANUAL-${emp.emp_code}`;
    const existing = db.prepare(
      'SELECT id FROM raw_punches WHERE device_user_id = ? AND punch_time = ? AND is_deleted = 0'
    ).get(devId, formatted);
    if (existing) {
      throw new Error(`A punch already exists at ${formatted}.`);
    }

    const validTypes = new Set(['AUTO', 'IN', 'OUT', 'BREAK_OUT', 'BREAK_IN']);
    const pType = validTypes.has(punchType) ? punchType : 'AUTO';

    const beforeDay = db.prepare(
      'SELECT status, first_in, last_out, worked_minutes, missing_punch_flag FROM attendance_days WHERE employee_id = ? AND work_date = ?'
    ).get(emp.id, workDate);

    const info = db.prepare(`
      INSERT INTO raw_punches (device_user_id, employee_id, punch_time, punch_type, source, device_ip, raw_line, created_by)
      VALUES (?, ?, ?, ?, 'manual', '', ?, ?)
    `).run(devId, emp.id, formatted, pType, `Manual: ${cleanReason}`, user ? user.id : null);

    this.recomputeDate(workDate, emp.id);
    if (formatted.slice(0, 10) !== workDate) {
      this.recomputeDate(formatted.slice(0, 10), emp.id);
    }

    const afterDay = db.prepare(
      'SELECT status, first_in, last_out, worked_minutes, missing_punch_flag FROM attendance_days WHERE employee_id = ? AND work_date = ?'
    ).get(emp.id, workDate);

    db.prepare(`
      INSERT INTO attendance_audit_log (employee_id, work_date, action, before_json, after_json, reason, performed_by)
      VALUES (?, ?, 'add_punch', ?, ?, ?, ?)
    `).run(
      emp.id,
      workDate,
      JSON.stringify(beforeDay || {}),
      JSON.stringify({ punch_id: info.lastInsertRowid, punch_time: formatted, punch_type: pType, day: afterDay }),
      cleanReason,
      user ? user.id : null
    );

    return this.getEmployeeDayDetail(emp.id, workDate);
  }

  deletePunch({ punchId, workDate, reason }, user) {
    const db = this.dbManager.getDb();
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) throw new Error('A reason is required to remove a punch.');

    const punch = db.prepare('SELECT * FROM raw_punches WHERE id = ? AND is_deleted = 0').get(Number(punchId));
    if (!punch) throw new Error('Punch not found.');

    this.assertDateUnlocked(workDate);
    this.assertDateUnlocked(punch.punch_time.slice(0, 10));

    db.prepare('UPDATE raw_punches SET is_deleted = 1 WHERE id = ?').run(punch.id);

    if (punch.employee_id) {
      this.recomputeDate(workDate, punch.employee_id);
      const punchDate = punch.punch_time.slice(0, 10);
      if (punchDate !== workDate) this.recomputeDate(punchDate, punch.employee_id);

      db.prepare(`
        INSERT INTO attendance_audit_log (employee_id, work_date, action, before_json, after_json, reason, performed_by)
        VALUES (?, ?, 'delete_punch', ?, ?, ?, ?)
      `).run(
        punch.employee_id,
        workDate,
        JSON.stringify({ punch_id: punch.id, punch_time: punch.punch_time, source: punch.source }),
        JSON.stringify({ deleted: true }),
        cleanReason,
        user ? user.id : null
      );
      return this.getEmployeeDayDetail(punch.employee_id, workDate);
    }

    return { deleted: true };
  }

  getAuditLogs({ employeeId = null, month = '', limit = 200 } = {}) {
    const conditions = [];
    const params = [];

    if (employeeId) {
      conditions.push('l.employee_id = ?');
      params.push(Number(employeeId));
    }
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      conditions.push('l.work_date LIKE ?');
      params.push(`${month}-%`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(Math.min(500, Math.max(1, Number(limit || 200))));

    return this.dbManager.getDb().prepare(`
      SELECT l.*, e.emp_code, e.full_name, u.full_name AS performed_by_name
      FROM attendance_audit_log l
      JOIN employees e ON e.id = l.employee_id
      LEFT JOIN users u ON u.id = l.performed_by
      ${where}
      ORDER BY l.performed_at DESC, l.id DESC
      LIMIT ?
    `).all(...params);
  }

  getDashboardStats(workDate = formatDate(new Date()), { boardingPlace = '' } = {}) {
    const rows = this.getDailyAttendance(workDate, { boardingPlace });
    const db = this.dbManager.getDb();

    const bpFilterActive = Boolean(boardingPlace && boardingPlace !== 'all');
    let totalActive;
    if (bpFilterActive) {
      totalActive = boardingPlace === '__none__'
        ? db.prepare("SELECT COUNT(*) AS cnt FROM employees WHERE is_active = 1 AND COALESCE(TRIM(boarding_place), '') = ''").get().cnt
        : db.prepare('SELECT COUNT(*) AS cnt FROM employees WHERE is_active = 1 AND boarding_place = ? COLLATE NOCASE').get(boardingPlace).cnt;
    } else {
      totalActive = db.prepare('SELECT COUNT(*) AS cnt FROM employees WHERE is_active = 1').get().cnt;
    }
    const unmappedPunches = db.prepare('SELECT COUNT(DISTINCT device_user_id) AS cnt FROM raw_punches WHERE employee_id IS NULL AND is_deleted = 0').get().cnt;
    const lastSync = db.prepare('SELECT * FROM device_sync_logs ORDER BY id DESC LIMIT 1').get() || null;

    let present = 0;
    let absent = 0;
    let late = 0;
    let currentlyInside = 0;
    let missingPunch = 0;
    let onLeaveOrHoliday = 0;

    const insideList = [];
    const missingList = [];
    const lateList = [];

    for (const r of rows) {
      if (r.status === 'present') present += 1;
      else if (r.status === 'late') {
        present += 1;
        late += 1;
        lateList.push(r);
      } else if (r.status === 'absent') {
        absent += 1;
      } else if (r.status === 'missing_punch') {
        present += 1;
        missingPunch += 1;
        missingList.push(r);
      } else if (r.status === 'holiday' || r.status === 'paid_leave' || r.status === 'unpaid_leave') {
        onLeaveOrHoliday += 1;
      }

      if (r.is_currently_inside) {
        currentlyInside += 1;
        insideList.push(r);
      }
    }

    const categoryStats = db.prepare(`
      SELECT employment_type AS category, COUNT(*) AS cnt
      FROM employees
      WHERE is_active = 1
      GROUP BY employment_type
      ORDER BY cnt DESC
    `).all();

    const deptBreakdown = db.prepare(`
      SELECT e.department,
             COUNT(*) AS total,
             SUM(CASE WHEN a.status IN ('present', 'late', 'missing_punch') THEN 1 ELSE 0 END) AS present
      FROM employees e
      LEFT JOIN attendance_days a ON a.employee_id = e.id AND a.work_date = ?
      WHERE e.is_active = 1
      GROUP BY e.department
      ORDER BY e.department ASC
    `).all(workDate);

    const upcomingHolidays = db.prepare(
      'SELECT * FROM holidays WHERE holiday_date >= ? ORDER BY holiday_date ASC LIMIT 5'
    ).all(workDate);

    const todayGatePasses = db.prepare(
      'SELECT COUNT(*) AS cnt FROM gate_passes WHERE pass_date = ?'
    ).get(workDate).cnt;

    const boardingPlaces = db.prepare(`
      SELECT name FROM boarding_places
      UNION
      SELECT DISTINCT TRIM(boarding_place) AS name
      FROM employees
      WHERE boarding_place IS NOT NULL AND TRIM(boarding_place) <> ''
      ORDER BY name COLLATE NOCASE ASC
    `).all().map((r) => r.name);

    return {
      date: workDate,
      boardingPlace: boardingPlace || 'all',
      boardingPlaces,
      totalActive,
      present,
      absent,
      late,
      currentlyInside,
      missingPunch,
      onLeaveOrHoliday,
      unmappedDeviceUsers: unmappedPunches,
      categoryStats,
      deptBreakdown,
      upcomingHolidays,
      todayGatePasses,
      lastSync,
      insideList,
      missingList,
      lateList
    };
  }

  getUnmappedDeviceUsers() {
    return this.dbManager.getDb().prepare(`
      SELECT device_user_id, COUNT(*) AS punch_count, MIN(punch_time) AS first_seen, MAX(punch_time) AS last_seen
      FROM raw_punches
      WHERE employee_id IS NULL AND is_deleted = 0
      GROUP BY device_user_id
      ORDER BY last_seen DESC
    `).all();
  }

  safeParseJson(str, fallback) {
    try {
      return JSON.parse(str || '');
    } catch (_err) {
      return fallback;
    }
  }
}

module.exports = { AttendanceService };
