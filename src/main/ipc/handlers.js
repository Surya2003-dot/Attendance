'use strict';

const { ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { hashPassword } = require('../security/auth');
const { seedFullDemoDataset } = require('../db/demo-seed');

function registerIpcHandlers({
  getMainWindow,
  dbManager,
  authManager,
  settingsService,
  shiftService,
  employeeService,
  holidayLeaveService,
  attendanceService,
  payrollService,
  reportService,
  exportService,
  esslService,
  inventoryService,
  restartAutoSync
}) {
  // Helper: wrap every IPC handler with consistent { ok, data, error } response
  function handle(channel, fn) {
    ipcMain.handle(channel, async (_event, payload) => {
      try {
        const data = await fn(payload || {});
        return { ok: true, data };
      } catch (err) {
        console.error(`[IPC ${channel}]`, err.message);
        return { ok: false, error: err.message || 'Operation failed.' };
      }
    });
  }

  // ---- Auth ----
  handle('auth:login', ({ username, password }) => {
    const user = authManager.login(dbManager.getDb(), username, password);
    return {
      user,
      company: settingsService.getCompanyInfo()
    };
  });

  handle('auth:logout', () => {
    authManager.logout();
    return true;
  });

  handle('auth:me', () => ({
    user: authManager.getCurrentUser(),
    company: settingsService.getCompanyInfo()
  }));

  // ---- Users (Admin only) ----
  handle('users:list', () => {
    authManager.requireRole(['admin']);
    return dbManager.getDb().prepare(
      'SELECT id, username, full_name, role, is_active, created_at FROM users ORDER BY id ASC'
    ).all();
  });

  handle('users:save', (data) => {
    authManager.requireRole(['admin']);
    const db = dbManager.getDb();
    const username = String(data.username || '').trim();
    const fullName = String(data.full_name || '').trim();
    const role = data.role === 'admin' ? 'admin' : 'staff';
    const isActive = data.is_active === false || data.is_active === 0 ? 0 : 1;

    if (!username || !fullName) throw new Error('Username and full name are required.');

    if (data.id) {
      if (data.password && String(data.password).trim().length > 0) {
        const hash = hashPassword(String(data.password));
        db.prepare(`
          UPDATE users SET username = ?, full_name = ?, role = ?, is_active = ?, password_hash = ?, updated_at = datetime('now', 'localtime')
          WHERE id = ?
        `).run(username, fullName, role, isActive, hash, Number(data.id));
      } else {
        db.prepare(`
          UPDATE users SET username = ?, full_name = ?, role = ?, is_active = ?, updated_at = datetime('now', 'localtime')
          WHERE id = ?
        `).run(username, fullName, role, isActive, Number(data.id));
      }
      return { updated: true };
    }

    if (!data.password || String(data.password).length < 4) {
      throw new Error('Password (minimum 4 characters) is required for new users.');
    }
    const hash = hashPassword(String(data.password));
    db.prepare(`
      INSERT INTO users (username, full_name, password_hash, role, is_active)
      VALUES (?, ?, ?, ?, ?)
    `).run(username, fullName, hash, role, isActive);
    return { created: true };
  });

  // ---- Dashboard ----
  handle('dashboard:stats', ({ date, boardingPlace }) => {
    authManager.requireAuth();
    return attendanceService.getDashboardStats(date, { boardingPlace });
  });

  // ---- Employees ----
  handle('employees:list', (opts) => {
    authManager.requireAuth();
    return employeeService.list(opts);
  });

  handle('employees:departments', () => {
    authManager.requireAuth();
    return employeeService.getDepartments();
  });

  handle('employees:boardingPlaces', () => {
    authManager.requireAuth();
    return employeeService.getBoardingPlaces();
  });

  handle('departments:list', () => {
    authManager.requireAuth();
    return employeeService.listDepartments();
  });

  handle('departments:add', ({ name }) => {
    authManager.requireRole(['admin']);
    return employeeService.addDepartment(name);
  });

  handle('departments:delete', ({ id }) => {
    authManager.requireRole(['admin']);
    return employeeService.deleteDepartment(id);
  });

  handle('designations:list', () => {
    authManager.requireAuth();
    return employeeService.listDesignations();
  });

  handle('designations:add', ({ name }) => {
    authManager.requireRole(['admin']);
    return employeeService.addDesignation(name);
  });

  handle('designations:delete', ({ id }) => {
    authManager.requireRole(['admin']);
    return employeeService.deleteDesignation(id);
  });

  handle('boarding:list', () => {
    authManager.requireAuth();
    return employeeService.listBoardingPlaces();
  });

  handle('boarding:add', ({ name }) => {
    authManager.requireRole(['admin']);
    return employeeService.addBoardingPlace(name);
  });

  handle('boarding:delete', ({ id }) => {
    authManager.requireRole(['admin']);
    return employeeService.deleteBoardingPlace(id);
  });

  handle('employees:save', (data) => {
    const user = authManager.requireRole(['admin']);
    const saved = employeeService.save(data, user.id);
    if (saved && saved.device_user_id) {
      const db = dbManager.getDb();
      const dates = db.prepare(`
        SELECT DISTINCT substr(punch_time, 1, 10) AS d
        FROM raw_punches
        WHERE employee_id = ? AND is_deleted = 0
      `).all(saved.id).map((r) => r.d);
      const { addDays } = require('../services/attendance-engine');
      const touched = new Set();
      for (const d of dates) {
        touched.add(d);
        touched.add(addDays(d, -1));
      }
      for (const d of [...touched].sort()) {
        if (!attendanceService.isMonthLocked(d.slice(0, 7))) {
          attendanceService.recomputeDate(d, saved.id);
        }
      }
    }
    return saved;
  });

  handle('employees:profile', ({ id }) => {
    authManager.requireAuth();
    return employeeService.getEmployeeProfileHistory(id);
  });

  handle('employees:toggleActive', ({ id, isActive }) => {
    authManager.requireRole(['admin']);
    return employeeService.toggleActive(id, isActive);
  });

  handle('employees:seedDemo', () => {
    authManager.requireRole(['admin']);
    return seedFullDemoDataset({ dbManager, settingsService, attendanceService, payrollService, force: true });
  });

  handle('employees:bulkAssignShift', ({ employeeIds, shiftId }) => {
    const user = authManager.requireRole(['admin']);
    return employeeService.bulkAssignShift(employeeIds, shiftId, user.id);
  });

  handle('employees:importCsv', async () => {
    authManager.requireRole(['admin']);
    const result = await dialog.showOpenDialog(getMainWindow(), {
      title: 'Import Employees CSV',
      filters: [{ name: 'CSV Files (*.csv)', extensions: ['csv'] }],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths.length) return { canceled: true };
    const content = fs.readFileSync(result.filePaths[0], 'utf8');
    return employeeService.importFromCsv(content);
  });

  // ---- Gate Passes ----
  handle('gatepass:list', (opts) => {
    authManager.requireAuth();
    return holidayLeaveService.listGatePasses(opts);
  });

  handle('gatepass:save', (data) => {
    const user = authManager.requireRole(['admin']);
    return holidayLeaveService.saveGatePass(data, user.id);
  });

  handle('gatepass:delete', ({ id }) => {
    authManager.requireRole(['admin']);
    return holidayLeaveService.deleteGatePass(id);
  });

  // ---- Shifts ----
  handle('shifts:list', (opts) => {
    authManager.requireAuth();
    return shiftService.list(opts);
  });

  handle('shifts:save', (data) => {
    authManager.requireRole(['admin']);
    return shiftService.save(data);
  });

  handle('shifts:delete', ({ id }) => {
    authManager.requireRole(['admin']);
    return shiftService.delete(id);
  });

  // ---- Holidays & Leaves ----
  handle('holidays:list', ({ year }) => {
    authManager.requireAuth();
    return holidayLeaveService.listHolidays(year);
  });

  handle('holidays:save', (data) => {
    authManager.requireRole(['admin']);
    return holidayLeaveService.saveHoliday(data);
  });

  handle('holidays:delete', ({ id }) => {
    authManager.requireRole(['admin']);
    return holidayLeaveService.deleteHoliday(id);
  });

  handle('leaves:list', (opts) => {
    authManager.requireAuth();
    return holidayLeaveService.listLeaves(opts);
  });

  handle('leaves:save', (data) => {
    const user = authManager.requireRole(['admin']);
    return holidayLeaveService.saveLeave(data, user.id);
  });

  handle('leaves:delete', ({ id }) => {
    authManager.requireRole(['admin']);
    return holidayLeaveService.deleteLeave(id);
  });

  // ---- Attendance ----
  handle('attendance:daily', ({ date, department, boardingPlace, onlyMissing }) => {
    authManager.requireAuth();
    return attendanceService.getDailyAttendance(date, { department, boardingPlace, onlyMissing });
  });

  handle('attendance:detail', ({ employeeId, workDate }) => {
    authManager.requireAuth();
    return attendanceService.getEmployeeDayDetail(employeeId, workDate);
  });

  handle('attendance:addPunch', (payload) => {
    const user = authManager.requireRole(['admin']);
    return attendanceService.addManualPunch(payload, user);
  });

  handle('attendance:deletePunch', (payload) => {
    const user = authManager.requireRole(['admin']);
    return attendanceService.deletePunch(payload, user);
  });

  handle('attendance:auditLogs', (opts) => {
    authManager.requireAuth();
    return attendanceService.getAuditLogs(opts);
  });

  handle('attendance:unmapped', () => {
    authManager.requireAuth();
    return attendanceService.getUnmappedDeviceUsers();
  });

  // ---- eSSL Device ----
  handle('device:info', () => {
    authManager.requireAuth();
    return {
      config: settingsService.getDeviceConfig(),
      library: esslService.getLibraryInfo(),
      logs: esslService.getSyncLogs(50)
    };
  });

  handle('device:saveConfig', (updates) => {
    authManager.requireRole(['admin']);
    settingsService.setMany({
      device_model: updates.model,
      device_ip: updates.ip,
      device_port: updates.port,
      device_comm_key: updates.commKey,
      device_protocol: updates.protocol || 'tcp',
      device_timeout_ms: updates.timeoutMs || 10000,
      device_mock_mode: updates.mockMode ? '1' : '0',
      auto_sync_enabled: updates.autoSyncEnabled ? '1' : '0',
      auto_sync_interval_min: Math.max(1, Number(updates.autoSyncIntervalMin || 5))
    });
    restartAutoSync();
    return settingsService.getDeviceConfig();
  });

  handle('device:test', (overrideConfig) => {
    const user = authManager.requireAuth();
    return esslService.testConnection(overrideConfig, user.id);
  });

  handle('device:sync', () => {
    const user = authManager.requireAuth();
    return esslService.syncAttendances({ syncType: 'manual', performedBy: user.id });
  });

  handle('device:importFile', async () => {
    const user = authManager.requireRole(['admin']);
    const result = await dialog.showOpenDialog(getMainWindow(), {
      title: 'Import eSSL Attendance File (.dat / .csv)',
      filters: [
        { name: 'Attendance Logs (*.dat, *.csv, *.txt)', extensions: ['dat', 'csv', 'txt'] },
        { name: 'All Files', extensions: ['*'] }
      ],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths.length) {
      return { canceled: true };
    }
    return esslService.importFromFile(result.filePaths[0], user.id);
  });

  handle('device:importSample', () => {
    const user = authManager.requireRole(['admin']);
    const samplePath = path.join(__dirname, '..', 'device', 'sample-punches.dat');
    return esslService.importFromFile(samplePath, user.id);
  });

  handle('device:startFingerTest', () => {
    authManager.requireAuth();
    return esslService.startFingerprintTest((payload) => {
      const win = getMainWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send('device:finger-test-event', payload);
      }
    });
  });

  handle('device:stopFingerTest', () => {
    authManager.requireAuth();
    return esslService.stopFingerprintTest();
  });

  handle('device:simulateFingerTest', ({ deviceUserId }) => {
    authManager.requireAuth();
    const payload = esslService.buildFingerTestPayload(deviceUserId, new Date(), { mock: true });
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('device:finger-test-event', payload);
    }
    return payload;
  });

  // ---- Payroll ----
  handle('payroll:runs', () => {
    authManager.requireAuth();
    return payrollService.listRuns();
  });

  handle('payroll:getRun', ({ month }) => {
    authManager.requireAuth();
    return payrollService.getRun(month);
  });

  handle('payroll:generate', ({ month }) => {
    authManager.requireRole(['admin']);
    return payrollService.generatePayroll(month);
  });

  handle('payroll:lock', ({ month }) => {
    const user = authManager.requireRole(['admin']);
    return payrollService.lockPayroll(month, user);
  });

  handle('payroll:addAdjustment', (data) => {
    const user = authManager.requireRole(['admin']);
    return payrollService.addAdjustment(data, user);
  });

  handle('payroll:deleteAdjustment', ({ id }) => {
    authManager.requireRole(['admin']);
    return payrollService.deleteAdjustment(id);
  });

  // ---- Reports & Exports ----
  function buildReport(type, params) {
    const bp = params.boardingPlace || '';
    switch (type) {
      case 'daily': return reportService.getDailyReport(params.date, { boardingPlace: bp });
      case 'monthly': return reportService.getMonthlyReport(params.month, { boardingPlace: bp });
      case 'late': return reportService.getLateReport(params.month, { boardingPlace: bp });
      case 'overtime': return reportService.getOvertimeReport(params.month, { boardingPlace: bp });
      case 'salary_register': return reportService.getSalaryRegister(params.month, { boardingPlace: bp });
      case 'bank_transfer': return reportService.getBankTransferReport(params.month, { boardingPlace: bp });
      case 'statutory': return reportService.getStatutoryReport(params.month, { boardingPlace: bp });
      default: throw new Error(`Unknown report type: ${type}`);
    }
  }

  handle('reports:get', ({ type, params }) => {
    authManager.requireAuth();
    return buildReport(type, params || {});
  });

  handle('reports:payslip', ({ month, employeeId }) => {
    authManager.requireAuth();
    return reportService.getPayslip(month, employeeId);
  });

  handle('reports:exportExcel', async ({ type, params }) => {
    authManager.requireAuth();
    const report = buildReport(type, params || {});
    const defaultName = `SURYA-CODE-${type}-${(params && (params.month || params.date)) || 'report'}.xlsx`;
    const saveRes = await dialog.showSaveDialog(getMainWindow(), {
      title: 'Export Report to Excel',
      defaultPath: defaultName,
      filters: [{ name: 'Excel Workbook (*.xlsx)', extensions: ['xlsx'] }]
    });
    if (saveRes.canceled || !saveRes.filePath) return { canceled: true };
    return exportService.exportReportToExcel(report, saveRes.filePath);
  });

  handle('reports:exportPdf', async ({ type, params }) => {
    authManager.requireAuth();
    const report = buildReport(type, params || {});
    const defaultName = `SURYA-CODE-${type}-${(params && (params.month || params.date)) || 'report'}.pdf`;
    const saveRes = await dialog.showSaveDialog(getMainWindow(), {
      title: 'Export Report to PDF (A4)',
      defaultPath: defaultName,
      filters: [{ name: 'PDF Document (*.pdf)', extensions: ['pdf'] }]
    });
    if (saveRes.canceled || !saveRes.filePath) return { canceled: true };
    const html = exportService.buildReportHtml(report);
    return exportService.exportHtmlToPdf(html, saveRes.filePath, {
      landscape: report.columns.length > 9
    });
  });

  handle('reports:print', async ({ type, params }) => {
    authManager.requireAuth();
    const report = buildReport(type, params || {});
    const html = exportService.buildReportHtml(report);
    return exportService.printHtmlA4(html, { landscape: report.columns.length > 9 });
  });

  handle('reports:exportPayslipPdf', async ({ month, employeeId }) => {
    authManager.requireAuth();
    const payslip = reportService.getPayslip(month, employeeId);
    const code = (payslip.item.emp_snapshot && payslip.item.emp_snapshot.emp_code) || employeeId;
    const saveRes = await dialog.showSaveDialog(getMainWindow(), {
      title: 'Export Payslip to PDF (A4)',
      defaultPath: `PAYSLIP-${code}-${month}.pdf`,
      filters: [{ name: 'PDF Document (*.pdf)', extensions: ['pdf'] }]
    });
    if (saveRes.canceled || !saveRes.filePath) return { canceled: true };
    const html = exportService.buildPayslipHtml(payslip);
    return exportService.exportHtmlToPdf(html, saveRes.filePath, { landscape: false });
  });

  handle('reports:printPayslip', async ({ month, employeeId }) => {
    authManager.requireAuth();
    const payslip = reportService.getPayslip(month, employeeId);
    const html = exportService.buildPayslipHtml(payslip);
    return exportService.printHtmlA4(html, { landscape: false });
  });

  // ---- Settings & Backup/Restore ----
  handle('settings:getAll', () => {
    authManager.requireAuth();
    return settingsService.getAll();
  });

  handle('settings:save', (updates) => {
    authManager.requireRole(['admin']);
    const saved = settingsService.setMany(updates);
    restartAutoSync();
    return saved;
  });

  handle('db:backup', async () => {
    authManager.requireRole(['admin']);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
    const saveRes = await dialog.showSaveDialog(getMainWindow(), {
      title: 'Backup SQLite Database',
      defaultPath: `surya-code-backup-${stamp}.db`,
      filters: [{ name: 'SQLite Database (*.db)', extensions: ['db'] }]
    });
    if (saveRes.canceled || !saveRes.filePath) return { canceled: true };
    return dbManager.backupTo(saveRes.filePath);
  });

  handle('db:restore', async () => {
    authManager.requireRole(['admin']);
    const openRes = await dialog.showOpenDialog(getMainWindow(), {
      title: 'Restore SQLite Database Backup',
      filters: [{ name: 'SQLite Database (*.db)', extensions: ['db'] }],
      properties: ['openFile']
    });
    if (openRes.canceled || !openRes.filePaths.length) return { canceled: true };
    return dbManager.restoreFrom(openRes.filePaths[0]);
  });

  // ---- Inventory & Stock Maintenance ----
  handle('inventory:listProducts', (opts) => {
    authManager.requireAuth();
    return inventoryService.listProducts(opts);
  });

  handle('inventory:summary', () => {
    authManager.requireAuth();
    return inventoryService.getSummary();
  });

  handle('inventory:categories', () => {
    authManager.requireAuth();
    return inventoryService.getCategories();
  });

  handle('inventory:listCategories', () => {
    authManager.requireAuth();
    return inventoryService.listCategories();
  });

  handle('inventory:addCategory', ({ name }) => {
    authManager.requireRole(['admin']);
    return inventoryService.addCategory(name);
  });

  handle('inventory:deleteCategory', ({ id }) => {
    authManager.requireRole(['admin']);
    return inventoryService.deleteCategory(id);
  });

  handle('inventory:saveProduct', (data) => {
    const user = authManager.requireRole(['admin']);
    return inventoryService.saveProduct(data, user.id);
  });

  handle('inventory:toggleActive', ({ id, isActive }) => {
    authManager.requireRole(['admin']);
    return inventoryService.toggleProductActive(id, isActive);
  });

  handle('inventory:adjustStock', (data) => {
    const user = authManager.requireRole(['admin']);
    return inventoryService.adjustStock(data, user.id);
  });

  handle('inventory:listMovements', (opts) => {
    authManager.requireAuth();
    return inventoryService.listMovements(opts);
  });
}

module.exports = { registerIpcHandlers };
