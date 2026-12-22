'use strict';

class SettingsService {
  constructor(dbManager) {
    this.dbManager = dbManager;
  }

  getAll() {
    const rows = this.dbManager.getDb().prepare('SELECT key, value FROM settings').all();
    const map = {};
    for (const row of rows) map[row.key] = row.value;
    return map;
  }

  get(key, fallback = '') {
    const row = this.dbManager.getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : fallback;
  }

  setMany(updates) {
    const db = this.dbManager.getDb();
    const stmt = db.prepare(`
      INSERT INTO settings (key, value, updated_at)
      VALUES (?, ?, datetime('now', 'localtime'))
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = datetime('now', 'localtime')
    `);
    const tx = db.transaction(() => {
      for (const [key, value] of Object.entries(updates || {})) {
        if (value === undefined) continue;
        stmt.run(String(key), String(value));
      }
    });
    tx();
    return this.getAll();
  }

  getRules() {
    const all = this.getAll();
    return {
      standard_daily_hours: Number(all.standard_daily_hours || 8),
      overtime_multiplier: Number(all.overtime_multiplier || 1.5),
      deduct_fixed_break_if_not_punched: all.deduct_fixed_break_if_not_punched !== '0',
      break_detection_min_gap_minutes: Number(all.break_detection_min_gap_minutes || 15),
      late_penalty_enabled: all.late_penalty_enabled === '1',
      late_penalty_per_minute: Number(all.late_penalty_per_minute || 0),
      hold_missing_punch_days: all.hold_missing_punch_days !== '0',
      working_days_mode: all.working_days_mode || 'calendar_minus_weekly_off',
      fixed_working_days_per_month: Number(all.fixed_working_days_per_month || 26),
      min_duplicate_punch_seconds: Number(all.min_duplicate_punch_seconds || 60),
      basic_salary_percent: Number(all.basic_salary_percent || 50),
      pf_enabled: all.pf_enabled === '1',
      pf_employee_percent: Number(all.pf_employee_percent || 12),
      pf_employer_percent: Number(all.pf_employer_percent || 12),
      pf_wage_ceiling: Number(all.pf_wage_ceiling || 15000),
      esi_enabled: all.esi_enabled === '1',
      esi_employee_percent: Number(all.esi_employee_percent || 0.75),
      esi_employer_percent: Number(all.esi_employer_percent || 3.25),
      esi_wage_ceiling: Number(all.esi_wage_ceiling || 21000),
      pt_enabled: all.pt_enabled === '1',
      pt_min_gross: Number(all.pt_min_gross || 15000),
      pt_amount: Number(all.pt_amount || 200),
      attendance_bonus_enabled: all.attendance_bonus_enabled === '1',
      attendance_bonus_amount: Number(all.attendance_bonus_amount || 0)
    };
  }

  getDeviceConfig() {
    const all = this.getAll();
    return {
      model: all.device_model || 'eSSL / ZKTeco TCP 4370',
      ip: all.device_ip || '192.168.1.201',
      port: Number(all.device_port || 4370),
      commKey: Number(all.device_comm_key || 0),
      protocol: all.device_protocol || 'tcp',
      timeoutMs: Number(all.device_timeout_ms || 10000),
      inport: Number(all.device_inport || 4000),
      mockMode: all.device_mock_mode === '1',
      autoSyncEnabled: all.auto_sync_enabled === '1',
      autoSyncIntervalMin: Math.max(1, Number(all.auto_sync_interval_min || 5)),
      lastSyncAt: all.last_sync_at || ''
    };
  }

  getCompanyInfo() {
    const all = this.getAll();
    return {
      name: all.company_name || 'SURYA CODE',
      website: all.company_website || 'suryacode.com',
      email: all.company_email || 'suryacode26@gmail.com',
      phone: all.company_phone || '',
      address: all.company_address || 'India',
      currencySymbol: all.currency_symbol || '₹',
      currencyCode: all.currency_code || 'INR'
    };
  }
}

module.exports = { SettingsService };
