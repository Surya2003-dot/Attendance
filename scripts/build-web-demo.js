'use strict';

/**
 * Generates a static, zero-backend GitHub Pages demo inside docs/
 * using the REAL Electron renderer UI + real SQLite-computed snapshot data.
 *
 * Run with:
 *   $env:ELECTRON_RUN_AS_NODE="1"
 *   .\node_modules\.bin\electron.cmd scripts\build-web-demo.js
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC_RENDERER = path.join(ROOT, 'src', 'renderer');
const OUT_DIR = path.join(ROOT, 'docs');

const { DatabaseManager } = require('../src/main/db/database');
const { seedFullDemoDataset } = require('../src/main/db/demo-seed');
const { SettingsService } = require('../src/main/services/settings-service');
const { ShiftService } = require('../src/main/services/shift-service');
const { EmployeeService } = require('../src/main/services/employee-service');
const { HolidayLeaveService } = require('../src/main/services/holiday-leave-service');
const { AttendanceService } = require('../src/main/services/attendance-service');
const { PayrollService } = require('../src/main/services/payroll-service');
const { ReportService } = require('../src/main/services/report-service');
const { EsslService } = require('../src/main/device/essl-service');
const { InventoryService } = require('../src/main/services/inventory-service');
const { formatDate, getDateRange } = require('../src/main/services/attendance-engine');

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirRecursive(srcPath, destPath);
    else fs.copyFileSync(srcPath, destPath);
  }
}

function buildSnapshot() {
  const tmpDb = path.join(os.tmpdir(), `surya-web-demo-${Date.now()}.db`);
  const dbManager = new DatabaseManager(tmpDb);
  dbManager.init();
  dbManager.seedDemoEmployeesIfEmpty();

  const settingsService = new SettingsService(dbManager);
  const shiftService = new ShiftService(dbManager);
  const employeeService = new EmployeeService(dbManager);
  const holidayLeaveService = new HolidayLeaveService(dbManager);
  const attendanceService = new AttendanceService(dbManager, settingsService);
  const payrollService = new PayrollService(dbManager, settingsService, attendanceService);
  const reportService = new ReportService(dbManager, settingsService, attendanceService, payrollService);
  const esslService = new EsslService(dbManager, settingsService, attendanceService);
  const inventoryService = new InventoryService(dbManager);

  seedFullDemoDataset({ dbManager, settingsService, attendanceService, payrollService, force: true });
  inventoryService.seedDemoInventoryIfEmpty();

  const todayStr = formatDate(new Date());
  const startDate = '2026-10-01';
  const endDate = todayStr >= '2026-12-21' ? todayStr : '2026-12-21';
  const months = ['2026-10', '2026-11', '2026-12'];

  function stripAttendanceRow(r) {
    if (!r || typeof r !== 'object') return r;
    const copy = { ...r };
    delete copy.pairs_json;
    delete copy.raw_punches;
    return copy;
  }

  function stripPayrollItem(i) {
    if (!i || typeof i !== 'object') return i;
    const copy = { ...i };
    delete copy.emp_snapshot_json;
    delete copy.rules_snapshot_json;
    delete copy.daily_breakdown_json;
    if (Array.isArray(copy.daily_breakdown)) {
      copy.daily_breakdown = copy.daily_breakdown.map((d) => ({
        date: d.date,
        status: d.status,
        first_in: d.first_in,
        last_out: d.last_out,
        worked_hours: d.worked_hours,
        regular_hours: d.regular_hours,
        overtime_hours: d.overtime_hours,
        credit_hours: d.credit_hours,
        late_minutes: d.late_minutes,
        break_deducted_minutes: d.break_deducted_minutes,
        notes: d.notes || ''
      }));
    }
    return copy;
  }

  const employees = employeeService.list({ includeInactive: true });
  const employeeProfiles = {};
  for (const e of employees) {
    const prof = employeeService.getEmployeeProfileHistory(e.id);
    if (prof) {
      if (Array.isArray(prof.recentAttendance)) {
        prof.recentAttendance = prof.recentAttendance.slice(0, 45).map(stripAttendanceRow);
      }
      if (Array.isArray(prof.attendanceHistory)) {
        prof.attendanceHistory = prof.attendanceHistory.slice(0, 45).map(stripAttendanceRow);
      }
      if (Array.isArray(prof.payrollHistory)) {
        prof.payrollHistory = prof.payrollHistory.map(stripPayrollItem);
      }
    }
    employeeProfiles[e.id] = prof;
  }

  const dailyAttendanceByDate = {};
  const allDates = getDateRange(startDate, endDate);
  for (const d of allDates) {
    dailyAttendanceByDate[d] = attendanceService.getDailyAttendance(d, {}).map(stripAttendanceRow);
  }

  const payrollRuns = {};
  for (const m of months) {
    const pack = payrollService.getRun(m);
    if (pack) {
      if (pack.run) {
        pack.run = { ...pack.run };
        delete pack.run.rules_snapshot_json;
      }
      if (Array.isArray(pack.items)) {
        pack.items = pack.items.map(stripPayrollItem);
      }
    }
    payrollRuns[m] = pack;
  }

  const reports = {
    daily: { [todayStr]: reportService.getDailyReport(todayStr) },
    monthly: {},
    late: {},
    overtime: {},
    salary_register: {},
    bank_transfer: {},
    statutory: {}
  };
  for (const m of months) {
    reports.monthly[m] = reportService.getMonthlyReport(m);
    reports.late[m] = reportService.getLateReport(m);
    reports.overtime[m] = reportService.getOvertimeReport(m);
    reports.salary_register[m] = reportService.getSalaryRegister(m);
    reports.bank_transfer[m] = reportService.getBankTransferReport(m);
    reports.statutory[m] = reportService.getStatutoryReport(m);
  }

  const db = dbManager.getDb();
  const users = db.prepare(
    'SELECT id, username, full_name, role, is_active, created_at FROM users ORDER BY id ASC'
  ).all();

  const snapshot = {
    generatedAt: new Date().toISOString(),
    today: todayStr,
    defaultMonth: '2026-12',
    company: settingsService.getCompanyInfo(),
    settings: settingsService.getAll(),
    users,
    departments: employeeService.listDepartments(),
    designations: employeeService.listDesignations(),
    boardingPlaces: employeeService.listBoardingPlaces(),
    shifts: shiftService.list({ includeInactive: true }),
    employees,
    employeeProfiles,
    holidays: holidayLeaveService.listHolidays(),
    leaves: holidayLeaveService.listLeaves({}),
    gatePasses: holidayLeaveService.listGatePasses({}),
    auditLogs: attendanceService.getAuditLogs({ limit: 100 }),
    unmappedUsers: attendanceService.getUnmappedDeviceUsers(),
    deviceInfo: {
      config: settingsService.getDeviceConfig(),
      library: esslService.getLibraryInfo(),
      logs: esslService.getSyncLogs(50)
    },
    dashboardStats: attendanceService.getDashboardStats(todayStr),
    dailyAttendanceByDate,
    payrollRuns,
    reports,
    inventoryProducts: inventoryService.listProducts({ includeInactive: true }),
    inventoryCategories: inventoryService.getCategories(),
    inventoryCategoryItems: inventoryService.listCategories(),
    inventoryMovements: inventoryService.listMovements({ limit: 300 })
  };

  dbManager.close();
  for (const suffix of ['', '-shm', '-wal']) {
    const f = tmpDb + suffix;
    if (fs.existsSync(f)) {
      try { fs.unlinkSync(f); } catch (_e) { /* ignore */ }
    }
  }
  return snapshot;
}

