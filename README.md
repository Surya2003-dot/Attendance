# SURYA CODE Attendance & Payroll

Complete offline **Manufacturing HR, Attendance & Payroll** desktop application built with **Electron**, **SQLite (`better-sqlite3`)**, **Bootstrap 5**, and **eSSL fingerprint device integration** (TCP port 4370 via `node-zklib` + USB `.dat`/`.csv` import).

**Brand:** SURYA CODE (`suryacode.com` • `suryacode26@gmail.com`)

---

## Live Interactive Demo (For HR Review)

> **GitHub Pages Demo:** https://surya2003-dot.github.io/Attendance/

### Demo Login Credentials
- **Admin:** `admin` / `admin123`
- **Staff:** `staff` / `staff123`

The live web demo runs the **exact same UI** directly in the browser with **30 pre-seeded manufacturing employees** and **October – December 2026** attendance, shifts, holidays, leaves, gate passes, **locked Oct/Nov payroll**, and **draft Dec payroll** (calculated from actual working hours).

*(Note: Real SQLite storage, eSSL LAN TCP 4370 syncing, and database backup/restore run in the offline Windows desktop app.)*

---

## Key Features
- **Dashboard:** Plant HR command center — Present, Absent, Late, Currently Inside, Missing Punches, Department breakdown, Upcoming Holidays.
- **Employees:** Full manufacturing master (Departments, Designations, Gender, Salary Date, Category, Bank/IFSC, Statutory UAN/ESIC/PAN/Aadhaar, Shift History, Bulk Shift Assign, Bulk CSV Import, Live Monthly ↔ Hourly rate calculator).
- **Shifts:** Day, Evening, Morning & Overnight shifts with break, grace period, shift allowance/day, and weekly off rules.
- **Attendance:** Multi IN-OUT pair tracking, overnight pairing across midnight, missing punch flags (never guessed), AM/PM timestamps, hours & minutes (`Xh Ym`) durations, manual edits with reason & full audit log.
- **Holidays, Leaves & Gate Passes:** Paid holidays, Sick/Casual/Comp-Off/Unpaid leaves, and factory Gate Passes.
- **eSSL Fingerprint Device Integration:** Isolated module (`src/main/device/essl-service.js`) supporting TCP port 4370, custom `CMD_AUTH` handshake attempt for Comm Key, mock device mode, and USB `.dat`/`.csv` fallback. Never clears device logs and never stores fingerprint templates.
- **Payroll & Monthly Salary:** Simplified 7-column salary sheet calculated from working hours with plain-English explanations, OT multiplier, PF/ESI/PT, Attendance Bonus, Shift Allowance, Advances/Deductions, immutable **Locked** payroll months, step-by-step Earnings & Deductions modal with day-by-day history, and A4 Payslip preview/PDF/print.
- **Reports & Exports:** Daily, Monthly, Late, Overtime, Salary Register, Bank Transfer/NEFT Sheet, Statutory PF/ESI/PT Summary, Individual Payslip (Excel `.xlsx`, A4 `.pdf`, print).
- **Security:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `scrypt` password hashing, Admin/Staff role-based access control.

---

## Running the Desktop App Locally

```bash
npm install
npm start
```

### Validate & Test
```bash
node scripts/validate.js
node scripts/test-payroll.js
```

### Build Windows Installer (`.exe`)
```bash
npm run dist:win
```

### Rebuild the GitHub Pages Web Demo (`docs/`)
```powershell
$env:ELECTRON_RUN_AS_NODE="1"
.\node_modules\.bin\electron.cmd scripts\build-web-demo.js
```

See [docs/SETUP_GUIDE.md](docs/SETUP_GUIDE.md) for eSSL fingerprint device network setup.
