'use strict';

const { getMonthDateRange } = require('./attendance-engine');
const { calculateEmployeePayroll, round2 } = require('./payroll-engine');

class PayrollService {
  constructor(dbManager, settingsService, attendanceService) {
    this.dbManager = dbManager;
    this.settingsService = settingsService;
    this.attendanceService = attendanceService;
  }

  getRun(payrollMonth) {
    const db = this.dbManager.getDb();
    const run = db.prepare(`
      SELECT r.*, u.full_name AS locked_by_name
      FROM payroll_runs r
      LEFT JOIN users u ON u.id = r.locked_by
      WHERE r.payroll_month = ?
    `).get(payrollMonth);

    if (!run) return { run: null, items: [], adjustments: this.listAdjustments(payrollMonth) };

    const items = db.prepare(`
      SELECT * FROM payroll_items
      WHERE payroll_run_id = ?
      ORDER BY employee_id ASC
    `).all(run.id).map((item) => ({
      ...item,
      emp_snapshot: this.safeParse(item.emp_snapshot_json, {}),
      daily_breakdown: this.safeParse(item.daily_breakdown_json, [])
    }));

    return {
      run: {
        ...run,
        rules_snapshot: this.safeParse(run.rules_snapshot_json, {})
      },
      items,
      adjustments: this.listAdjustments(payrollMonth)
    };
  }

  listRuns() {
    return this.dbManager.getDb().prepare(`
      SELECT r.*, u.full_name AS locked_by_name
      FROM payroll_runs r
      LEFT JOIN users u ON u.id = r.locked_by
      ORDER BY r.payroll_month DESC
    `).all();
  }

  assertMonthUnlocked(payrollMonth) {
    const existing = this.dbManager.getDb()
      .prepare('SELECT id, status FROM payroll_runs WHERE payroll_month = ?')
      .get(payrollMonth);
    if (existing && existing.status === 'locked') {
      throw new Error(`Payroll for ${payrollMonth} is LOCKED. Later changes are blocked to protect finalized records.`);
    }
  }

