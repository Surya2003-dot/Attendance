'use strict';

const {
  getMonthDateRange,
  getDayOfWeek,
  parseWeeklyOffDays
} = require('./attendance-engine');

/**
 * Pure Manufacturing Payroll Calculation Engine (zero DB / Electron dependencies).
 * Implements all editable SURYA CODE salary & statutory compliance rules:
 *  - Worked hours = sum of IN-OUT pairs (minus fixed break only if not punched out)
 *  - Hourly employees: payable hours * hourly rate (+ OT multiplier)
 *  - Monthly employees: hourly rate = monthly salary / (working days in month * standard daily hours)
 *  - Standard day 8 hours; overtime after that at 1.5x (editable)
 *  - Paid holidays and paid leaves (paid/sick/casual/comp_off) count as standard hours
 *  - Late arrival NOT penalised separately by default (hours already reduce pay)
 *  - Shift / Night Allowance per shift worked (shift.allowance_per_day)
 *  - Optional Attendance Bonus (0 absent, 0 unpaid leave, 0 missing punch)
 *  - Basic / HRA-Other split for compliant payslips
 *  - Optional statutory deductions (PF, ESI, PT) honoring per-employee flags
 *  - Days with missing punch are held for review, never guessed
 */

function round2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

function round4(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 10000) / 10000;
}

function countWorkingDaysInMonth(monthStr, shift, rules = {}) {
  if (rules.working_days_mode === 'fixed') {
    const fixed = Number(rules.fixed_working_days_per_month || 26);
    return fixed > 0 ? fixed : 26;
  }

  const { first, totalDays } = getMonthDateRange(monthStr);
  const [y, m] = first.split('-').map(Number);
  const weeklyOff = parseWeeklyOffDays(shift ? shift.weekly_off_days : '[0]');
  let workingDays = 0;

  for (let d = 1; d <= totalDays; d++) {
    const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (!weeklyOff.includes(getDayOfWeek(dateStr))) {
      workingDays += 1;
    }
  }
  return Math.max(1, workingDays);
}

