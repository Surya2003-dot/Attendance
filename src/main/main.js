'use strict';

const path = require('path');
const { app, BrowserWindow, Menu } = require('electron');

const { DatabaseManager } = require('./db/database');
const { seedFullDemoDataset } = require('./db/demo-seed');
const { AuthManager } = require('./security/auth');
const { SettingsService } = require('./services/settings-service');
const { ShiftService } = require('./services/shift-service');
const { EmployeeService } = require('./services/employee-service');
const { HolidayLeaveService } = require('./services/holiday-leave-service');
const { AttendanceService } = require('./services/attendance-service');
const { PayrollService } = require('./services/payroll-service');
const { ReportService } = require('./services/report-service');
const { ExportService } = require('./services/export-service');
const { EsslService } = require('./device/essl-service');
const { InventoryService } = require('./services/inventory-service');
const { registerIpcHandlers } = require('./ipc/handlers');

let mainWindow = null;
let dbManager = null;
let settingsService = null;
let esslService = null;
let autoSyncTimer = null;

function stopAutoSync() {
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer);
    autoSyncTimer = null;
  }
}

function restartAutoSync() {
  stopAutoSync();
  if (!settingsService || !esslService) return;
  const cfg = settingsService.getDeviceConfig();
  if (!cfg.autoSyncEnabled) return;

  const intervalMs = Math.max(1, cfg.autoSyncIntervalMin) * 60 * 1000;
  autoSyncTimer = setInterval(async () => {
    const result = await esslService.syncAttendances({ syncType: 'auto', performedBy: null });
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('device:auto-sync-result', result);
    }
  }, intervalMs);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 840,
    minWidth: 1080,
    minHeight: 700,
    title: 'SURYA CODE Attendance & Payroll',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    backgroundColor: '#f1f5f9',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Single-instance lock prevents concurrent SQLite writes from duplicate app launches
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    const dbPath = path.join(app.getPath('userData'), 'surya-code-payroll.db');
    dbManager = new DatabaseManager(dbPath);
    dbManager.init();
    dbManager.seedDemoEmployeesIfEmpty();

    const authManager = new AuthManager();
    settingsService = new SettingsService(dbManager);
    const shiftService = new ShiftService(dbManager);
    const employeeService = new EmployeeService(dbManager);
    const holidayLeaveService = new HolidayLeaveService(dbManager);
    const attendanceService = new AttendanceService(dbManager, settingsService);
    const payrollService = new PayrollService(dbManager, settingsService, attendanceService);
    const reportService = new ReportService(dbManager, settingsService, attendanceService, payrollService);
    const exportService = new ExportService();
    esslService = new EsslService(dbManager, settingsService, attendanceService);
    const inventoryService = new InventoryService(dbManager);

    // Seed 30 demo manufacturing employees + Oct–Dec 2026 attendance, holidays, leaves, gate passes & payrolls (once)
    try {
      seedFullDemoDataset({ dbManager, settingsService, attendanceService, payrollService });
    } catch (err) {
      console.error('[demo-seed]', err.message);
    }

    // Seed demo manufacturing inventory products & stock history (once)
    try {
      inventoryService.seedDemoInventoryIfEmpty();
    } catch (err) {
      console.error('[inventory-seed]', err.message);
    }

    registerIpcHandlers({
      getMainWindow: () => mainWindow,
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
    });

    createWindow();
    restartAutoSync();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', () => {
    stopAutoSync();
    if (dbManager) dbManager.close();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
