'use strict';

/**
 * Pure Attendance Calculation Engine (zero DB / Electron dependencies).
 * Handles:
 *  - Calendar-day grouping for normal shifts
 *  - Non-overlapping shift-window grouping for overnight shifts
 *  - Duplicate punch de-bouncing (within min_duplicate_punch_seconds)
 *  - Multiple IN-OUT pairs + First IN / Last OUT
 *  - Break deduction ONLY when employee did NOT punch out for break
 *  - Missing punch detection (odd punch count -> held, never guessed)
 *  - Late minutes calculation (with grace period; no pay penalty here)
 *  - Regular & Overtime split based on standard daily hours
 */

function pad2(n) {
  return String(n).padStart(2, '0');
}

function parseDateTime(str) {
  if (!str) return null;
  const s = String(str).trim().replace('T', ' ');
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const hour = Number(m[4] || 0);
  const minute = Number(m[5] || 0);
  const second = Number(m[6] || 0);
  return new Date(year, month, day, hour, minute, second, 0);
}

function formatDate(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatDateTime(d) {
  return `${formatDate(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function addDays(dateStr, days) {
  const d = parseDateTime(`${dateStr} 12:00:00`);
  d.setDate(d.getDate() + days);
  return formatDate(d);
}

function parseTimeToMinutes(hhmm) {
  const m = String(hhmm || '09:00').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 540;
  return Number(m[1]) * 60 + Number(m[2]);
}

function getDayOfWeek(dateStr) {
  const d = parseDateTime(`${dateStr} 12:00:00`);
  return d.getDay(); // 0 = Sun ... 6 = Sat
}

function parseWeeklyOffDays(weeklyOffRaw) {
  if (Array.isArray(weeklyOffRaw)) return weeklyOffRaw.map(Number);
  try {
    const parsed = JSON.parse(weeklyOffRaw || '[0]');
    return Array.isArray(parsed) ? parsed.map(Number) : [0];
  } catch (_err) {
    return [0];
  }
}

function getShiftWindow(workDate, shift) {
  if (!shift || !shift.is_overnight) {
    return {
      start: parseDateTime(`${workDate} 00:00:00`),
      end: parseDateTime(`${workDate} 23:59:59`),
      shiftStart: parseDateTime(`${workDate} ${shift ? shift.start_time : '09:00'}:00`),
      shiftEnd: parseDateTime(`${workDate} ${shift ? shift.end_time : '18:00'}:00`)
    };
  }

  const startMins = parseTimeToMinutes(shift.start_time);
  let endMins = parseTimeToMinutes(shift.end_time);
  if (endMins <= startMins) {
    endMins += 1440;
  }
  const durationMins = endMins - startMins;
  const idleGapMins = Math.max(60, 1440 - durationMins);
  const halfGapMins = Math.floor(idleGapMins / 2);

  const shiftStart = parseDateTime(`${workDate} 00:00:00`);
  shiftStart.setMinutes(shiftStart.getMinutes() + startMins);

  const shiftEnd = parseDateTime(`${workDate} 00:00:00`);
  shiftEnd.setMinutes(shiftEnd.getMinutes() + endMins);

  const windowStart = new Date(shiftStart.getTime() - halfGapMins * 60000);
  const windowEnd = new Date(shiftEnd.getTime() + halfGapMins * 60000 - 1000);

  return { start: windowStart, end: windowEnd, shiftStart, shiftEnd };
}

function dedupeClosePunches(punches, minGapSeconds) {
  const sorted = [...punches].sort((a, b) => a._dt.getTime() - b._dt.getTime());
  if (!minGapSeconds || minGapSeconds <= 0) return sorted;

  const kept = [];
  for (const p of sorted) {
    if (kept.length === 0) {
      kept.push(p);
      continue;
    }
    const prev = kept[kept.length - 1];
    const diffSec = (p._dt.getTime() - prev._dt.getTime()) / 1000;
    // Do not drop manual punches during debounce
    if (diffSec < minGapSeconds && p.source !== 'manual' && prev.source !== 'manual') {
      continue;
    }
    kept.push(p);
  }
  return kept;
}

function getDateRange(startDate, endDate) {
  const dates = [];
  let cur = startDate;
  while (cur <= endDate) {
    dates.push(cur);
    cur = addDays(cur, 1);
  }
  return dates;
}

function getMonthDateRange(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const first = `${y}-${pad2(m)}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const last = `${y}-${pad2(m)}-${pad2(lastDay)}`;
  return { first, last, totalDays: lastDay };
}

/**
 * Compute attendance day record for one employee on one work_date.
 *
 * @param {Object} params
 * @param {Object} params.employee
 * @param {Object|null} params.shift
 * @param {string} params.workDate  'YYYY-MM-DD'
 * @param {Array} params.punches    raw punch rows for this employee (all nearby dates ok)
 * @param {Object|null} params.holiday  holiday row if workDate is a holiday
 * @param {Object|null} params.leave    leave row if workDate falls in a leave
 * @param {Object} params.rules     salary/attendance rules object
 * @param {string} [params.todayStr] current local date 'YYYY-MM-DD'
 */
function computeAttendanceDay({
  employee,
  shift,
  workDate,
  punches,
  holiday = null,
  leave = null,
  rules = {},
  todayStr = formatDate(new Date())
}) {
  const stdHours = Number(
    (shift && shift.standard_hours != null && shift.standard_hours !== '')
      ? shift.standard_hours
      : (rules.standard_daily_hours != null ? rules.standard_daily_hours : 8)
  );
  const stdMinutes = Math.round(stdHours * 60);
  const breakMinutes = shift ? Math.max(0, Number(shift.break_minutes || 0)) : 60;
  const graceMinutes = shift ? Math.max(0, Number(shift.grace_minutes || 0)) : 10;
  const deductFixedBreak = rules.deduct_fixed_break_if_not_punched !== false
    && String(rules.deduct_fixed_break_if_not_punched) !== '0';
  const breakMinGap = Math.max(5, Number(rules.break_detection_min_gap_minutes || 15));
  const minDupSec = Math.max(0, Number(rules.min_duplicate_punch_seconds || 60));

  const weeklyOffDays = parseWeeklyOffDays(shift ? shift.weekly_off_days : '[0]');
  const isWeeklyOff = weeklyOffDays.includes(getDayOfWeek(workDate));

  const window = getShiftWindow(workDate, shift);

  // Filter punches falling into this work date's shift window
  const matched = [];
  for (const p of (punches || [])) {
    if (p.is_deleted) continue;
    const dt = p._dt || parseDateTime(p.punch_time);
    if (!dt) continue;
    if (dt >= window.start && dt <= window.end) {
      matched.push({ ...p, _dt: dt });
    }
  }

  const dayPunches = dedupeClosePunches(matched, minDupSec);
  const manualOverride = dayPunches.some((p) => p.source === 'manual') ? 1 : 0;

  // Base result
  const result = {
    employee_id: employee.id,
    work_date: workDate,
    shift_id: shift ? shift.id : null,
    status: 'absent',
    first_in: null,
    last_out: null,
    pairs: [],
    pairs_json: '[]',
    raw_worked_minutes: 0,
    break_deducted_minutes: 0,
    worked_minutes: 0,
    regular_minutes: 0,
    overtime_minutes: 0,
    late_minutes: 0,
    missing_punch_flag: 0,
    manual_override_flag: manualOverride,
    is_currently_inside: 0,
    notes: ''
  };

  // Before employee joining date -> treat as non-working day
  if (employee.joining_date && workDate < employee.joining_date) {
    result.status = 'future';
    result.notes = 'Before joining date';
    return result;
  }

  // No punches recorded on this date
  if (dayPunches.length === 0) {
    if (holiday) {
      result.status = 'holiday';
      result.notes = holiday.is_paid ? `Paid Holiday: ${holiday.name}` : `Unpaid Holiday: ${holiday.name}`;
    } else if (leave) {
      const lt = String(leave.leave_type || 'paid').toLowerCase();
      const labelMap = {
        paid: 'Paid Leave',
        sick: 'Sick Leave (Paid)',
        casual: 'Casual Leave (Paid)',
        comp_off: 'Comp-Off (Paid)',
        unpaid: 'Unpaid Leave'
      };
      result.status = lt === 'unpaid' ? 'unpaid_leave' : 'paid_leave';
      const label = labelMap[lt] || 'Paid Leave';
      result.notes = leave.reason ? `${label}: ${leave.reason}` : label;
    } else if (isWeeklyOff) {
      result.status = 'weekly_off';
      result.notes = 'Weekly Off';
    } else if (workDate > todayStr) {
      result.status = 'future';
      result.notes = '';
    } else {
      result.status = 'absent';
      result.notes = '';
    }
    return result;
  }

  // Punches exist
  result.first_in = formatDateTime(dayPunches[0]._dt);
  if (dayPunches.length >= 2) {
    result.last_out = formatDateTime(dayPunches[dayPunches.length - 1]._dt);
  }

  // Calculate late minutes from first IN vs shift start + grace
  const lateDiffMins = Math.floor((dayPunches[0]._dt.getTime() - window.shiftStart.getTime()) / 60000);
  if (lateDiffMins > graceMinutes) {
    result.late_minutes = lateDiffMins;
  }

  // Odd number of punches -> MISSING PUNCH (held for review, never guessed!)
  if (dayPunches.length % 2 === 1) {
    const pairs = [];
    for (let i = 0; i < dayPunches.length - 1; i += 2) {
      const pIn = dayPunches[i];
      const pOut = dayPunches[i + 1];
      const mins = Math.max(0, Math.round((pOut._dt.getTime() - pIn._dt.getTime()) / 60000));
      pairs.push({
        in: formatDateTime(pIn._dt),
        out: formatDateTime(pOut._dt),
        in_id: pIn.id || null,
        out_id: pOut.id || null,
        minutes: mins,
        is_manual: pIn.source === 'manual' || pOut.source === 'manual'
      });
    }
    // Trailing unpaired punch
    const unpaired = dayPunches[dayPunches.length - 1];
    pairs.push({
      in: formatDateTime(unpaired._dt),
      out: null,
      in_id: unpaired.id || null,
      out_id: null,
      minutes: 0,
      is_manual: unpaired.source === 'manual',
      missing_out: true
    });

    result.pairs = pairs;
    result.pairs_json = JSON.stringify(pairs);
    result.status = 'missing_punch';
    result.missing_punch_flag = 1;
    result.is_currently_inside = (workDate === todayStr || (shift && shift.is_overnight && addDays(workDate, 1) === todayStr)) ? 1 : 0;
    result.notes = 'Missing punch — held for review (not guessed)';
    return result;
  }

  // Even number of punches -> Build IN-OUT pairs
  const pairs = [];
  let rawWorkedMinutes = 0;
  let totalInterPairGapMinutes = 0;
  let hasExplicitBreakPunch = false;

  for (let i = 0; i < dayPunches.length; i += 2) {
    const pIn = dayPunches[i];
    const pOut = dayPunches[i + 1];
    const mins = Math.max(0, Math.round((pOut._dt.getTime() - pIn._dt.getTime()) / 60000));
    rawWorkedMinutes += mins;

    if (pOut.punch_type === 'BREAK_OUT' || pIn.punch_type === 'BREAK_IN') {
      hasExplicitBreakPunch = true;
    }

    if (i >= 2) {
      const prevOut = dayPunches[i - 1]._dt;
      const gapMins = Math.max(0, Math.round((pIn._dt.getTime() - prevOut.getTime()) / 60000));
      totalInterPairGapMinutes += gapMins;
    }

    pairs.push({
      in: formatDateTime(pIn._dt),
      out: formatDateTime(pOut._dt),
      in_id: pIn.id || null,
      out_id: pOut.id || null,
      minutes: mins,
      is_manual: pIn.source === 'manual' || pOut.source === 'manual'
    });
  }

  const punchedOutForBreak = hasExplicitBreakPunch
    || (pairs.length >= 2 && totalInterPairGapMinutes >= breakMinGap);

  let breakDeducted = 0;
  // Deduct fixed break ONLY if employee did NOT punch out for it
  // and worked long enough to span a full break (> half standard day + break)
  const breakThreshold = Math.round(stdMinutes * 0.5) + breakMinutes;
  if (deductFixedBreak && !punchedOutForBreak && breakMinutes > 0 && rawWorkedMinutes > breakThreshold) {
    breakDeducted = breakMinutes;
  }

  const workedMinutes = Math.max(0, rawWorkedMinutes - breakDeducted);
  const regularMinutes = Math.min(workedMinutes, stdMinutes);
  const overtimeMinutes = Math.max(0, workedMinutes - stdMinutes);

  result.pairs = pairs;
  result.pairs_json = JSON.stringify(pairs);
  result.raw_worked_minutes = rawWorkedMinutes;
  result.break_deducted_minutes = breakDeducted;
  result.worked_minutes = workedMinutes;
  result.regular_minutes = regularMinutes;
  result.overtime_minutes = overtimeMinutes;
  result.status = result.late_minutes > 0 ? 'late' : 'present';

  const noteParts = [];
  if (punchedOutForBreak && totalInterPairGapMinutes > 0) {
    noteParts.push(`Break punched (${totalInterPairGapMinutes}m)`);
  } else if (breakDeducted > 0) {
    noteParts.push(`Fixed break deducted (${breakDeducted}m)`);
  }
  if (holiday) noteParts.push(`Worked on Holiday: ${holiday.name}`);
  if (isWeeklyOff) noteParts.push('Worked on Weekly Off');
  if (overtimeMinutes > 0) noteParts.push(`OT: ${(overtimeMinutes / 60).toFixed(2)}h`);
  result.notes = noteParts.join(' | ');

  return result;
}

module.exports = {
  parseDateTime,
  formatDate,
  formatDateTime,
  addDays,
  parseTimeToMinutes,
  getDayOfWeek,
  parseWeeklyOffDays,
  getShiftWindow,
  getDateRange,
  getMonthDateRange,
  computeAttendanceDay
};