function calculateEmployeePayroll({
  payrollMonth,
  employee,
  shift,
  attendanceDays,
  holidayMap = new Map(),
  adjustments = [],
  rules = {}
}) {
  const stdDailyHours = Number(
    (shift && shift.standard_hours != null && shift.standard_hours !== '')
      ? shift.standard_hours
      : (rules.standard_daily_hours != null ? rules.standard_daily_hours : 8)
  );
  const otMultiplier = Number(rules.overtime_multiplier != null ? rules.overtime_multiplier : 1.5);
  const latePenaltyEnabled = rules.late_penalty_enabled === true || String(rules.late_penalty_enabled) === '1';
  const latePenaltyPerMin = Number(rules.late_penalty_per_minute || 0);
  const holdMissing = rules.hold_missing_punch_days !== false && String(rules.hold_missing_punch_days) !== '0';

  const shiftAllowancePerDay = shift ? Math.max(0, Number(shift.allowance_per_day || 0)) : 0;
  const basicPct = Math.min(100, Math.max(0, Number(rules.basic_salary_percent != null ? rules.basic_salary_percent : 50)));
  const attBonusEnabled = rules.attendance_bonus_enabled === true || String(rules.attendance_bonus_enabled) === '1';
  const attBonusAmount = Math.max(0, Number(rules.attendance_bonus_amount || 0));

  const pfEnabled = (rules.pf_enabled === true || String(rules.pf_enabled) === '1')
    && (employee.pf_applicable === undefined || employee.pf_applicable === 1 || employee.pf_applicable === true);
  const pfEmpPct = Number(rules.pf_employee_percent != null ? rules.pf_employee_percent : 12);
  const pfEmplrPct = Number(rules.pf_employer_percent != null ? rules.pf_employer_percent : 12);
  const pfCeiling = Math.max(0, Number(rules.pf_wage_ceiling != null ? rules.pf_wage_ceiling : 15000));

  const esiEnabled = (rules.esi_enabled === true || String(rules.esi_enabled) === '1')
    && (employee.esi_applicable === undefined || employee.esi_applicable === 1 || employee.esi_applicable === true);
  const esiEmpPct = Number(rules.esi_employee_percent != null ? rules.esi_employee_percent : 0.75);
  const esiEmplrPct = Number(rules.esi_employer_percent != null ? rules.esi_employer_percent : 3.25);
  const esiCeiling = Math.max(0, Number(rules.esi_wage_ceiling != null ? rules.esi_wage_ceiling : 21000));

  const ptEnabled = (rules.pt_enabled === true || String(rules.pt_enabled) === '1')
    && (employee.pt_applicable === undefined || employee.pt_applicable === 1 || employee.pt_applicable === true);
  const ptMinGross = Math.max(0, Number(rules.pt_min_gross != null ? rules.pt_min_gross : 15000));
  const ptFlatAmount = Math.max(0, Number(rules.pt_amount != null ? rules.pt_amount : 200));

  const workingDaysInMonth = countWorkingDaysInMonth(payrollMonth, shift, rules);
  const salaryRate = Number(employee.salary_rate || 0);
  const hourlyRate = employee.salary_type === 'hourly'
    ? round4(salaryRate)
    : round4(salaryRate / (workingDaysInMonth * stdDailyHours));

  let presentDays = 0;
  let absentDays = 0;
  let lateDays = 0;
  let totalLateMinutes = 0;
  let paidHolidayDays = 0;
  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let weeklyOffDays = 0;
  let missingPunchDays = 0;

  let regularMinutes = 0;
  let overtimeMinutes = 0;
  let paidLeaveHolidayMinutes = 0;

  const dailyBreakdown = [];

  for (const day of (attendanceDays || [])) {
    const holiday = holidayMap.get(day.work_date) || null;
    const isPaidHoliday = holiday && (holiday.is_paid === 1 || holiday.is_paid === true);
    let dayCreditMinutes = 0;
    let dayNote = day.notes || '';

    switch (day.status) {
      case 'present':
        presentDays += 1;
        regularMinutes += Number(day.regular_minutes || 0);
        overtimeMinutes += Number(day.overtime_minutes || 0);
        dayCreditMinutes = Number(day.worked_minutes || 0);
        break;

      case 'late':
        presentDays += 1;
        lateDays += 1;
        totalLateMinutes += Number(day.late_minutes || 0);
        regularMinutes += Number(day.regular_minutes || 0);
        overtimeMinutes += Number(day.overtime_minutes || 0);
        dayCreditMinutes = Number(day.worked_minutes || 0);
        break;

      case 'holiday':
        if (isPaidHoliday || String(day.notes || '').startsWith('Paid Holiday')) {
          paidHolidayDays += 1;
          const mins = Math.round(stdDailyHours * 60);
          paidLeaveHolidayMinutes += mins;
          dayCreditMinutes = mins;
        }
        break;

      case 'paid_leave': {
        paidLeaveDays += 1;
        const mins = Math.round(stdDailyHours * 60);
        paidLeaveHolidayMinutes += mins;
        dayCreditMinutes = mins;
        break;
      }

      case 'unpaid_leave':
        unpaidLeaveDays += 1;
        break;

      case 'weekly_off':
        weeklyOffDays += 1;
        break;

      case 'missing_punch':
        missingPunchDays += 1;
        dayNote = 'Held for review (missing punch)';
        break;

      case 'absent':
        absentDays += 1;
        break;

      case 'future':
      default:
        break;
    }

    dailyBreakdown.push({
      date: day.work_date,
      status: day.status,
      first_in: day.first_in,
      last_out: day.last_out,
      worked_hours: round2((day.worked_minutes || 0) / 60),
      regular_hours: round2((day.regular_minutes || 0) / 60),
      overtime_hours: round2((day.overtime_minutes || 0) / 60),
      credit_hours: round2(dayCreditMinutes / 60),
      break_deducted_minutes: Number(day.break_deducted_minutes || 0),
      late_minutes: Number(day.late_minutes || 0),
      missing_punch: day.missing_punch_flag ? 1 : 0,
      notes: dayNote
    });
  }

  const regularHours = round2(regularMinutes / 60);
  const overtimeHours = round2(overtimeMinutes / 60);
  const paidLeaveHolidayHours = round2(paidLeaveHolidayMinutes / 60);
  const payableHours = round2(regularHours + overtimeHours + paidLeaveHolidayHours);

  const regularPay = round2(regularHours * hourlyRate);
  const overtimePay = round2(overtimeHours * hourlyRate * otMultiplier);
  const paidLeaveHolidayPay = round2(paidLeaveHolidayHours * hourlyRate);

  const shiftAllowanceDays = shiftAllowancePerDay > 0 ? presentDays : 0;
  const shiftAllowancePay = round2(shiftAllowanceDays * shiftAllowancePerDay);

  const attendanceBonus = (attBonusEnabled && attBonusAmount > 0 && presentDays > 0 && absentDays === 0 && unpaidLeaveDays === 0 && missingPunchDays === 0)
    ? round2(attBonusAmount)
    : 0;

  // Earnings split for compliant payslips (Basic vs HRA / Other Allowances)
  const baseEarned = round2(regularPay + paidLeaveHolidayPay);
  const basicPay = round2(baseEarned * (basicPct / 100));
  const hraAllowancePay = round2(baseEarned - basicPay);

  let additionsTotal = 0;
  let advancesTotal = 0;
  let deductionsTotal = 0;

  for (const adj of (adjustments || [])) {
    const amt = Number(adj.amount || 0);
    if (adj.adj_type === 'addition') additionsTotal += amt;
    else if (adj.adj_type === 'advance') advancesTotal += amt;
    else if (adj.adj_type === 'deduction') deductionsTotal += amt;
  }

  if (latePenaltyEnabled && latePenaltyPerMin > 0 && totalLateMinutes > 0) {
    deductionsTotal += totalLateMinutes * latePenaltyPerMin;
  }

  additionsTotal = round2(additionsTotal);
  advancesTotal = round2(advancesTotal);
  deductionsTotal = round2(deductionsTotal);

  const grossPay = round2(
    regularPay + overtimePay + paidLeaveHolidayPay + shiftAllowancePay + attendanceBonus + additionsTotal
  );

  // Statutory Compliance Deductions (PF, ESI, PT)
  let pfEmployee = 0;
  let pfEmployer = 0;
  if (pfEnabled && basicPay > 0) {
    const pfWages = pfCeiling > 0 ? Math.min(basicPay, pfCeiling) : basicPay;
    pfEmployee = Math.round(pfWages * (pfEmpPct / 100));
    pfEmployer = Math.round(pfWages * (pfEmplrPct / 100));
  }

  let esiEmployee = 0;
  let esiEmployer = 0;
  if (esiEnabled && grossPay > 0 && (esiCeiling === 0 || grossPay <= esiCeiling)) {
    esiEmployee = Math.ceil(grossPay * (esiEmpPct / 100));
    esiEmployer = Math.ceil(grossPay * (esiEmplrPct / 100));
  }

  const ptAmount = (ptEnabled && grossPay >= ptMinGross) ? round2(ptFlatAmount) : 0;

  const netPay = round2(
    grossPay - advancesTotal - deductionsTotal - pfEmployee - esiEmployee - ptAmount
  );
  const heldForReview = (holdMissing && missingPunchDays > 0) ? 1 : 0;

  const notes = [];
  if (heldForReview) {
    notes.push(`HELD: ${missingPunchDays} day(s) have a missing punch. Correct attendance before paying.`);
  }
  if (attendanceBonus > 0) {
    notes.push(`Perfect attendance bonus awarded`);
  }
  if (shiftAllowancePay > 0) {
    notes.push(`Shift allowance: ${shiftAllowanceDays} day(s)`);
  }
  if (latePenaltyEnabled && latePenaltyPerMin > 0 && totalLateMinutes > 0) {
    notes.push(`Late penalty applied: ${totalLateMinutes} min`);
  }

  return {
    payroll_month: payrollMonth,
    employee_id: employee.id,
    emp_snapshot: {
      emp_code: employee.emp_code,
      device_user_id: employee.device_user_id,
      full_name: employee.full_name,
      gender: employee.gender || '',
      employment_type: employee.employment_type || 'Permanent',
      department: employee.department,
      designation: employee.designation,
      address: employee.address || '',
      boarding_place: employee.boarding_place || '',
      bus_no: employee.bus_no || '',
      salary_date: employee.salary_date || null,
      shift_name: shift ? shift.name : 'Default',
      salary_type: employee.salary_type,
      salary_rate: salaryRate,
      bank_name: employee.bank_name || '',
      account_number: employee.account_number || '',
      ifsc_code: employee.ifsc_code || '',
      uan_number: employee.uan_number || '',
      esic_number: employee.esic_number || '',
      pan_number: employee.pan_number || ''
    },
    working_days_in_month: workingDaysInMonth,
    present_days: presentDays,
    absent_days: absentDays,
    late_days: lateDays,
    paid_holiday_days: paidHolidayDays,
    paid_leave_days: paidLeaveDays,
    unpaid_leave_days: unpaidLeaveDays,
    weekly_off_days: weeklyOffDays,
    missing_punch_days: missingPunchDays,
    held_for_review: heldForReview,
    standard_daily_hours: stdDailyHours,
    hourly_rate: hourlyRate,
    regular_hours: regularHours,
    overtime_hours: overtimeHours,
    paid_leave_holiday_hours: paidLeaveHolidayHours,
    payable_hours: payableHours,
    regular_pay: regularPay,
    basic_pay: basicPay,
    hra_allowance_pay: hraAllowancePay,
    overtime_pay: overtimePay,
    paid_leave_holiday_pay: paidLeaveHolidayPay,
    shift_allowance_days: shiftAllowanceDays,
    shift_allowance_pay: shiftAllowancePay,
    attendance_bonus: attendanceBonus,
    additions_total: additionsTotal,
    advances_total: advancesTotal,
    pf_employee: pfEmployee,
    pf_employer: pfEmployer,
    esi_employee: esiEmployee,
    esi_employer: esiEmployer,
    pt_amount: ptAmount,
    deductions_total: deductionsTotal,
    gross_pay: grossPay,
    net_pay: netPay,
    daily_breakdown: dailyBreakdown,
    notes: notes.join(' | ')
  };
}

module.exports = {
  round2,
  round4,
  countWorkingDaysInMonth,
  calculateEmployeePayroll
};
