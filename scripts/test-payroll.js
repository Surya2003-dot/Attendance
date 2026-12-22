'use strict';

const assert = require('assert');
const { computeAttendanceDay } = require('../src/main/services/attendance-engine');
const { calculateEmployeePayroll, countWorkingDaysInMonth } = require('../src/main/services/payroll-engine');

const dayShift = {
  id: 1,
  name: 'General Shift',
  start_time: '09:00',
  end_time: '18:00',
  break_minutes: 60,
  grace_minutes: 10,
  is_overnight: 0,
  weekly_off_days: '[0]',
  standard_hours: 8
};

const nightShift = {
  id: 2,
  name: 'Night Shift',
  start_time: '22:00',
  end_time: '07:00',
  break_minutes: 60,
  grace_minutes: 15,
  is_overnight: 1,
  weekly_off_days: '[0]',
  standard_hours: 8
};

const baseRules = {
  standard_daily_hours: 8,
  overtime_multiplier: 1.5,
  deduct_fixed_break_if_not_punched: '1',
  break_detection_min_gap_minutes: 15,
  late_penalty_enabled: '0',
  late_penalty_per_minute: 0,
  hold_missing_punch_days: '1',
  working_days_mode: 'calendar_minus_weekly_off',
  min_duplicate_punch_seconds: 60
};

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err.message}`);
    process.exitCode = 1;
  }
}

console.log('SURYA CODE Attendance & Payroll — Engine Tests\n');

test('1. Single IN-OUT pair deducts fixed 60m break (09:00-18:00 -> 8h)', () => {
  const emp = { id: 1, joining_date: '2025-01-01' };
  const punches = [
    { id: 1, punch_time: '2026-12-01 09:00:00', source: 'device', punch_type: 'AUTO' },
    { id: 2, punch_time: '2026-12-01 18:00:00', source: 'device', punch_type: 'AUTO' }
  ];
  const day = computeAttendanceDay({
    employee: emp, shift: dayShift, workDate: '2026-12-01', punches, rules: baseRules, todayStr: '2026-12-31'
  });
  assert.strictEqual(day.status, 'present');
  assert.strictEqual(day.raw_worked_minutes, 540);
  assert.strictEqual(day.break_deducted_minutes, 60);
  assert.strictEqual(day.worked_minutes, 480);
  assert.strictEqual(day.regular_minutes, 480);
  assert.strictEqual(day.overtime_minutes, 0);
});

test('2. Multiple IN-OUT pairs with lunch punch-out does NOT double-deduct break', () => {
  const emp = { id: 1, joining_date: '2025-01-01' };
  const punches = [
    { id: 1, punch_time: '2026-12-01 09:00:00', source: 'device', punch_type: 'AUTO' },
    { id: 2, punch_time: '2026-12-01 13:00:00', source: 'device', punch_type: 'AUTO' },
    { id: 3, punch_time: '2026-12-01 14:00:00', source: 'device', punch_type: 'AUTO' },
    { id: 4, punch_time: '2026-12-01 18:00:00', source: 'device', punch_type: 'AUTO' }
  ];
  const day = computeAttendanceDay({
    employee: emp, shift: dayShift, workDate: '2026-12-01', punches, rules: baseRules, todayStr: '2026-12-31'
  });
  assert.strictEqual(day.status, 'present');
  assert.strictEqual(day.pairs.length, 2);
  assert.strictEqual(day.break_deducted_minutes, 0);
  assert.strictEqual(day.worked_minutes, 480);
});

test('3. Overnight shift (22:00 to 07:00 next day) pairs across midnight accurately', () => {
  const emp = { id: 4, joining_date: '2025-01-01' };
  const punches = [
    { id: 10, punch_time: '2026-12-01 21:55:00', source: 'device', punch_type: 'AUTO' },
    { id: 11, punch_time: '2026-12-02 07:05:00', source: 'device', punch_type: 'AUTO' }
  ];
  const day1 = computeAttendanceDay({
    employee: emp, shift: nightShift, workDate: '2026-12-01', punches, rules: baseRules, todayStr: '2026-12-31'
  });
  const day2 = computeAttendanceDay({
    employee: emp, shift: nightShift, workDate: '2026-12-02', punches, rules: baseRules, todayStr: '2026-12-31'
  });
  assert.strictEqual(day1.status, 'present');
  assert.strictEqual(day1.first_in, '2026-12-01 21:55:00');
  assert.strictEqual(day1.last_out, '2026-12-02 07:05:00');
  assert.strictEqual(day1.raw_worked_minutes, 550);
  assert.strictEqual(day1.break_deducted_minutes, 60);
  assert.strictEqual(day1.worked_minutes, 490);
  assert.strictEqual(day1.regular_minutes, 480);
  assert.strictEqual(day1.overtime_minutes, 10);
  assert.strictEqual(day2.status, 'absent'); // punch NOT double-counted on day 2
});

test('4. Missing punch (odd count) is held for review and NEVER guessed', () => {
  const emp = { id: 2, emp_code: 'EMP002', full_name: 'Priya', salary_type: 'monthly', salary_rate: 27000, joining_date: '2025-01-01' };
  const punches = [
    { id: 20, punch_time: '2026-12-01 09:05:00', source: 'device', punch_type: 'AUTO' }
  ];
  const day = computeAttendanceDay({
    employee: emp, shift: dayShift, workDate: '2026-12-01', punches, rules: baseRules, todayStr: '2026-12-31'
  });
  assert.strictEqual(day.status, 'missing_punch');
  assert.strictEqual(day.missing_punch_flag, 1);
  assert.strictEqual(day.worked_minutes, 0);
  assert.strictEqual(day.regular_minutes, 0);
  assert.strictEqual(day.overtime_minutes, 0);

  const payroll = calculateEmployeePayroll({
    payrollMonth: '2026-12',
    employee: emp,
    shift: dayShift,
    attendanceDays: [day],
    rules: baseRules
  });
  assert.strictEqual(payroll.missing_punch_days, 1);
  assert.strictEqual(payroll.held_for_review, 1);
});

test('5. Hourly employee with 1.5x overtime (8h regular + 2h OT @ 200/hr = 2200)', () => {
  const emp = { id: 3, emp_code: 'EMP003', full_name: 'Karthik', salary_type: 'hourly', salary_rate: 200, joining_date: '2025-01-01' };
  const punches = [
    { id: 30, punch_time: '2026-12-01 09:00:00', source: 'device', punch_type: 'AUTO' },
    { id: 31, punch_time: '2026-12-01 20:00:00', source: 'device', punch_type: 'AUTO' } // 11h raw - 1h break = 10h worked
  ];
  const day = computeAttendanceDay({
    employee: emp, shift: dayShift, workDate: '2026-12-01', punches, rules: baseRules, todayStr: '2026-12-31'
  });
  assert.strictEqual(day.worked_minutes, 600);
  assert.strictEqual(day.regular_minutes, 480);
  assert.strictEqual(day.overtime_minutes, 120);

  const payroll = calculateEmployeePayroll({
    payrollMonth: '2026-12',
    employee: emp,
    shift: dayShift,
    attendanceDays: [day],
    rules: baseRules
  });
  assert.strictEqual(payroll.regular_pay, 1600);
  assert.strictEqual(payroll.overtime_pay, 600); // 2 * 200 * 1.5
  assert.strictEqual(payroll.gross_pay, 2200);
  assert.strictEqual(payroll.net_pay, 2200);
});

test('6. Monthly employee hourly rate, paid holiday, paid leave, unpaid leave, adjustments', () => {
  // Dec 2026 has 31 days and 4 Sundays (6, 13, 20, 27) => 27 working days
  const wd = countWorkingDaysInMonth('2026-12', dayShift, baseRules);
  assert.strictEqual(wd, 27);

  // Monthly salary = 27 * 8 * 100 = 21600 => hourly rate is exactly 100.00
  const emp = { id: 1, emp_code: 'EMP001', full_name: 'Arun', salary_type: 'monthly', salary_rate: 21600, joining_date: '2025-01-01' };

  const holidayMap = new Map([['2026-12-25', { holiday_date: '2026-12-25', name: 'Christmas', is_paid: 1 }]]);
  const dWork = computeAttendanceDay({
    employee: emp, shift: dayShift, workDate: '2026-12-01',
    punches: [
      { id: 1, punch_time: '2026-12-01 09:00:00', source: 'device' },
      { id: 2, punch_time: '2026-12-01 18:00:00', source: 'device' }
    ],
    rules: baseRules, todayStr: '2026-12-31'
  });
  const dHoliday = computeAttendanceDay({
    employee: emp, shift: dayShift, workDate: '2026-12-25', punches: [],
    holiday: holidayMap.get('2026-12-25'), rules: baseRules, todayStr: '2026-12-31'
  });
  const dPaidLeave = computeAttendanceDay({
    employee: emp, shift: dayShift, workDate: '2026-12-02', punches: [],
    leave: { leave_type: 'paid', reason: 'Sick' }, rules: baseRules, todayStr: '2026-12-31'
  });
  const dUnpaidLeave = computeAttendanceDay({
    employee: emp, shift: dayShift, workDate: '2026-12-03', punches: [],
    leave: { leave_type: 'unpaid', reason: 'Personal' }, rules: baseRules, todayStr: '2026-12-31'
  });

  const payroll = calculateEmployeePayroll({
    payrollMonth: '2026-12',
    employee: emp,
    shift: dayShift,
    attendanceDays: [dWork, dHoliday, dPaidLeave, dUnpaidLeave],
    holidayMap,
    adjustments: [
      { adj_type: 'addition', title: 'Bonus', amount: 500 },
      { adj_type: 'advance', title: 'Salary Advance', amount: 1000 },
      { adj_type: 'deduction', title: 'Uniform', amount: 200 }
    ],
    rules: baseRules
  });

  assert.strictEqual(payroll.hourly_rate, 100);
  assert.strictEqual(payroll.regular_hours, 8);
  assert.strictEqual(payroll.paid_leave_holiday_hours, 16);
  assert.strictEqual(payroll.payable_hours, 24);
  assert.strictEqual(payroll.regular_pay, 800);
  assert.strictEqual(payroll.paid_leave_holiday_pay, 1600);
  assert.strictEqual(payroll.gross_pay, 2900); // 800 + 1600 + 500
  assert.strictEqual(payroll.net_pay, 1700);   // 2900 - 1000 - 200
});

test('7. Late arrival is NOT penalised separately by default (only hours reduce pay)', () => {
  const emp = { id: 5, emp_code: 'EMP005', full_name: 'LateTest', salary_type: 'hourly', salary_rate: 100, joining_date: '2025-01-01' };
  const punches = [
    { id: 1, punch_time: '2026-12-01 09:30:00', source: 'device' }, // 30m late (grace 10m)
    { id: 2, punch_time: '2026-12-01 18:00:00', source: 'device' }  // 8.5h raw - 1h break = 7.5h worked
  ];
  const day = computeAttendanceDay({
    employee: emp, shift: dayShift, workDate: '2026-12-01', punches, rules: baseRules, todayStr: '2026-12-31'
  });
  assert.strictEqual(day.status, 'late');
  assert.strictEqual(day.late_minutes, 30);
  assert.strictEqual(day.worked_minutes, 450);

  const payroll = calculateEmployeePayroll({
    payrollMonth: '2026-12',
    employee: emp,
    shift: dayShift,
    attendanceDays: [day],
    rules: baseRules
  });
  assert.strictEqual(payroll.regular_pay, 750);
  assert.strictEqual(payroll.deductions_total, 0);
  assert.strictEqual(payroll.net_pay, 750);
});

test('8. Duplicate device punches within 60s are debounced', () => {
  const emp = { id: 6, joining_date: '2025-01-01' };
  const punches = [
    { id: 1, punch_time: '2026-12-01 09:00:00', source: 'device' },
    { id: 2, punch_time: '2026-12-01 09:00:18', source: 'device' }, // duplicate double-tap
    { id: 3, punch_time: '2026-12-01 18:00:00', source: 'device' }
  ];
  const day = computeAttendanceDay({
    employee: emp, shift: dayShift, workDate: '2026-12-01', punches, rules: baseRules, todayStr: '2026-12-31'
  });
  assert.strictEqual(day.status, 'present');
  assert.strictEqual(day.missing_punch_flag, 0);
  assert.strictEqual(day.worked_minutes, 480);
});

test('9. Half-day punch (4h) does not deduct fixed 60m break', () => {
  const emp = { id: 7, joining_date: '2025-01-01' };
  const punches = [
    { id: 1, punch_time: '2026-12-01 09:00:00', source: 'device' },
    { id: 2, punch_time: '2026-12-01 13:00:00', source: 'device' }
  ];
  const day = computeAttendanceDay({
    employee: emp, shift: dayShift, workDate: '2026-12-01', punches, rules: baseRules, todayStr: '2026-12-31'
  });
  assert.strictEqual(day.break_deducted_minutes, 0);
  assert.strictEqual(day.worked_minutes, 240);
});

test('10. Editable rule: overtime multiplier 2.0x and break deduction disabled', () => {
  const customRules = {
    ...baseRules,
    overtime_multiplier: 2.0,
    deduct_fixed_break_if_not_punched: '0'
  };
  const emp = { id: 8, emp_code: 'EMP008', full_name: 'Custom', salary_type: 'hourly', salary_rate: 100, joining_date: '2025-01-01' };
  const punches = [
    { id: 1, punch_time: '2026-12-01 09:00:00', source: 'device' },
    { id: 2, punch_time: '2026-12-01 18:00:00', source: 'device' } // 9h raw, 0 break deducted -> 8h reg + 1h OT
  ];
  const day = computeAttendanceDay({
    employee: emp, shift: dayShift, workDate: '2026-12-01', punches, rules: customRules, todayStr: '2026-12-31'
  });
  assert.strictEqual(day.worked_minutes, 540);
  assert.strictEqual(day.overtime_minutes, 60);

  const payroll = calculateEmployeePayroll({
    payrollMonth: '2026-12',
    employee: emp,
    shift: dayShift,
    attendanceDays: [day],
    rules: customRules
  });
  assert.strictEqual(payroll.regular_pay, 800);
  assert.strictEqual(payroll.overtime_pay, 200); // 1 * 100 * 2.0
  assert.strictEqual(payroll.net_pay, 1000);
});

console.log(`\n${passed} test(s) passed.`);
