'use strict';

/**
 * Isolated eSSL / ZKTeco Device Integration Module
 * -------------------------------------------------
 * All LAN TCP 4370 communication, mock device simulation, and USB .dat/.csv
 * parsing live exclusively in this single module.
 *
 * IMPORTANT NOTE ON COMM KEY & node-zklib@1.3.0:
 * Stock `node-zklib` v1.3.0 does NOT accept a `comm_code` argument in its
 * constructor (`new ZKLib(ip, port, timeout, inport)`). When a non-zero
 * Comm Key is configured, this adapter sends the standard ZKTeco `CMD_AUTH`
 * (command 1102) handshake packet using `makeCommKey(key, sessionId)` directly
 * over the opened TCP socket. If a specific eSSL firmware rejects `CMD_AUTH`,
 * set the device's Comm Key to 0 on an isolated office LAN, or use USB import.
 *
 * SAFETY:
 *  - Never calls `clearAttendanceLog()` on the device.
 *  - Never downloads or stores fingerprint templates / biometric data.
 */

const fs = require('fs');
const ZKLib = require('node-zklib');
const { COMMANDS } = require('node-zklib/constants');
const { formatDate, formatDateTime, parseDateTime, addDays } = require('../services/attendance-engine');

const LIBRARY_INFO = {
  package: 'node-zklib',
  version: '1.3.0',
  nativeCommKeySupport: false,
  adapterCommKeySupport: true,
  note: 'Stock node-zklib v1.3.0 has no built-in comm key constructor parameter. SURYA CODE adds a standard ZKTeco CMD_AUTH (1102) handshake layer when Comm Key > 0.'
};

/**
 * Standard ZKTeco / eSSL Comm Key scrambling algorithm (PyZK compatible).
 */
function makeCommKey(key, sessionId, ticks = 50) {
  let k = 0;
  const numKey = Math.max(0, Number(key) | 0);
  for (let i = 0; i < 32; i++) {
    if (numKey & (1 << i)) {
      k = ((k << 1) | 1) >>> 0;
    } else {
      k = (k << 1) >>> 0;
    }
  }
  k = (k + (Number(sessionId) & 0xffff)) >>> 0;

  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(k, 0);
  buf[0] ^= 0x5a; // 'Z'
  buf[1] ^= 0x4b; // 'K'
  buf[2] ^= 0x53; // 'S'
  buf[3] ^= 0x4f; // 'O'

  const h0 = buf.readUInt16LE(0);
  const h1 = buf.readUInt16LE(2);
  buf.writeUInt16LE(h1, 0);
  buf.writeUInt16LE(h0, 2);

  const B = ticks & 0xff;
  buf[0] ^= B;
  buf[1] ^= B;
  buf[2] = B;
  buf[3] ^= B;
  return buf;
}

class EsslService {
  constructor(dbManager, settingsService, attendanceService) {
    this.dbManager = dbManager;
    this.settingsService = settingsService;
    this.attendanceService = attendanceService;
    this.isSyncing = false;
    this.testZk = null;
    this.testTimer = null;
  }

  lookupEmployeeByDeviceId(deviceUserId) {
    const uid = String(deviceUserId || '').trim();
    if (!uid) return null;
    return this.dbManager.getDb().prepare(`
      SELECT e.id, e.emp_code, e.device_user_id, e.full_name, e.gender,
             e.employment_type, e.department, e.designation, e.phone,
             e.boarding_place, e.bus_no, e.salary_type, e.is_active,
             s.name AS shift_name, s.start_time AS shift_start, s.end_time AS shift_end
      FROM employees e
      LEFT JOIN shifts s ON s.id = e.shift_id
      WHERE e.device_user_id = ?
      LIMIT 1
    `).get(uid) || null;
  }

