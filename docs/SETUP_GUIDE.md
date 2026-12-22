# SURYA CODE Attendance & Payroll — Setup Guide

**Brand:** SURYA CODE  
**Website:** https://suryacode.com  
**Support Email:** suryacode26@gmail.com  

---

## 1. First Launch & Default Login Credentials

After installing and opening **SURYA CODE Attendance & Payroll**:

| Role  | Username | Default Password | Access |
|-------|----------|------------------|--------|
| Admin | `admin`  | `admin123`       | Full access: employees, shifts, manual corrections, payroll run & lock, device settings, USB import, user accounts, DB backup/restore |
| Staff | `staff`  | `staff123`       | View dashboard, employees, shifts, attendance, reports, test connection, manual sync |

> **Security Tip:** Go to **Settings & Backup → User Accounts** immediately after setup and change both default passwords. Passwords are stored using `crypto.scrypt` with random per-user salts.

---

## 2. eSSL Fingerprint Device Network Setup (LAN TCP Port 4370)

All fingerprint enrollment stays **on the physical eSSL device**. This application never downloads or stores fingerprint templates—it only maps each employee's **Device User ID** (`PIN`) to their employee record.

### Step A: Configure the eSSL Device Menu
1. Press **M/OK** on the eSSL device and authenticate as device Admin.
2. Navigate to **Comm. → Ethernet** (exact label varies by firmware):
   - **IP Address:** Assign a static IP in your office subnet, e.g. `192.168.1.201`
   - **Subnet Mask:** `255.255.255.0`
   - **Gateway:** Your router IP, e.g. `192.168.1.1`
   - **DHCP:** **OFF** (use static IP so the address never changes after a reboot)
   - **TCP Comm Port:** `4370` (default)
3. Navigate to **Comm. → PC Connection** (or **Security**):
   - Note the **Comm Key** (default is `0`).
4. Verify PC ↔ Device connectivity from Windows Command Prompt:
   ```cmd
   ping 192.168.1.201
   ```
   And test TCP port 4370 in PowerShell:
   ```powershell
   Test-NetConnection -ComputerName 192.168.1.201 -Port 4370
   ```
   If `TcpTestSucceeded` is `False`, check LAN cable, subnet mismatch, VLAN isolation, or Windows Firewall outbound rules.

### Step B: Comm Key & `node-zklib` Compatibility Note
- This application uses **`node-zklib` v1.3.0** for LAN communication.
- **Transparency note:** Stock `node-zklib` v1.3.0 does **not** expose a built-in Comm Key parameter in its constructor.
- To support protected devices, SURYA CODE's isolated module (`src/main/device/essl-service.js`) adds a standard ZKTeco `CMD_AUTH` (command `1102`) handshake layer using `makeCommKey(key, sessionId)` over TCP whenever **Comm Key > 0**.
- If a specific eSSL firmware rejects `CMD_AUTH` (`CMD_ACK_UNAUTH`), either set the device's **Comm Key to `0`** on a trusted isolated LAN, or use **USB `.dat` / `.csv` import**.

### Step C: Device Model Compatibility
Standard ZKTeco/eSSL standalone TCP-4370 firmware models generally work (e.g., X990, K30, K90, F22, MB20, uFace series using legacy ZK protocol). **Always test on your exact `[DEVICE MODEL]`** using **eSSL Device → Test Connection** before turning off Mock Mode:
1. Open **eSSL Device** in the app.
2. Enter your device IP, Port (`4370`), Comm Key, and Model name.
3. Turn **OFF** *Mock Device Mode*.
4. Click **Save Settings**, then **Test Connection**.
5. Click **Sync Punches Now**.
6. Optional: Enable **Auto-sync** every 5 minutes (configurable).

### Safety Guarantees
- The app **never clears** attendance logs on the eSSL device.
- Duplicate punches are automatically skipped (`UNIQUE` constraint on `(device_user_id, punch_time)` plus 60-second debounce).
- Fingerprint templates are **never** read or stored in SQLite.

---

## 3. USB Fallback Import (`.dat` / `.csv`)

If the LAN is temporarily offline or your device is placed remotely:
1. Plug a FAT32 USB flash drive into the eSSL device.
2. On the device: **M/OK → USB Manager → Download → Download AttLog**.
3. Open **eSSL Device → USB Fallback Import** in the app.
4. Click **Import .dat / .csv File** and choose `attlog.dat` (or a `.csv` file).
5. Supported formats:
   - Tab-separated eSSL `.dat`: `101\t2026-12-01 09:00:00\t1\t0`
   - CSV: `101,2026-12-01 09:00:00,IN`
   - DD/MM/YYYY CSV: `101,01/12/2026 09:00:00,IN`

---

## 4. Salary & Attendance Rules (All Editable in Settings)

- **Worked hours:** Sum of IN–OUT pairs. The shift's fixed break is deducted **only** if the employee did not punch out for it (detected by >= 2 pairs with gap >= threshold, or explicit `BREAK_OUT`/`BREAK_IN`).
- **Overnight shifts:** Shifts marked *Overnight* (e.g., `22:00` → `07:00`) group punches across midnight using a non-overlapping shift window so the morning OUT punch stays on the shift start date.
- **Hourly employees:** `regular_hours × hourly_rate + overtime_hours × hourly_rate × OT_multiplier`
- **Monthly employees:** `hourly_rate = monthly_salary / (working_days_in_month × standard_daily_hours)`
- **Overtime:** Hours beyond standard daily hours (default `8`) are paid at `1.5×` (editable).
- **Paid holidays & paid leave:** Count as standard daily hours. Unpaid leave counts as `0`.
- **Late arrival:** Tracked in Attendance & Late Report, **not** penalised separately by default (since reduced hours already lower pay).
- **Missing punches:** Any day with an odd punch count is flagged as `missing_punch`, **never guessed**, and holds that employee's payroll for review.
- **Payroll lock:** Once a month is **Locked**, later changes to attendance, holidays, leaves, adjustments, or salary rules are blocked from altering that finalized payroll.

---

## 5. Database Location, Backup & Restore

- The SQLite database is stored offline in Windows user data:
  `%APPDATA%\surya-code-attendance-payroll\surya-code-payroll.db`
- Use **Settings & Backup → Backup Database (.db)** regularly (SQLite online backup API — safe while running).
- Restoring automatically verifies integrity (`PRAGMA quick_check`) and saves a `.pre-restore-*.bak` safety copy before replacing the active database.

---

## 6. Building from Source & Packaging Windows Installer

```cmd
npm install
npm run validate
npm test
npm start
npm run dist:win
```

`npm install` automatically bundles Bootstrap 5 & Bootstrap Icons into `src/renderer/vendor/` (zero CDN) and runs `electron-builder install-app-deps` to match `better-sqlite3` to Electron's ABI.
The Windows NSIS installer is output to `dist\SURYA CODE Attendance & Payroll-Setup-1.0.0.exe`.
