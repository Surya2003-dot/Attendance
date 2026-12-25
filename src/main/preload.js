'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const api = {
  // Auth
  login: (username, password) => ipcRenderer.invoke('auth:login', { username, password }),
  logout: () => ipcRenderer.invoke('auth:logout'),
  me: () => ipcRenderer.invoke('auth:me'),

  // Users
  listUsers: () => ipcRenderer.invoke('users:list'),
  saveUser: (data) => ipcRenderer.invoke('users:save', data),

  // Dashboard
  getDashboardStats: (date, boardingPlace) => ipcRenderer.invoke('dashboard:stats', { date, boardingPlace }),

  // Employees
  listEmployees: (opts) => ipcRenderer.invoke('employees:list', opts),
  getDepartments: () => ipcRenderer.invoke('employees:departments'),
  getBoardingPlaces: () => ipcRenderer.invoke('employees:boardingPlaces'),
  listDepartments: () => ipcRenderer.invoke('departments:list'),
  addDepartment: (name) => ipcRenderer.invoke('departments:add', { name }),
  deleteDepartment: (id) => ipcRenderer.invoke('departments:delete', { id }),
  listDesignations: () => ipcRenderer.invoke('designations:list'),
  addDesignation: (name) => ipcRenderer.invoke('designations:add', { name }),
  deleteDesignation: (id) => ipcRenderer.invoke('designations:delete', { id }),
  listBoardingPlaces: () => ipcRenderer.invoke('boarding:list'),
  addBoardingPlace: (name) => ipcRenderer.invoke('boarding:add', { name }),
  deleteBoardingPlace: (id) => ipcRenderer.invoke('boarding:delete', { id }),
  saveEmployee: (data) => ipcRenderer.invoke('employees:save', data),
  getEmployeeProfile: (id) => ipcRenderer.invoke('employees:profile', { id }),
  toggleEmployeeActive: (id, isActive) => ipcRenderer.invoke('employees:toggleActive', { id, isActive }),
  seedDemoEmployees: () => ipcRenderer.invoke('employees:seedDemo'),
  bulkAssignShift: (employeeIds, shiftId) => ipcRenderer.invoke('employees:bulkAssignShift', { employeeIds, shiftId }),
  importEmployeesCsv: () => ipcRenderer.invoke('employees:importCsv'),

  // Gate Passes
  listGatePasses: (opts) => ipcRenderer.invoke('gatepass:list', opts),
  saveGatePass: (data) => ipcRenderer.invoke('gatepass:save', data),
  deleteGatePass: (id) => ipcRenderer.invoke('gatepass:delete', { id }),

  // Shifts
  listShifts: (opts) => ipcRenderer.invoke('shifts:list', opts),
  saveShift: (data) => ipcRenderer.invoke('shifts:save', data),
  deleteShift: (id) => ipcRenderer.invoke('shifts:delete', { id }),

  // Holidays & Leaves
  listHolidays: (year) => ipcRenderer.invoke('holidays:list', { year }),
  saveHoliday: (data) => ipcRenderer.invoke('holidays:save', data),
  deleteHoliday: (id) => ipcRenderer.invoke('holidays:delete', { id }),
  listLeaves: (opts) => ipcRenderer.invoke('leaves:list', opts),
  saveLeave: (data) => ipcRenderer.invoke('leaves:save', data),
  deleteLeave: (id) => ipcRenderer.invoke('leaves:delete', { id }),

  // Attendance
  getDailyAttendance: (opts) => ipcRenderer.invoke('attendance:daily', opts),
  getAttendanceDetail: (employeeId, workDate) => ipcRenderer.invoke('attendance:detail', { employeeId, workDate }),
  addManualPunch: (payload) => ipcRenderer.invoke('attendance:addPunch', payload),
  deletePunch: (payload) => ipcRenderer.invoke('attendance:deletePunch', payload),
  getAuditLogs: (opts) => ipcRenderer.invoke('attendance:auditLogs', opts),
  getUnmappedDeviceUsers: () => ipcRenderer.invoke('attendance:unmapped'),

  // Device
  getDeviceInfo: () => ipcRenderer.invoke('device:info'),
  saveDeviceConfig: (config) => ipcRenderer.invoke('device:saveConfig', config),
  testDeviceConnection: (config) => ipcRenderer.invoke('device:test', config),
  syncDevice: () => ipcRenderer.invoke('device:sync'),
  importAttendanceFile: () => ipcRenderer.invoke('device:importFile'),
  importSampleFile: () => ipcRenderer.invoke('device:importSample'),
  startFingerprintTest: () => ipcRenderer.invoke('device:startFingerTest'),
  stopFingerprintTest: () => ipcRenderer.invoke('device:stopFingerTest'),
  simulateFingerprintTest: (deviceUserId) => ipcRenderer.invoke('device:simulateFingerTest', { deviceUserId }),

  // Payroll
  listPayrollRuns: () => ipcRenderer.invoke('payroll:runs'),
  getPayrollRun: (month) => ipcRenderer.invoke('payroll:getRun', { month }),
  generatePayroll: (month) => ipcRenderer.invoke('payroll:generate', { month }),
  lockPayroll: (month) => ipcRenderer.invoke('payroll:lock', { month }),
  addAdjustment: (data) => ipcRenderer.invoke('payroll:addAdjustment', data),
  deleteAdjustment: (id) => ipcRenderer.invoke('payroll:deleteAdjustment', { id }),

  // Reports & Exports
  getReport: (type, params) => ipcRenderer.invoke('reports:get', { type, params }),
  getPayslip: (month, employeeId) => ipcRenderer.invoke('reports:payslip', { month, employeeId }),
  exportReportExcel: (type, params) => ipcRenderer.invoke('reports:exportExcel', { type, params }),
  exportReportPdf: (type, params) => ipcRenderer.invoke('reports:exportPdf', { type, params }),
  printReport: (type, params) => ipcRenderer.invoke('reports:print', { type, params }),
  exportPayslipPdf: (month, employeeId) => ipcRenderer.invoke('reports:exportPayslipPdf', { month, employeeId }),
  printPayslip: (month, employeeId) => ipcRenderer.invoke('reports:printPayslip', { month, employeeId }),

  // Settings & Backup
  getSettings: () => ipcRenderer.invoke('settings:getAll'),
  saveSettings: (updates) => ipcRenderer.invoke('settings:save', updates),
  backupDatabase: () => ipcRenderer.invoke('db:backup'),
  restoreDatabase: () => ipcRenderer.invoke('db:restore'),

  // Inventory & Stock Maintenance
  listInventoryProducts: (opts) => ipcRenderer.invoke('inventory:listProducts', opts),
  getInventorySummary: () => ipcRenderer.invoke('inventory:summary'),
  getInventoryCategories: () => ipcRenderer.invoke('inventory:categories'),
  listInventoryCategories: () => ipcRenderer.invoke('inventory:listCategories'),
  addInventoryCategory: (name) => ipcRenderer.invoke('inventory:addCategory', { name }),
  deleteInventoryCategory: (id) => ipcRenderer.invoke('inventory:deleteCategory', { id }),
  saveInventoryProduct: (data) => ipcRenderer.invoke('inventory:saveProduct', data),
  toggleInventoryProductActive: (id, isActive) => ipcRenderer.invoke('inventory:toggleActive', { id, isActive }),
  adjustInventoryStock: (data) => ipcRenderer.invoke('inventory:adjustStock', data),
  listInventoryMovements: (opts) => ipcRenderer.invoke('inventory:listMovements', opts),

  // Main -> Renderer push events
  onAutoSyncCompleted: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('device:auto-sync-result', listener);
    return () => ipcRenderer.removeListener('device:auto-sync-result', listener);
  },
  onFingerprintTestEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('device:finger-test-event', listener);
    return () => ipcRenderer.removeListener('device:finger-test-event', listener);
  }
};

contextBridge.exposeInMainWorld('api', Object.freeze(api));