  buildFingerTestPayload(deviceUserId, punchTimeDate = new Date(), { mock = false } = {}) {
    const uid = String(deviceUserId || '').trim();
    const dt = (punchTimeDate instanceof Date && !Number.isNaN(punchTimeDate.getTime()))
      ? punchTimeDate
      : new Date();
    const employee = this.lookupEmployeeByDeviceId(uid);
    return {
      ok: true,
      device_user_id: uid,
      punch_time: formatDateTime(dt),
      mock: Boolean(mock),
      matched: Boolean(employee),
      employee: employee || null
    };
  }

  /**
   * Start a read-only live fingerprint test listener on the eSSL device.
   * NEVER saves punches to SQLite, NEVER marks attendance, NEVER clears device logs.
   */
  async startFingerprintTest(onEvent = () => {}) {
    await this.stopFingerprintTest();
    const config = this.settingsService.getDeviceConfig();

    if (config.mockMode) {
      return {
        ok: true,
        mock: true,
        message: 'Mock Device Mode is ON. Pick any employee (or an unmapped ID) below to simulate a fingerprint scan — attendance will NOT be marked.'
      };
    }

    if (this.isSyncing) {
      throw new Error('Attendance sync is currently running. Wait a moment and try again.');
    }

    let zk = null;
    try {
      zk = await this.connectClient(config);
      if (zk.connectionType !== 'tcp' || !zk.zklibTcp || !zk.zklibTcp.socket) {
        try { await zk.disconnect(); } catch (_e) { /* ignore */ }
        throw new Error('Live fingerprint test requires a TCP connection on port 4370.');
      }

      this.testZk = zk;

      // Auto-stop after 2 minutes so sockets are never left open accidentally
      this.testTimer = setTimeout(() => {
        this.stopFingerprintTest().catch(() => {});
      }, 120000);

      await zk.zklibTcp.getRealTimeLogs((raw) => {
        if (!raw || raw.userId == null) return;
        const payload = this.buildFingerTestPayload(raw.userId, raw.attTime, { mock: false });
        try { onEvent(payload); } catch (_e) { /* ignore */ }
      });

      return {
        ok: true,
        mock: false,
        ip: config.ip,
        port: config.port,
        message: `Listening on ${config.ip}:${config.port}. Ask the employee to scan their finger now (test only — attendance is NOT marked).`
      };
    } catch (err) {
      this.testZk = null;
      if (zk) {
        try { await zk.disconnect(); } catch (_e) { /* ignore */ }
      }
      throw new Error(this.formatDeviceError(err));
    }
  }

  async stopFingerprintTest() {
    if (this.testTimer) {
      clearTimeout(this.testTimer);
      this.testTimer = null;
    }
    const zk = this.testZk;
    this.testZk = null;
    if (zk) {
      try { await zk.disconnect(); } catch (_e) { /* ignore */ }
    }
    return { stopped: true };
  }

  getLibraryInfo() {
    return { ...LIBRARY_INFO };
  }

  logSync({ syncType, status, totalRead = 0, inserted = 0, duplicates = 0, unmapped = 0, message = '', performedBy = null, startedAt }) {
    const db = this.dbManager.getDb();
    db.prepare(`
      INSERT INTO device_sync_logs (
        sync_type, status, total_read, inserted_count, duplicate_count,
        unmapped_count, message, performed_by, started_at, finished_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
    `).run(
      syncType,
      status,
      totalRead,
      inserted,
      duplicates,
      unmapped,
      String(message || '').slice(0, 1000),
      performedBy || null,
      startedAt || formatDateTime(new Date())
    );
  }

  getSyncLogs(limit = 50) {
    return this.dbManager.getDb().prepare(`
      SELECT l.*, u.full_name AS performed_by_name
      FROM device_sync_logs l
      LEFT JOIN users u ON u.id = l.performed_by
      ORDER BY l.id DESC
      LIMIT ?
    `).all(Math.min(200, Math.max(1, Number(limit || 50))));
  }