function buildDocs() {
  console.log('Generating real SQLite demo snapshot...');
  const snapshot = buildSnapshot();

  // Copy static assets from src/renderer -> docs
  fs.mkdirSync(OUT_DIR, { recursive: true });
  copyDirRecursive(path.join(SRC_RENDERER, 'vendor'), path.join(OUT_DIR, 'vendor'));
  copyDirRecursive(path.join(SRC_RENDERER, 'css'), path.join(OUT_DIR, 'css'));
  copyDirRecursive(path.join(SRC_RENDERER, 'js'), path.join(OUT_DIR, 'js'));
  fs.mkdirSync(path.join(OUT_DIR, 'assets'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'assets', 'logo.svg'), path.join(OUT_DIR, 'assets', 'logo.svg'));

  // Write .nojekyll so GitHub Pages serves everything untouched
  fs.writeFileSync(path.join(OUT_DIR, '.nojekyll'), '');

  // Write compact JSON snapshot as window.DEMO_DATA
  const dataPath = path.join(OUT_DIR, 'js', 'demo-data.js');
  const jsPayload = `'use strict';\nwindow.DEMO_DATA = ${JSON.stringify(snapshot)};\n`;
  fs.writeFileSync(dataPath, jsPayload, 'utf8');

  // Transform src/renderer/index.html -> docs/index.html
  let html = fs.readFileSync(path.join(SRC_RENDERER, 'index.html'), 'utf8');
  html = html.replace(/\.\.\/\.\.\/assets\/logo\.svg/g, 'assets/logo.svg');
  html = html.replace(
    'Attendance &amp; Payroll Desktop Suite',
    'Attendance &amp; Payroll <span class="badge bg-primary-subtle text-primary ms-1">Live HR Demo</span>'
  );
  html = html.replace(
    'Offline SQLite Ready',
    'Live Web Demo (Sample Data)'
  );
  html = html.replace(
    '<script src="js/views/device.js"></script>',
    '<script src="js/views/device.js?v=8"></script>'
  );
  html = html.replace(
    '<script src="js/views/reports.js"></script>',
    '<script src="js/views/reports.js?v=4"></script>'
  );
  html = html.replace(
    '<script src="js/views/dashboard.js"></script>',
    '<script src="js/views/dashboard.js?v=4"></script>'
  );
  html = html.replace(
    '<script src="js/views/employees.js"></script>',
    '<script src="js/views/employees.js?v=6"></script>'
  );
  html = html.replace(
    '<script src="js/views/attendance.js"></script>',
    '<script src="js/views/attendance.js?v=4"></script>'
  );
  html = html.replace(
    '<script src="js/views/holidays.js"></script>',
    '<script src="js/views/holidays.js?v=4"></script>'
  );
  html = html.replace(
    '<script src="js/views/payroll.js"></script>',
    '<script src="js/views/payroll.js?v=4"></script>'
  );
  html = html.replace(
    '<link rel="stylesheet" href="css/app.css" />',
    '<link rel="stylesheet" href="css/app.css?v=11" />'
  );
  html = html.replace(
    '<script src="js/views/inventory.js"></script>',
    '<script src="js/views/inventory.js?v=11"></script>'
  );
  html = html.replace(
    '<script src="js/api.js"></script>',
    '<script src="js/demo-data.js?v=10"></script>\n  <script src="js/demo-preload.js?v=10"></script>\n  <script src="js/api.js"></script>'
  );
  // Add friendly demo footer notice inside login card
  html = html.replace(
    '<div><strong>Default Staff:</strong> <code>staff</code> / <code>staff123</code></div>',
    '<div><strong>Default Staff:</strong> <code>staff</code> / <code>staff123</code></div>\n        <div class="mt-1 text-primary"><i class="bi bi-info-circle me-1"></i>Browser preview with 30 demo employees (Oct&ndash;Dec 2026). Full offline SQLite &amp; eSSL LAN sync run in the Windows desktop app.</div>'
  );

  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), html, 'utf8');

  const sizeMb = (fs.statSync(dataPath).size / (1024 * 1024)).toFixed(2);
  console.log(`Built GitHub Pages web demo in docs/ (demo-data.js: ${sizeMb} MB)`);
}

buildDocs();
