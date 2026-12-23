'use strict';

const { getMonthDateRange } = require('./attendance-engine');
const { round2 } = require('./payroll-engine');

function fmtDuration(minutes) {
  const total = Math.max(0, Math.round(Number(minutes || 0)));
  if (total === 0) return '0m';
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function fmtTime12(dtOrTime) {
  if (!dtOrTime) return '-';
  const m = String(dtOrTime).match(/(\d{1,2}):(\d{2})/);
  if (!m) return String(dtOrTime);
  let h = Number(m[1]);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${String(h).padStart(2, '0')}:${m[2]} ${ampm}`;
}

class ReportService {
  constructor(dbManager, settingsService, attendanceService, payrollService) {
    this.dbManager = dbManager;
    this.settingsService = settingsService;
    this.attendanceService = attendanceService;
    this.payrollService = payrollService;
  }

  matchesBoarding(empBoarding, filterVal) {
    if (!filterVal || filterVal === 'all') return true;
    const clean = String(empBoarding || '').trim();
    if (filterVal === '__none__') return clean === '';
    return clean.toLowerCase() === String(filterVal).trim().toLowerCase();
  }

  getLiveTransportMap() {
    const rows = this.dbManager.getDb().prepare('SELECT id, boarding_place, bus_no FROM employees').all();
    return new Map(rows.map((r) => [Number(r.id), { boarding_place: r.boarding_place || '', bus_no: r.bus_no || '' }]));
  }

  getDailyReport(date, { boardingPlace = '' } = {}) {
    const rows = this.attendanceService.getDailyAttendance(date, { boardingPlace });
    return {
      type: 'daily',
      title: `Daily Attendance Report — ${date}`,
      company: this.settingsService.getCompanyInfo(),
      meta: { date, boardingPlace },
      columns: [
        { key: 'emp_code', label: 'Emp ID' },
        { key: 'full_name', label: 'Employee Name' },
        { key: 'department', label: 'Department' },
        { key: 'boarding_place', label: 'Boarding Point' },
        { key: 'bus_no', label: 'Bus No' },
        { key: 'shift_name', label: 'Shift' },
        { key: 'first_in_fmt', label: 'First IN' },
        { key: 'last_out_fmt', label: 'Last OUT' },
        { key: 'worked_hours', label: 'Worked' },
        { key: 'ot_hours', label: 'OT' },
        { key: 'late_minutes', label: 'Late (m)' },
        { key: 'status_label', label: 'Status' },
        { key: 'notes', label: 'Notes' }
      ],
      rows: rows.map((r) => ({
        emp_code: r.emp_code,
        full_name: r.full_name,
        department: r.department,
        boarding_place: r.boarding_place || '-',
        bus_no: r.bus_no || '-',
        shift_name: r.shift_name || '-',
        first_in_fmt: r.first_in ? fmtTime12(r.first_in) : '-',
        last_out_fmt: r.last_out ? fmtTime12(r.last_out) : '-',
        worked_hours: fmtDuration(r.worked_minutes),
        ot_hours: r.overtime_minutes > 0 ? fmtDuration(r.overtime_minutes) : '-',
        late_minutes: r.late_minutes > 0 ? `${r.late_minutes}m` : '-',
        status_label: r.status.replace(/_/g, ' ').toUpperCase(),
        notes: r.notes || ''
      }))
    };
  }

  getMonthlyReport(month, { boardingPlace = '' } = {}) {
    const { first, last } = getMonthDateRange(month);
    if (!this.attendanceService.isMonthLocked(month)) {
      this.attendanceService.recomputeRange(first, last);
    }

    const extraWhere = [];
    const params = [first, last];
    if (boardingPlace && boardingPlace !== 'all') {
      if (boardingPlace === '__none__') extraWhere.push("COALESCE(TRIM(e.boarding_place), '') = ''");
      else { extraWhere.push('e.boarding_place = ? COLLATE NOCASE'); params.push(boardingPlace); }
    }
    const bpClause = extraWhere.length ? `AND ${extraWhere.join(' AND ')}` : '';

    const rows = this.dbManager.getDb().prepare(`
      SELECT
        e.emp_code, e.full_name, e.department, e.boarding_place, e.bus_no, s.name AS shift_name,
        SUM(CASE WHEN a.status IN ('present', 'late', 'missing_punch') THEN 1 ELSE 0 END) AS present_days,
        SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) AS absent_days,
        SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) AS late_days,
        SUM(CASE WHEN a.status = 'holiday' THEN 1 ELSE 0 END) AS holidays,
        SUM(CASE WHEN a.status = 'paid_leave' THEN 1 ELSE 0 END) AS paid_leaves,
        SUM(CASE WHEN a.status = 'unpaid_leave' THEN 1 ELSE 0 END) AS unpaid_leaves,
        SUM(CASE WHEN a.missing_punch_flag = 1 THEN 1 ELSE 0 END) AS missing_punches,
        SUM(a.worked_minutes) AS total_worked_mins,
        SUM(a.overtime_minutes) AS total_ot_mins,
        SUM(a.late_minutes) AS total_late_mins
      FROM attendance_days a
      JOIN employees e ON e.id = a.employee_id
      LEFT JOIN shifts s ON s.id = a.shift_id
      WHERE a.work_date >= ? AND a.work_date <= ? ${bpClause}
      GROUP BY e.id
      ORDER BY e.emp_code ASC
    `).all(...params);

    return {
      type: 'monthly',
      title: `Monthly Attendance Summary — ${month}`,
      company: this.settingsService.getCompanyInfo(),
      meta: { month, boardingPlace },
      columns: [
        { key: 'emp_code', label: 'Emp ID' },
        { key: 'full_name', label: 'Employee Name' },
        { key: 'department', label: 'Dept' },
        { key: 'boarding_place', label: 'Boarding Point' },
        { key: 'bus_no', label: 'Bus No' },
        { key: 'present_days', label: 'Present' },
        { key: 'absent_days', label: 'Absent' },
        { key: 'late_days', label: 'Late Days' },
        { key: 'holidays', label: 'Holidays' },
        { key: 'paid_leaves', label: 'Paid Leave' },
        { key: 'unpaid_leaves', label: 'Unpaid' },
        { key: 'missing_punches', label: 'Missing' },
        { key: 'worked_hours', label: 'Worked' },
        { key: 'ot_hours', label: 'OT' }
      ],
      rows: rows.map((r) => ({
        ...r,
        boarding_place: r.boarding_place || '-',
        bus_no: r.bus_no || '-',
        worked_hours: fmtDuration(r.total_worked_mins),
        ot_hours: r.total_ot_mins > 0 ? fmtDuration(r.total_ot_mins) : '-'
      }))
    };
  }

  getLateReport(month, { boardingPlace = '' } = {}) {
    const { first, last } = getMonthDateRange(month);
    const params = [first, last];
    let bpClause = '';
    if (boardingPlace && boardingPlace !== 'all') {
      if (boardingPlace === '__none__') bpClause = "AND COALESCE(TRIM(e.boarding_place), '') = ''";
      else { bpClause = 'AND e.boarding_place = ? COLLATE NOCASE'; params.push(boardingPlace); }
    }
    const rows = this.dbManager.getDb().prepare(`
      SELECT a.work_date, e.emp_code, e.full_name, e.department, e.boarding_place, e.bus_no,
             s.name AS shift_name, s.start_time AS shift_start,
             a.first_in, a.late_minutes, a.worked_minutes
      FROM attendance_days a
      JOIN employees e ON e.id = a.employee_id
      LEFT JOIN shifts s ON s.id = a.shift_id
      WHERE a.work_date >= ? AND a.work_date <= ? AND a.late_minutes > 0 ${bpClause}
      ORDER BY a.work_date DESC, e.emp_code ASC
    `).all(...params);

    return {
      type: 'late',
      title: `Late Arrival Report — ${month}`,
      company: this.settingsService.getCompanyInfo(),
      meta: { month, boardingPlace },
      columns: [
        { key: 'work_date', label: 'Date' },
        { key: 'emp_code', label: 'Emp ID' },
        { key: 'full_name', label: 'Employee Name' },
        { key: 'department', label: 'Department' },
        { key: 'boarding_place', label: 'Boarding Point' },
        { key: 'bus_no', label: 'Bus No' },
        { key: 'shift_start', label: 'Shift Start' },
        { key: 'first_in_fmt', label: 'Actual IN' },
        { key: 'late_minutes', label: 'Late' },
        { key: 'worked_hours', label: 'Worked' }
      ],
      rows: rows.map((r) => ({
        work_date: r.work_date,
        emp_code: r.emp_code,
        full_name: r.full_name,
        department: r.department,
        boarding_place: r.boarding_place || '-',
        bus_no: r.bus_no || '-',
        shift_start: r.shift_start ? fmtTime12(r.shift_start) : '-',
        first_in_fmt: r.first_in ? fmtTime12(r.first_in) : '-',
        late_minutes: `${r.late_minutes}m`,
        worked_hours: fmtDuration(r.worked_minutes)
      }))
    };
  }

  getOvertimeReport(month, { boardingPlace = '' } = {}) {
    const { first, last } = getMonthDateRange(month);
    const params = [first, last];
    let bpClause = '';
    if (boardingPlace && boardingPlace !== 'all') {
      if (boardingPlace === '__none__') bpClause = "AND COALESCE(TRIM(e.boarding_place), '') = ''";
      else { bpClause = 'AND e.boarding_place = ? COLLATE NOCASE'; params.push(boardingPlace); }
    }
    const rows = this.dbManager.getDb().prepare(`
      SELECT a.work_date, e.emp_code, e.full_name, e.department, e.boarding_place, e.bus_no,
             s.name AS shift_name, a.first_in, a.last_out,
             a.worked_minutes, a.regular_minutes, a.overtime_minutes
      FROM attendance_days a
      JOIN employees e ON e.id = a.employee_id
      LEFT JOIN shifts s ON s.id = a.shift_id
      WHERE a.work_date >= ? AND a.work_date <= ? AND a.overtime_minutes > 0 ${bpClause}
      ORDER BY a.work_date DESC, e.emp_code ASC
    `).all(...params);

    return {
      type: 'overtime',
      title: `Overtime Report — ${month}`,
      company: this.settingsService.getCompanyInfo(),
      meta: { month, boardingPlace },
      columns: [
        { key: 'work_date', label: 'Date' },
        { key: 'emp_code', label: 'Emp ID' },
        { key: 'full_name', label: 'Employee Name' },
        { key: 'department', label: 'Department' },
        { key: 'boarding_place', label: 'Boarding Point' },
        { key: 'bus_no', label: 'Bus No' },
        { key: 'first_in_fmt', label: 'IN' },
        { key: 'last_out_fmt', label: 'OUT' },
        { key: 'worked_hours', label: 'Worked' },
        { key: 'regular_hours', label: 'Regular' },
        { key: 'ot_hours', label: 'OT' }
      ],
      rows: rows.map((r) => ({
        work_date: r.work_date,
        emp_code: r.emp_code,
        full_name: r.full_name,
        department: r.department,
        boarding_place: r.boarding_place || '-',
        bus_no: r.bus_no || '-',
        first_in_fmt: r.first_in ? fmtTime12(r.first_in) : '-',
        last_out_fmt: r.last_out ? fmtTime12(r.last_out) : '-',
        worked_hours: fmtDuration(r.worked_minutes),
        regular_hours: fmtDuration(r.regular_minutes),
        ot_hours: fmtDuration(r.overtime_minutes)
      }))
    };
  }

  getSalaryRegister(month, { boardingPlace = '' } = {}) {
    const data = this.payrollService.getRun(month);
    const company = this.settingsService.getCompanyInfo();
    if (!data.run) {
      throw new Error(`No payroll run found for ${month}. Generate payroll first.`);
    }
    const transportMap = this.getLiveTransportMap();
    const filtered = data.items.filter((item) => {
      const live = transportMap.get(Number(item.employee_id)) || {};
      const bp = item.emp_snapshot.boarding_place || live.boarding_place || '';
      return this.matchesBoarding(bp, boardingPlace);
    });

    return {
      type: 'salary_register',
      title: `Salary Register — ${month} (${data.run.status.toUpperCase()})`,
      company,
      meta: { month, status: data.run.status, lockedAt: data.run.locked_at, boardingPlace },
      columns: [
        { key: 'emp_code', label: 'Emp ID' },
        { key: 'full_name', label: 'Employee Name' },
        { key: 'boarding_place', label: 'Boarding Point' },
        { key: 'bus_no', label: 'Bus No' },
        { key: 'salary_type', label: 'Type' },
        { key: 'payable_hours', label: 'Payable (h)' },
        { key: 'regular_pay', label: 'Reg Pay' },
        { key: 'overtime_pay', label: 'OT Pay' },
        { key: 'holiday_leave_pay', label: 'Hol/Leave' },
        { key: 'shift_allowance_pay', label: 'Shift Allw' },
        { key: 'attendance_bonus', label: 'Att Bonus' },
        { key: 'gross_pay', label: 'Gross' },
        { key: 'pf_employee', label: 'PF' },
        { key: 'esi_employee', label: 'ESI' },
        { key: 'pt_amount', label: 'PT' },
        { key: 'adv_other_ded', label: 'Adv/Ded' },
        { key: 'net_pay', label: 'Net Pay' },
        { key: 'review_flag', label: 'Status' }
      ],
      rows: filtered.map((item) => {
        const live = transportMap.get(Number(item.employee_id)) || {};
        return {
          emp_code: item.emp_snapshot.emp_code,
          full_name: item.emp_snapshot.full_name,
          boarding_place: item.emp_snapshot.boarding_place || live.boarding_place || '-',
          bus_no: item.emp_snapshot.bus_no || live.bus_no || '-',
          salary_type: String(item.emp_snapshot.salary_type || '').toUpperCase(),
          payable_hours: item.payable_hours,
          regular_pay: item.regular_pay,
          overtime_pay: item.overtime_pay,
          holiday_leave_pay: item.paid_leave_holiday_pay,
          shift_allowance_pay: item.shift_allowance_pay || 0,
          attendance_bonus: item.attendance_bonus || 0,
          gross_pay: item.gross_pay,
          pf_employee: item.pf_employee || 0,
          esi_employee: item.esi_employee || 0,
          pt_amount: item.pt_amount || 0,
          adv_other_ded: round2(Number(item.advances_total || 0) + Number(item.deductions_total || 0)),
          net_pay: item.net_pay,
          review_flag: item.held_for_review ? 'HELD' : data.run.status.toUpperCase()
        };
      }),
      totals: {
        gross: round2(filtered.reduce((s, i) => s + Number(i.gross_pay || 0), 0)),
        deductions: round2(filtered.reduce((s, i) => s + Number(i.advances_total || 0) + Number(i.deductions_total || 0) + Number(i.pf_employee || 0) + Number(i.esi_employee || 0) + Number(i.pt_amount || 0), 0)),
        net: round2(filtered.reduce((s, i) => s + Number(i.net_pay || 0), 0))
      }
    };
  }

  getBankTransferReport(month, { boardingPlace = '' } = {}) {
    const data = this.payrollService.getRun(month);
    const company = this.settingsService.getCompanyInfo();
    if (!data.run) {
      throw new Error(`No payroll run found for ${month}. Generate payroll first.`);
    }
    const transportMap = this.getLiveTransportMap();
    const filtered = data.items.filter((item) => {
      const live = transportMap.get(Number(item.employee_id)) || {};
      const bp = item.emp_snapshot.boarding_place || live.boarding_place || '';
      return this.matchesBoarding(bp, boardingPlace);
    });

    return {
      type: 'bank_transfer',
      title: `Bank Transfer / NEFT Sheet — ${month} (${data.run.status.toUpperCase()})`,
      company,
      meta: { month, status: data.run.status, boardingPlace },
      columns: [
        { key: 'emp_code', label: 'Emp ID' },
        { key: 'full_name', label: 'Beneficiary Name' },
        { key: 'department', label: 'Department' },
        { key: 'boarding_place', label: 'Boarding Point' },
        { key: 'bus_no', label: 'Bus No' },
        { key: 'bank_name', label: 'Bank Name' },
        { key: 'account_number', label: 'Account Number' },
        { key: 'ifsc_code', label: 'IFSC Code' },
        { key: 'net_pay', label: `Net Amount (${company.currencySymbol})` },
        { key: 'status', label: 'Status' }
      ],
      rows: filtered.map((item) => {
        const live = transportMap.get(Number(item.employee_id)) || {};
        return {
          emp_code: item.emp_snapshot.emp_code,
          full_name: item.emp_snapshot.full_name,
          department: item.emp_snapshot.department,
          boarding_place: item.emp_snapshot.boarding_place || live.boarding_place || '-',
          bus_no: item.emp_snapshot.bus_no || live.bus_no || '-',
          bank_name: item.emp_snapshot.bank_name || '-',
          account_number: item.emp_snapshot.account_number || 'MISSING',
          ifsc_code: item.emp_snapshot.ifsc_code || '-',
          net_pay: item.net_pay,
          status: item.held_for_review ? 'HELD' : (item.emp_snapshot.account_number ? 'READY' : 'NO BANK A/C')
        };
      }),
      totals: {
        gross: round2(filtered.reduce((s, i) => s + Number(i.gross_pay || 0), 0)),
        deductions: round2(filtered.reduce((s, i) => s + Number(i.advances_total || 0) + Number(i.deductions_total || 0) + Number(i.pf_employee || 0) + Number(i.esi_employee || 0) + Number(i.pt_amount || 0), 0)),
        net: round2(filtered.reduce((s, i) => s + Number(i.net_pay || 0), 0))
      }
    };
  }

  getStatutoryReport(month, { boardingPlace = '' } = {}) {
    const data = this.payrollService.getRun(month);
    const company = this.settingsService.getCompanyInfo();
    if (!data.run) {
      throw new Error(`No payroll run found for ${month}. Generate payroll first.`);
    }
    const transportMap = this.getLiveTransportMap();
    const filtered = data.items.filter((item) => {
      const live = transportMap.get(Number(item.employee_id)) || {};
      const bp = item.emp_snapshot.boarding_place || live.boarding_place || '';
      return this.matchesBoarding(bp, boardingPlace);
    });

    return {
      type: 'statutory',
      title: `Statutory Compliance Summary (PF / ESI / PT) — ${month}`,
      company,
      meta: { month, status: data.run.status, boardingPlace },
      columns: [
        { key: 'emp_code', label: 'Emp ID' },
        { key: 'full_name', label: 'Employee Name' },
        { key: 'boarding_place', label: 'Boarding Point' },
        { key: 'bus_no', label: 'Bus No' },
        { key: 'uan_number', label: 'UAN (PF)' },
        { key: 'esic_number', label: 'ESIC No' },
        { key: 'basic_pay', label: 'Basic Wages' },
        { key: 'gross_pay', label: 'Gross Wages' },
        { key: 'pf_employee', label: 'PF (Emp)' },
        { key: 'pf_employer', label: 'PF (Emplr)' },
        { key: 'esi_employee', label: 'ESI (Emp)' },
        { key: 'esi_employer', label: 'ESI (Emplr)' },
        { key: 'pt_amount', label: 'PT' }
      ],
      rows: filtered.map((item) => {
        const live = transportMap.get(Number(item.employee_id)) || {};
        return {
          emp_code: item.emp_snapshot.emp_code,
          full_name: item.emp_snapshot.full_name,
          boarding_place: item.emp_snapshot.boarding_place || live.boarding_place || '-',
          bus_no: item.emp_snapshot.bus_no || live.bus_no || '-',
          uan_number: item.emp_snapshot.uan_number || '-',
          esic_number: item.emp_snapshot.esic_number || '-',
          basic_pay: item.basic_pay || 0,
          gross_pay: item.gross_pay,
          pf_employee: item.pf_employee || 0,
          pf_employer: item.pf_employer || 0,
          esi_employee: item.esi_employee || 0,
          esi_employer: item.esi_employer || 0,
          pt_amount: item.pt_amount || 0
        };
      }),
      totals: {
        gross: round2(filtered.reduce((s, i) => s + Number(i.gross_pay || 0), 0)),
        deductions: round2(filtered.reduce((s, i) => s + Number(i.pf_employee || 0) + Number(i.esi_employee || 0) + Number(i.pt_amount || 0), 0)),
        net: round2(filtered.reduce((s, i) => s + Number(i.pf_employee || 0) + Number(i.pf_employer || 0) + Number(i.esi_employee || 0) + Number(i.esi_employer || 0) + Number(i.pt_amount || 0), 0))
      }
    };
  }

  getPayslip(month, employeeId) {
    const data = this.payrollService.getRun(month);
    if (!data.run) {
      throw new Error(`No payroll run found for ${month}. Generate payroll first.`);
    }
    const item = data.items.find((i) => Number(i.employee_id) === Number(employeeId));
    if (!item) {
      throw new Error('Employee payslip not found in this payroll run.');
    }
    const adjustments = data.adjustments.filter((a) => Number(a.employee_id) === Number(employeeId));
    return {
      company: this.settingsService.getCompanyInfo(),
      run: data.run,
      item,
      adjustments
    };
  }
}

module.exports = { ReportService };