  async connectClient(config) {
    const ip = String(config.ip || '').trim();
    const port = Number(config.port || 4370);
    const timeoutMs = Number(config.timeoutMs || 10000);
    const inport = Number(config.inport || 4000);
    const commKey = Number(config.commKey || 0);

    if (!ip) throw new Error('Device IP address is required.');

    const zk = new ZKLib(ip, port, timeoutMs, inport);
    await zk.createSocket();

    // Perform CMD_AUTH handshake if a non-zero Comm Key is configured
    if (commKey > 0) {
      if (zk.connectionType === 'tcp' && zk.zklibTcp && zk.zklibTcp.socket) {
        const authPayload = makeCommKey(commKey, zk.zklibTcp.sessionId || 0);
        const reply = await zk.zklibTcp.executeCmd(COMMANDS.CMD_AUTH, authPayload);
        const cmdId = reply && reply.length >= 2 ? reply.readUInt16LE(0) : 0;
        if (cmdId === COMMANDS.CMD_ACK_UNAUTH) {
          try { await zk.disconnect(); } catch (_err) { /* ignore */ }
          throw new Error('Device rejected the Comm Key (CMD_ACK_UNAUTH). Verify the key on the eSSL device menu.');
        }
      } else {
        try { await zk.disconnect(); } catch (_err) { /* ignore */ }
        throw new Error('Comm Key authentication is only supported over TCP. Ensure port 4370 TCP is reachable, or set Comm Key to 0.');
      }
    }

    return zk;
  }

  async testConnection(overrideConfig = null, performedBy = null) {
    const startedAt = formatDateTime(new Date());
    const config = overrideConfig
      ? { ...this.settingsService.getDeviceConfig(), ...overrideConfig }
      : this.settingsService.getDeviceConfig();

    if (config.mockMode) {
      const msg = `Mock device ready (simulated ${config.model || 'eSSL/ZK'} at ${config.ip}:${config.port}).`;
      this.logSync({ syncType: 'test', status: 'success', message: msg, performedBy, startedAt });
      return {
        ok: true,
        mock: true,
        protocol: 'mock',
        ip: config.ip,
        port: config.port,
        commKeyNote: LIBRARY_INFO.note,
        info: { userCounts: 4, logCounts: 120 },
        message: msg
      };
    }

    let zk = null;
    try {
      zk = await this.connectClient(config);
      let info = null;
      try {
        info = await zk.getInfo();
      } catch (_err) {
        info = null;
      }
      const msg = `Connected to ${config.ip}:${config.port} over ${String(zk.connectionType || 'tcp').toUpperCase()}.`;
      this.logSync({ syncType: 'test', status: 'success', message: msg, performedBy, startedAt });
      return {
        ok: true,
        mock: false,
        protocol: zk.connectionType || 'tcp',
        ip: config.ip,
        port: config.port,
        commKeyUsed: Number(config.commKey || 0) > 0,
        commKeyNote: LIBRARY_INFO.note,
        info,
        message: msg
      };
    } catch (err) {
      const msg = this.formatDeviceError(err);
      this.logSync({ syncType: 'test', status: 'error', message: msg, performedBy, startedAt });
      return {
        ok: false,
        mock: false,
        commKeyNote: LIBRARY_INFO.note,
        message: msg
      };
    } finally {
      if (zk) {
        try { await zk.disconnect(); } catch (_err) { /* ignore */ }
      }
    }
  }