  generatePayroll(payrollMonth) {
    if (!/^\d{4}-\d{2}$/.test(payrollMonth)) {
      throw new Error('Payroll month must use YYYY-MM format.');
    }

    this.assertMonthUnlocked(payrollMonth);

    const db = this.dbManager.getDb();
    const rules = this.settingsService.getRules();
    const { first, last } = getMonthDateRange(payrollMonth);

    // Ensure attendance days for this month are up to date
    this.attendanceService.recomputeRange(first, last);

    const employees = db.prepare('SELECT * FROM employees WHERE is_active = 1 ORDER BY emp_code ASC').all();
    const shiftRows = db.prepare('SELECT * FROM shifts').all();
    const shiftMap = new Map(shiftRows.map((s) => [s.id, s]));

    const holidayRows = db.prepare(
      'SELECT * FROM holidays WHERE holiday_date >= ? AND holiday_date <= ?'
    ).all(first, last);
    const holidayMap = new Map(holidayRows.map((h) => [h.holiday_date, h]));

    const attendanceRows = db.prepare(
      'SELECT * FROM attendance_days WHERE work_date >= ? AND work_date <= ? ORDER BY work_date ASC'
    ).all(first, last);
    const attByEmp = new Map();
    for (const row of attendanceRows) {
      if (!attByEmp.has(row.employee_id)) attByEmp.set(row.employee_id, []);
      attByEmp.get(row.employee_id).push(row);
    }

    const adjRows = this.listAdjustments(payrollMonth);
    const adjByEmp = new Map();
    for (const adj of adjRows) {
      if (!adjByEmp.has(adj.employee_id)) adjByEmp.set(adj.employee_id, []);
      adjByEmp.get(adj.employee_id).push(adj);
    }

    const computedItems = [];
    let heldCount = 0;
    let totalGross = 0;
    let totalDeductions = 0;
    let totalPfEmp = 0;
    let totalPfEmplr = 0;
    let totalEsiEmp = 0;
    let totalEsiEmplr = 0;
    let totalPt = 0;
    let totalNet = 0;

    for (const emp of employees) {
      const shift = emp.shift_id ? shiftMap.get(emp.shift_id) : null;
      const item = calculateEmployeePayroll({
        payrollMonth,
        employee: emp,
        shift,
        attendanceDays: attByEmp.get(emp.id) || [],
        holidayMap,
        adjustments: adjByEmp.get(emp.id) || [],
        rules
      });
      computedItems.push(item);
      if (item.held_for_review) heldCount += 1;
      totalGross += item.gross_pay;
      totalPfEmp += item.pf_employee;
      totalPfEmplr += item.pf_employer;
      totalEsiEmp += item.esi_employee;
      totalEsiEmplr += item.esi_employer;
      totalPt += item.pt_amount;
      totalDeductions += item.advances_total + item.deductions_total + item.pf_employee + item.esi_employee + item.pt_amount;
      totalNet += item.net_pay;
    }

    const tx = db.transaction(() => {
      let run = db.prepare('SELECT id FROM payroll_runs WHERE payroll_month = ?').get(payrollMonth);
      if (run) {
        db.prepare(`
          UPDATE payroll_runs SET
            rules_snapshot_json = ?,
            total_employees = ?,
            held_count = ?,
            total_gross = ?,
            total_deductions = ?,
            total_pf_employee = ?,
            total_pf_employer = ?,
            total_esi_employee = ?,
            total_esi_employer = ?,
            total_pt = ?,
            total_net = ?,
            updated_at = datetime('now', 'localtime')
          WHERE id = ?
        `).run(
          JSON.stringify(rules),
          computedItems.length,
          heldCount,
          round2(totalGross),
          round2(totalDeductions),
          round2(totalPfEmp),
          round2(totalPfEmplr),
          round2(totalEsiEmp),
          round2(totalEsiEmplr),
          round2(totalPt),
          round2(totalNet),
          run.id
        );
        db.prepare('DELETE FROM payroll_items WHERE payroll_run_id = ?').run(run.id);
      } else {
        const info = db.prepare(`
          INSERT INTO payroll_runs (
            payroll_month, status, rules_snapshot_json, total_employees,
            held_count, total_gross, total_deductions,
            total_pf_employee, total_pf_employer, total_esi_employee, total_esi_employer,
            total_pt, total_net
          ) VALUES (?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          payrollMonth,
          JSON.stringify(rules),
          computedItems.length,
          heldCount,
          round2(totalGross),
          round2(totalDeductions),
          round2(totalPfEmp),
          round2(totalPfEmplr),
          round2(totalEsiEmp),
          round2(totalEsiEmplr),
          round2(totalPt),
          round2(totalNet)
        );
        run = { id: Number(info.lastInsertRowid) };
      }

      const insertItem = db.prepare(`
        INSERT INTO payroll_items (
          payroll_run_id, payroll_month, employee_id, emp_snapshot_json,
          working_days_in_month, present_days, absent_days, late_days,
          paid_holiday_days, paid_leave_days, unpaid_leave_days, weekly_off_days,
          missing_punch_days, held_for_review, standard_daily_hours, hourly_rate,
          regular_hours, overtime_hours, paid_leave_holiday_hours, payable_hours,
          regular_pay, basic_pay, hra_allowance_pay, overtime_pay, paid_leave_holiday_pay,
          shift_allowance_days, shift_allowance_pay, attendance_bonus,
          additions_total, advances_total,
          pf_employee, pf_employer, esi_employee, esi_employer, pt_amount,
          deductions_total, gross_pay, net_pay, daily_breakdown_json, notes
        ) VALUES (
          @payroll_run_id, @payroll_month, @employee_id, @emp_snapshot_json,
          @working_days_in_month, @present_days, @absent_days, @late_days,
          @paid_holiday_days, @paid_leave_days, @unpaid_leave_days, @weekly_off_days,
          @missing_punch_days, @held_for_review, @standard_daily_hours, @hourly_rate,
          @regular_hours, @overtime_hours, @paid_leave_holiday_hours, @payable_hours,
          @regular_pay, @basic_pay, @hra_allowance_pay, @overtime_pay, @paid_leave_holiday_pay,
          @shift_allowance_days, @shift_allowance_pay, @attendance_bonus,
          @additions_total, @advances_total,
          @pf_employee, @pf_employer, @esi_employee, @esi_employer, @pt_amount,
          @deductions_total, @gross_pay, @net_pay, @daily_breakdown_json, @notes
        )
      `);

      for (const item of computedItems) {
        insertItem.run({
          payroll_run_id: run.id,
          payroll_month: payrollMonth,
          employee_id: item.employee_id,
          emp_snapshot_json: JSON.stringify(item.emp_snapshot),
          working_days_in_month: item.working_days_in_month,
          present_days: item.present_days,
          absent_days: item.absent_days,
          late_days: item.late_days,
          paid_holiday_days: item.paid_holiday_days,
          paid_leave_days: item.paid_leave_days,
          unpaid_leave_days: item.unpaid_leave_days,
          weekly_off_days: item.weekly_off_days,
          missing_punch_days: item.missing_punch_days,
          held_for_review: item.held_for_review,
          standard_daily_hours: item.standard_daily_hours,
          hourly_rate: item.hourly_rate,
          regular_hours: item.regular_hours,
          overtime_hours: item.overtime_hours,
          paid_leave_holiday_hours: item.paid_leave_holiday_hours,
          payable_hours: item.payable_hours,
          regular_pay: item.regular_pay,
          basic_pay: item.basic_pay,
          hra_allowance_pay: item.hra_allowance_pay,
          overtime_pay: item.overtime_pay,
          paid_leave_holiday_pay: item.paid_leave_holiday_pay,
          shift_allowance_days: item.shift_allowance_days,
          shift_allowance_pay: item.shift_allowance_pay,
          attendance_bonus: item.attendance_bonus,
          additions_total: item.additions_total,
          advances_total: item.advances_total,
          pf_employee: item.pf_employee,
          pf_employer: item.pf_employer,
          esi_employee: item.esi_employee,
          esi_employer: item.esi_employer,
          pt_amount: item.pt_amount,
          deductions_total: item.deductions_total,
          gross_pay: item.gross_pay,
          net_pay: item.net_pay,
          daily_breakdown_json: JSON.stringify(item.daily_breakdown),
          notes: item.notes
        });
      }
    });
    tx();

    return this.getRun(payrollMonth);
  }

  lockPayroll(payrollMonth, user) {
    const db = this.dbManager.getDb();
    const run = db.prepare('SELECT * FROM payroll_runs WHERE payroll_month = ?').get(payrollMonth);
    if (!run) {
      throw new Error(`Generate payroll for ${payrollMonth} before locking.`);
    }
    if (run.status === 'locked') {
      throw new Error(`Payroll for ${payrollMonth} is already locked.`);
    }
    if (run.held_count > 0) {
      throw new Error(`Cannot lock payroll: ${run.held_count} employee(s) have missing punch days held for review.`);
    }

    db.prepare(`
      UPDATE payroll_runs SET
        status = 'locked',
        locked_by = ?,
        locked_at = datetime('now', 'localtime'),
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(user ? user.id : null, run.id);

    return this.getRun(payrollMonth);
  }

  listAdjustments(payrollMonth, employeeId = null) {
    const conditions = ['a.payroll_month = ?'];
    const params = [payrollMonth];
    if (employeeId) {
      conditions.push('a.employee_id = ?');
      params.push(Number(employeeId));
    }
    return this.dbManager.getDb().prepare(`
      SELECT a.*, e.emp_code, e.full_name, e.department, u.full_name AS created_by_name
      FROM payroll_adjustments a
      JOIN employees e ON e.id = a.employee_id
      LEFT JOIN users u ON u.id = a.created_by
      WHERE ${conditions.join(' AND ')}
      ORDER BY a.id DESC
    `).all(...params);
  }

  addAdjustment(data, user) {
    const payrollMonth = String(data.payroll_month || '').trim();
    if (!/^\d{4}-\d{2}$/.test(payrollMonth)) {
      throw new Error('Valid payroll month (YYYY-MM) is required.');
    }
    this.assertMonthUnlocked(payrollMonth);

    const employeeId = Number(data.employee_id);
    if (!employeeId) throw new Error('Employee is required.');

    const adjType = ['advance', 'addition', 'deduction'].includes(data.adj_type)
      ? data.adj_type
      : null;
    if (!adjType) throw new Error('Adjustment type must be advance, addition, or deduction.');

    const title = String(data.title || '').trim();
    if (!title) throw new Error('Title / description is required.');

    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Amount must be greater than zero.');
    }

    const db = this.dbManager.getDb();
    db.prepare(`
      INSERT INTO payroll_adjustments (employee_id, payroll_month, adj_type, title, amount, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(employeeId, payrollMonth, adjType, title, round2(amount), String(data.notes || '').trim(), user ? user.id : null);

    const existing = db.prepare('SELECT status FROM payroll_runs WHERE payroll_month = ?').get(payrollMonth);
    if (existing && existing.status === 'draft') {
      return this.generatePayroll(payrollMonth);
    }
    return this.getRun(payrollMonth);
  }

  deleteAdjustment(id) {
    const db = this.dbManager.getDb();
    const adj = db.prepare('SELECT * FROM payroll_adjustments WHERE id = ?').get(Number(id));
    if (!adj) throw new Error('Adjustment not found.');
    this.assertMonthUnlocked(adj.payroll_month);

    db.prepare('DELETE FROM payroll_adjustments WHERE id = ?').run(adj.id);

    const existing = db.prepare('SELECT status FROM payroll_runs WHERE payroll_month = ?').get(adj.payroll_month);
    if (existing && existing.status === 'draft') {
      return this.generatePayroll(adj.payroll_month);
    }
    return this.getRun(adj.payroll_month);
  }

  safeParse(str, fallback) {
    try {
      return JSON.parse(str || '');
    } catch (_err) {
      return fallback;
    }
  }
}

module.exports = { PayrollService };
