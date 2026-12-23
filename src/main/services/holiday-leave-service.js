'use strict';

class HolidayLeaveService {
  constructor(dbManager) {
    this.dbManager = dbManager;
  }

  isMonthLocked(monthStr) {
    const row = this.dbManager.getDb()
      .prepare("SELECT status FROM payroll_runs WHERE payroll_month = ? AND status = 'locked'")
      .get(monthStr);
    return Boolean(row);
  }

  assertDateRangeUnlocked(startDate, endDate) {
    const startMonth = startDate.slice(0, 7);
    const endMonth = endDate.slice(0, 7);
    if (this.isMonthLocked(startMonth)) {
      throw new Error(`Payroll for ${startMonth} is locked. Changes affecting a locked month are not allowed.`);
    }
    if (endMonth !== startMonth && this.isMonthLocked(endMonth)) {
      throw new Error(`Payroll for ${endMonth} is locked. Changes affecting a locked month are not allowed.`);
    }
  }

  // ---- Holidays ----
  listHolidays(year) {
    const db = this.dbManager.getDb();
    if (year) {
      return db.prepare(
        'SELECT * FROM holidays WHERE holiday_date LIKE ? ORDER BY holiday_date ASC'
      ).all(`${year}-%`);
    }
    return db.prepare('SELECT * FROM holidays ORDER BY holiday_date ASC').all();
  }