  /**
   * Generate realistic offline test punches for mapped employees:
   *  - Multiple days of normal shift (single pair & lunch break pairs)
   *  - Overtime day
   *  - Overnight shift pair crossing midnight
   *  - One missing punch day to demonstrate "held for review"
   *  - Today's live punch-in (shows "Currently Inside" on Dashboard)
   */
  generateMockPunches() {
    const db = this.dbManager.getDb();
    const employees = db.prepare(`
      SELECT e.*, s.is_overnight
      FROM employees e
      LEFT JOIN shifts s ON s.id = e.shift_id
      WHERE e.is_active = 1 AND e.device_user_id IS NOT NULL AND e.device_user_id <> ''
      ORDER BY e.id ASC
    `).all();

    if (employees.length === 0) {
      return [];
    }

    const today = formatDate(new Date());
    const punches = [];

    for (let dOffset = 5; dOffset >= 1; dOffset--) {
      const dateStr = addDays(today, -dOffset);
      const dayOfWeek = parseDateTime(`${dateStr} 12:00:00`).getDay();
      if (dayOfWeek === 0) continue; // skip Sunday

      employees.forEach((emp, idx) => {
        const uid = String(emp.device_user_id);

        if (emp.is_overnight) {
          // Overnight shift 22:00 -> 07:00 next morning
          punches.push({ device_user_id: uid, punch_time: `${dateStr} 21:55:00`, punch_type: 'IN', source: 'mock' });
          punches.push({ device_user_id: uid, punch_time: `${addDays(dateStr, 1)} 07:08:00`, punch_type: 'OUT', source: 'mock' });
          return;
        }

        // Demonstrate missing punch for 2nd employee on 2 days ago
        if (idx === 1 && dOffset === 2) {
          punches.push({ device_user_id: uid, punch_time: `${dateStr} 09:04:00`, punch_type: 'IN', source: 'mock' });
          return;
        }

        // Demonstrate lunch break punch-out for 1st employee
        if (idx === 0) {
          punches.push({ device_user_id: uid, punch_time: `${dateStr} 08:57:00`, punch_type: 'IN', source: 'mock' });
          punches.push({ device_user_id: uid, punch_time: `${dateStr} 13:02:00`, punch_type: 'BREAK_OUT', source: 'mock' });
          punches.push({ device_user_id: uid, punch_time: `${dateStr} 14:00:00`, punch_type: 'BREAK_IN', source: 'mock' });
          punches.push({ device_user_id: uid, punch_time: `${dateStr} 18:05:00`, punch_type: 'OUT', source: 'mock' });
          return;
        }

        // Demonstrate late arrival (no separate penalty) on day 3 ago
        if (idx === 1 && dOffset === 3) {
          punches.push({ device_user_id: uid, punch_time: `${dateStr} 09:28:00`, punch_type: 'IN', source: 'mock' });
          punches.push({ device_user_id: uid, punch_time: `${dateStr} 18:00:00`, punch_type: 'OUT', source: 'mock' });
          return;
        }

        // Demonstrate overtime (11h raw - 1h break = 10h worked => 2h OT)
        if (idx === 2 && dOffset === 1) {
          punches.push({ device_user_id: uid, punch_time: `${dateStr} 08:55:00`, punch_type: 'IN', source: 'mock' });
          punches.push({ device_user_id: uid, punch_time: `${dateStr} 20:00:00`, punch_type: 'OUT', source: 'mock' });
          return;
        }

        // Standard day shift (single IN-OUT pair -> fixed 60m break deducted)
        punches.push({ device_user_id: uid, punch_time: `${dateStr} 09:00:00`, punch_type: 'IN', source: 'mock' });
        punches.push({ device_user_id: uid, punch_time: `${dateStr} 18:02:00`, punch_type: 'OUT', source: 'mock' });
      });
    }

    // Today: punch IN first two day-shift employees so Dashboard shows "Currently Inside"
    employees.filter((e) => !e.is_overnight).slice(0, 2).forEach((emp, idx) => {
      punches.push({
        device_user_id: String(emp.device_user_id),
        punch_time: `${today} ${idx === 0 ? '08:58:00' : '09:22:00'}`,
        punch_type: 'IN',
        source: 'mock'
      });
    });

    // Include one unmapped ID sample to verify unmapped detection
    punches.push({ device_user_id: '999', punch_time: `${today} 09:05:00`, punch_type: 'AUTO', source: 'mock' });

    return punches;
  }

