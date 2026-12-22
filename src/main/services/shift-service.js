'use strict';

class ShiftService {
  constructor(dbManager) {
    this.dbManager = dbManager;
  }

  list({ includeInactive = false } = {}) {
    const sql = includeInactive
      ? 'SELECT * FROM shifts ORDER BY is_active DESC, id ASC'
      : 'SELECT * FROM shifts WHERE is_active = 1 ORDER BY id ASC';
    return this.dbManager.getDb().prepare(sql).all().map((s) => this.normalize(s));
  }

  getById(id) {
    const row = this.dbManager.getDb().prepare('SELECT * FROM shifts WHERE id = ?').get(id);
    return row ? this.normalize(row) : null;
  }

  normalize(row) {
    let offDays = [0];
    try {
      offDays = JSON.parse(row.weekly_off_days || '[0]');
    } catch (_err) {
      offDays = [0];
    }
    return {
      ...row,
      weekly_off_array: Array.isArray(offDays) ? offDays.map(Number) : [0]
    };
  }

  save(data) {
    const db = this.dbManager.getDb();
    const name = String(data.name || '').trim();
    if (!name) throw new Error('Shift name is required.');

    const startTime = String(data.start_time || '').trim();
    const endTime = String(data.end_time || '').trim();
    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
      throw new Error('Start time and end time must use HH:MM format.');
    }

    const weeklyOffArr = Array.isArray(data.weekly_off_days)
      ? data.weekly_off_days.map(Number).filter((d) => d >= 0 && d <= 6)
      : [0];

    const payload = {
      name,
      start_time: startTime,
      end_time: endTime,
      break_minutes: Math.max(0, Number(data.break_minutes || 0)),
      grace_minutes: Math.max(0, Number(data.grace_minutes || 0)),
      is_overnight: data.is_overnight ? 1 : 0,
      weekly_off_days: JSON.stringify(weeklyOffArr),
      standard_hours: data.standard_hours !== '' && data.standard_hours != null
        ? Number(data.standard_hours)
        : null,
      allowance_per_day: Math.max(0, Number(data.allowance_per_day || 0)),
      is_active: data.is_active === false || data.is_active === 0 ? 0 : 1
    };

    if (data.id) {
      db.prepare(`
        UPDATE shifts SET
          name = @name,
          start_time = @start_time,
          end_time = @end_time,
          break_minutes = @break_minutes,
          grace_minutes = @grace_minutes,
          is_overnight = @is_overnight,
          weekly_off_days = @weekly_off_days,
          standard_hours = @standard_hours,
          allowance_per_day = @allowance_per_day,
          is_active = @is_active,
          updated_at = datetime('now', 'localtime')
        WHERE id = @id
      `).run({ ...payload, id: Number(data.id) });
      return this.getById(Number(data.id));
    }

    const info = db.prepare(`
      INSERT INTO shifts (
        name, start_time, end_time, break_minutes, grace_minutes,
        is_overnight, weekly_off_days, standard_hours, allowance_per_day, is_active
      ) VALUES (
        @name, @start_time, @end_time, @break_minutes, @grace_minutes,
        @is_overnight, @weekly_off_days, @standard_hours, @allowance_per_day, @is_active
      )
    `).run(payload);
    return this.getById(info.lastInsertRowid);
  }

  delete(id) {
    const db = this.dbManager.getDb();
    const used = db.prepare('SELECT COUNT(*) AS cnt FROM employees WHERE shift_id = ?').get(id).cnt;
    if (used > 0) {
      throw new Error(`Cannot delete shift: ${used} employee(s) are assigned to it. Deactivate it instead.`);
    }
    db.prepare('DELETE FROM shifts WHERE id = ?').run(id);
    return { deleted: true };
  }
}

module.exports = { ShiftService };