  saveHoliday(data) {
    const db = this.dbManager.getDb();
    const date = String(data.holiday_date || '').trim();
    const name = String(data.name || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Holiday date must use YYYY-MM-DD format.');
    if (!name) throw new Error('Holiday name is required.');
    this.assertDateRangeUnlocked(date, date);

    const isPaid = data.is_paid === false || data.is_paid === 0 ? 0 : 1;
    const description = String(data.description || '').trim();

    if (data.id) {
      const existing = db.prepare('SELECT holiday_date FROM holidays WHERE id = ?').get(Number(data.id));
      if (existing) this.assertDateRangeUnlocked(existing.holiday_date, existing.holiday_date);
      db.prepare(`
        UPDATE holidays SET holiday_date = ?, name = ?, is_paid = ?, description = ?
        WHERE id = ?
      `).run(date, name, isPaid, description, Number(data.id));
      return db.prepare('SELECT * FROM holidays WHERE id = ?').get(Number(data.id));
    }

    const info = db.prepare(`
      INSERT INTO holidays (holiday_date, name, is_paid, description)
      VALUES (?, ?, ?, ?)
    `).run(date, name, isPaid, description);
    return db.prepare('SELECT * FROM holidays WHERE id = ?').get(info.lastInsertRowid);
  }

  deleteHoliday(id) {
    const db = this.dbManager.getDb();
    const existing = db.prepare('SELECT holiday_date FROM holidays WHERE id = ?').get(Number(id));
    if (!existing) throw new Error('Holiday not found.');
    this.assertDateRangeUnlocked(existing.holiday_date, existing.holiday_date);
    db.prepare('DELETE FROM holidays WHERE id = ?').run(Number(id));
    return { deleted: true };
  }

  // ---- Leaves ----
  listLeaves({ month = '', employeeId = null, boardingPlace = '' } = {}) {
    const conditions = [];
    const params = [];

    if (employeeId) {
      conditions.push('l.employee_id = ?');
      params.push(Number(employeeId));
    }
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      conditions.push('(l.start_date <= ? AND l.end_date >= ?)');
      params.push(`${month}-31`, `${month}-01`);
    }
    if (boardingPlace && boardingPlace !== 'all') {
      if (boardingPlace === '__none__') {
        conditions.push("COALESCE(TRIM(e.boarding_place), '') = ''");
      } else {
        conditions.push('e.boarding_place = ? COLLATE NOCASE');
        params.push(boardingPlace);
      }
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return this.dbManager.getDb().prepare(`
      SELECT l.*, e.emp_code, e.full_name, e.department, e.boarding_place, e.bus_no, u.full_name AS approved_by_name
      FROM leaves l
      JOIN employees e ON e.id = l.employee_id
      LEFT JOIN users u ON u.id = l.approved_by
      ${where}
      ORDER BY l.start_date DESC, l.id DESC
    `).all(...params);
  }

  saveLeave(data, performedByUserId) {
    const db = this.dbManager.getDb();
    const employeeId = Number(data.employee_id);
    const startDate = String(data.start_date || '').trim();
    const endDate = String(data.end_date || '').trim();
    const validLeaveTypes = new Set(['paid', 'unpaid', 'sick', 'casual', 'comp_off']);
    const leaveType = validLeaveTypes.has(data.leave_type) ? data.leave_type : 'paid';
    const reason = String(data.reason || '').trim();

    if (!employeeId) throw new Error('Employee is required.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      throw new Error('Start and end dates must use YYYY-MM-DD format.');
    }
    if (endDate < startDate) {
      throw new Error('End date cannot be earlier than start date.');
    }

    this.assertDateRangeUnlocked(startDate, endDate);

    const info = db.prepare(`
      INSERT INTO leaves (employee_id, start_date, end_date, leave_type, reason, approved_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(employeeId, startDate, endDate, leaveType, reason, performedByUserId || null);

    return db.prepare(`
      SELECT l.*, e.emp_code, e.full_name
      FROM leaves l JOIN employees e ON e.id = l.employee_id
      WHERE l.id = ?
    `).get(info.lastInsertRowid);
  }

  deleteLeave(id) {
    const db = this.dbManager.getDb();
    const existing = db.prepare('SELECT start_date, end_date FROM leaves WHERE id = ?').get(Number(id));
    if (!existing) throw new Error('Leave entry not found.');
    this.assertDateRangeUnlocked(existing.start_date, existing.end_date);
    db.prepare('DELETE FROM leaves WHERE id = ?').run(Number(id));
    return { deleted: true };
  }

  // ---- Gate Passes (Short Leave / Official Out / Medical) ----
  listGatePasses({ month = '', date = '', employeeId = null, boardingPlace = '' } = {}) {
    const conditions = [];
    const params = [];
    if (employeeId) {
      conditions.push('g.employee_id = ?');
      params.push(Number(employeeId));
    }
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      conditions.push('g.pass_date = ?');
      params.push(date);
    } else if (month && /^\d{4}-\d{2}$/.test(month)) {
      conditions.push('g.pass_date LIKE ?');
      params.push(`${month}-%`);
    }
    if (boardingPlace && boardingPlace !== 'all') {
      if (boardingPlace === '__none__') {
        conditions.push("COALESCE(TRIM(e.boarding_place), '') = ''");
      } else {
        conditions.push('e.boarding_place = ? COLLATE NOCASE');
        params.push(boardingPlace);
      }
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return this.dbManager.getDb().prepare(`
      SELECT g.*, e.emp_code, e.full_name, e.department, e.boarding_place, e.bus_no, u.full_name AS approved_by_name
      FROM gate_passes g
      JOIN employees e ON e.id = g.employee_id
      LEFT JOIN users u ON u.id = g.approved_by
      ${where}
      ORDER BY g.pass_date DESC, g.id DESC
    `).all(...params);
  }

  saveGatePass(data, performedByUserId) {
    const db = this.dbManager.getDb();
    const employeeId = Number(data.employee_id);
    const passDate = String(data.pass_date || '').trim();
    const outTime = String(data.out_time || '').trim();
    const inTime = String(data.in_time || '').trim();
    const passType = ['official', 'personal', 'medical'].includes(data.pass_type) ? data.pass_type : 'official';
    const reason = String(data.reason || '').trim();

    if (!employeeId) throw new Error('Employee is required.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(passDate)) throw new Error('Valid pass date is required.');
    if (!/^\d{2}:\d{2}$/.test(outTime)) throw new Error('Out time (HH:MM) is required.');
    if (!reason) throw new Error('Reason is required for a gate pass.');

    let minutes = 0;
    if (inTime && /^\d{2}:\d{2}$/.test(inTime)) {
      const [oh, om] = outTime.split(':').map(Number);
      const [ih, im] = inTime.split(':').map(Number);
      minutes = Math.max(0, (ih * 60 + im) - (oh * 60 + om));
    }

    const info = db.prepare(`
      INSERT INTO gate_passes (employee_id, pass_date, out_time, in_time, pass_type, minutes, reason, approved_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(employeeId, passDate, outTime, inTime, passType, minutes, reason, performedByUserId || null);

    return db.prepare(`
      SELECT g.*, e.emp_code, e.full_name
      FROM gate_passes g JOIN employees e ON e.id = g.employee_id
      WHERE g.id = ?
    `).get(info.lastInsertRowid);
  }

  deleteGatePass(id) {
    this.dbManager.getDb().prepare('DELETE FROM gate_passes WHERE id = ?').run(Number(id));
    return { deleted: true };
  }
}

module.exports = { HolidayLeaveService };