  /**
   * Pull punches from device (or mock simulator).
   * NEVER clears device attendance logs.
   */
  async syncAttendances({ syncType = 'manual', performedBy = null } = {}) {
    if (this.isSyncing) {
      return { ok: false, message: 'A sync is already in progress. Please wait.' };
    }

    this.isSyncing = true;
    await this.stopFingerprintTest();
    const startedAt = formatDateTime(new Date());
    const config = this.settingsService.getDeviceConfig();

    try {
      let normalized = [];
      let effectiveType = syncType;

      if (config.mockMode) {
        effectiveType = syncType === 'auto' ? 'auto' : 'mock';
        normalized = this.generateMockPunches();
      } else {
        let zk = null;
        try {
          zk = await this.connectClient(config);
          // Read attendance logs ONLY — never call clearAttendanceLog()
          const result = await zk.getAttendances();
          const logs = result && Array.isArray(result.data) ? result.data : [];
          if (result && result.err && logs.length === 0) {
            throw result.err;
          }

          normalized = logs
            .filter((item) => item && item.deviceUserId != null && item.recordTime)
            .map((item) => {
              const dt = item.recordTime instanceof Date ? item.recordTime : new Date(item.recordTime);
              if (Number.isNaN(dt.getTime())) return null;
              return {
                device_user_id: String(item.deviceUserId).trim(),
                punch_time: formatDateTime(dt),
                punch_type: 'AUTO',
                source: 'device',
                device_ip: config.ip,
                raw_line: JSON.stringify({ userSn: item.userSn, id: item.deviceUserId, t: formatDateTime(dt) })
              };
            })
            .filter(Boolean);
        } finally {
          if (zk) {
            try { await zk.disconnect(); } catch (_err) { /* ignore */ }
          }
        }
      }

      const stats = this.attendanceService.ingestPunches(normalized, {
        source: config.mockMode ? 'mock' : 'device',
        deviceIp: config.ip,
        performedBy
      });

      this.settingsService.setMany({ last_sync_at: formatDateTime(new Date()) });

      const msg = `${config.mockMode ? '[MOCK] ' : ''}Read ${stats.total_read} log(s): ${stats.inserted_count} new, ${stats.duplicate_count} duplicate(s) skipped, ${stats.unmapped_count} unmapped.`;
      this.logSync({
        syncType: effectiveType,
        status: 'success',
        totalRead: stats.total_read,
        inserted: stats.inserted_count,
        duplicates: stats.duplicate_count,
        unmapped: stats.unmapped_count,
        message: msg,
        performedBy,
        startedAt
      });

      return { ok: true, ...stats, mock: config.mockMode, message: msg };
    } catch (err) {
      const msg = this.formatDeviceError(err);
      this.logSync({ syncType, status: 'error', message: msg, performedBy, startedAt });
      return { ok: false, message: msg };
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * Parse eSSL USB-exported .dat (TSV) or .csv attendance file.
   * Supports common formats:
   *  - eSSL attlog.dat:  <userId>\t<YYYY-MM-DD HH:MM:SS>\t<verify>\t<inOutMode>\t...
   *  - CSV with header or without header: user_id, punch_time [, punch_type]
   *  - Date formats: YYYY-MM-DD HH:MM(:SS) or DD/MM/YYYY HH:MM(:SS) or DD-MM-YYYY HH:MM(:SS)
   */
  parseAttendanceFileContent(content) {
    const lines = String(content || '')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'));

    const parsed = [];
    let skipped = 0;

    for (const line of lines) {
      // Split by tab first (standard eSSL .dat), else comma, else semicolon
      let parts;
      if (line.includes('\t')) parts = line.split('\t').map((s) => s.trim());
      else if (line.includes(',')) parts = line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
      else if (line.includes(';')) parts = line.split(';').map((s) => s.trim().replace(/^"|"$/g, ''));
      else parts = line.split(/\s{2,}/).map((s) => s.trim());

      if (parts.length < 2) {
        skipped += 1;
        continue;
      }

      // Skip CSV header rows
      const firstLower = parts[0].toLowerCase();
      if (firstLower === 'user_id' || firstLower === 'userid' || firstLower === 'device_user_id' || firstLower === 'emp_id' || firstLower === 'pin') {
        continue;
      }

      const deviceUserId = parts[0];
      let timeStr = parts[1];

      // Normalize DD/MM/YYYY or DD-MM-YYYY to YYYY-MM-DD
      const dmy = timeStr.match(/^(\d{2})[/-](\d{2})[/-](\d{4})\s+(\d{1,2}:\d{2}(?::\d{2})?)$/);
      if (dmy) {
        timeStr = `${dmy[3]}-${dmy[2]}-${dmy[1]} ${dmy[4]}`;
      }

      const dt = parseDateTime(timeStr);
      if (!deviceUserId || !dt) {
        skipped += 1;
        continue;
      }

      // Map eSSL in/out state codes if present (0=IN, 1=OUT, 4=BREAK_OUT, 5=BREAK_IN)
      let punchType = 'AUTO';
      const stateCandidate = parts.length >= 4 ? parts[3] : (parts.length >= 3 ? parts[2] : '');
      const upper = String(stateCandidate).toUpperCase();
      if (upper === 'IN') punchType = 'IN';
      else if (upper === 'OUT') punchType = 'OUT';
      else if (upper === 'BREAK_OUT' || upper === '4') punchType = 'BREAK_OUT';
      else if (upper === 'BREAK_IN' || upper === '5') punchType = 'BREAK_IN';
      else if (parts.length >= 4 && stateCandidate === '0') punchType = 'IN';
      else if (parts.length >= 4 && stateCandidate === '1') punchType = 'OUT';

      parsed.push({
        device_user_id: deviceUserId,
        punch_time: formatDateTime(dt),
        punch_type: punchType,
        source: 'usb_import',
        raw_line: line.slice(0, 200)
      });
    }

    return { records: parsed, skipped };
  }

  importFromFile(filePath, performedBy = null) {
    const startedAt = formatDateTime(new Date());
    try {
      if (!filePath || !fs.existsSync(filePath)) {
        throw new Error('Selected file does not exist.');
      }
      const content = fs.readFileSync(filePath, 'utf8');
      const { records, skipped } = this.parseAttendanceFileContent(content);
      if (records.length === 0) {
        throw new Error(`No valid punch records found in file (skipped ${skipped} line(s)).`);
      }

      const stats = this.attendanceService.ingestPunches(records, {
        source: 'usb_import',
        performedBy
      });

      const msg = `USB import: ${stats.inserted_count} new, ${stats.duplicate_count} duplicate(s), ${stats.unmapped_count} unmapped, ${skipped} line(s) skipped.`;
      this.logSync({
        syncType: 'usb_import',
        status: 'success',
        totalRead: stats.total_read,
        inserted: stats.inserted_count,
        duplicates: stats.duplicate_count,
        unmapped: stats.unmapped_count,
        message: msg,
        performedBy,
        startedAt
      });

      return { ok: true, ...stats, skipped, message: msg };
    } catch (err) {
      this.logSync({ syncType: 'usb_import', status: 'error', message: err.message, performedBy, startedAt });
      return { ok: false, message: err.message };
    }
  }

  formatDeviceError(err) {
    if (!err) return 'Unknown device communication error.';
    if (typeof err === 'string') return err;
    if (err.err && err.err.message) return `${err.command || 'Device'}: ${err.err.message}`;
    return err.message || String(err);
  }
}

module.exports = {
  EsslService,
  makeCommKey,
  LIBRARY_INFO
};
