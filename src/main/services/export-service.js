'use strict';

const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const { BrowserWindow } = require('electron');

function escapeHtml(val) {
  return String(val == null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

class ExportService {
  async exportReportToExcel(report, outputPath) {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'SURYA CODE Attendance & Payroll';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet(String(report.type || 'Report').slice(0, 31));
    const colCount = report.columns.length;

    // Company branding header
    sheet.mergeCells(1, 1, 1, colCount);
    const titleCell = sheet.getCell(1, 1);
    titleCell.value = `${report.company.name} — ${report.title}`;
    titleCell.font = { size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F285C' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
    sheet.getRow(1).height = 28;

    sheet.mergeCells(2, 1, 2, colCount);
    const subCell = sheet.getCell(2, 1);
    subCell.value = `${report.company.website} | ${report.company.email} | Generated: ${new Date().toLocaleString([], { hour12: true })}`;
    subCell.font = { size: 9, italic: true, color: { argb: 'FF475569' } };
    sheet.getRow(2).height = 18;

    // Table header row
    const headerRow = sheet.addRow(report.columns.map((c) => c.label));
    headerRow.height = 22;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
      };
    });

    // Data rows
    for (let i = 0; i < report.rows.length; i++) {
      const r = report.rows[i];
      const dataRow = sheet.addRow(report.columns.map((c) => (r[c.key] == null ? '' : r[c.key])));
      dataRow.eachCell((cell) => {
        cell.font = { size: 9.5 };
        if (i % 2 === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
        }
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
        };
      });
    }

    if (report.totals) {
      const tRow = sheet.addRow([]);
      tRow.getCell(1).value = 'TOTALS';
      tRow.getCell(1).font = { bold: true };
      const netIdx = report.columns.findIndex((c) => c.key === 'net_pay');
      if (netIdx >= 0) {
        const cell = tRow.getCell(netIdx + 1);
        cell.value = report.totals.net;
        cell.font = { bold: true };
      }
    }

    // Auto-size columns
    report.columns.forEach((col, idx) => {
      let maxLen = String(col.label).length + 2;
      for (const r of report.rows) {
        const len = String(r[col.key] == null ? '' : r[col.key]).length + 2;
        if (len > maxLen) maxLen = len;
      }
      sheet.getColumn(idx + 1).width = Math.min(36, Math.max(10, maxLen));
    });

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    await workbook.xlsx.writeFile(outputPath);
    return { path: outputPath, rows: report.rows.length };
  }

  buildReportHtml(report) {
    const thead = report.columns.map((c) => `<th>${escapeHtml(c.label)}</th>`).join('');
    const tbody = report.rows.map((r) => (
      `<tr>${report.columns.map((c) => `<td>${escapeHtml(r[c.key] == null ? '' : r[c.key])}</td>`).join('')}</tr>`
    )).join('');

    const totalsHtml = report.totals
      ? `<div class="totals">Gross: <strong>${escapeHtml(report.company.currencySymbol)}${Number(report.totals.gross).toFixed(2)}</strong> &nbsp;|&nbsp; Deductions/Advances: <strong>${escapeHtml(report.company.currencySymbol)}${Number(report.totals.deductions).toFixed(2)}</strong> &nbsp;|&nbsp; Net Pay: <strong>${escapeHtml(report.company.currencySymbol)}${Number(report.totals.net).toFixed(2)}</strong></div>`
      : '';

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(report.title)}</title>
<style>
  @page { size: A4 ${report.columns.length > 9 ? 'landscape' : 'portrait'}; margin: 12mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 10px; }
  .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f285c; padding-bottom: 8px; margin-bottom: 12px; }
  .brand { font-size: 16px; font-weight: 700; color: #0f285c; }
  .brand-sub { font-size: 9px; color: #475569; margin-top: 2px; }
  .title { font-size: 13px; font-weight: 600; color: #1e293b; text-align: right; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th { background: #0f285c; color: #ffffff; text-align: left; padding: 5px 6px; font-size: 9px; border: 1px solid #0f285c; }
  td { padding: 4px 6px; border: 1px solid #cbd5e1; font-size: 9px; }
  tr:nth-child(even) td { background: #f8fafc; }
  .totals { margin-top: 12px; padding: 8px; background: #eff6ff; border: 1px solid #bfdbfe; text-align: right; font-size: 11px; }
  .footer { margin-top: 16px; font-size: 8px; color: #64748b; display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; padding-top: 6px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(report.company.name)}</div>
      <div class="brand-sub">${escapeHtml(report.company.website)} &bull; ${escapeHtml(report.company.email)}</div>
    </div>
    <div class="title">${escapeHtml(report.title)}</div>
  </div>
  <table>
    <thead><tr>${thead}</tr></thead>
    <tbody>${tbody || `<tr><td colspan="${report.columns.length}" style="text-align:center;padding:14px;">No records found</td></tr>`}</tbody>
  </table>
  ${totalsHtml}
  <div class="footer">
    <span>Generated by ${escapeHtml(report.company.name)} Attendance &amp; Payroll</span>
    <span>Printed: ${escapeHtml(new Date().toLocaleString([], { hour12: true }))}</span>
  </div>
</body>
</html>`;
  }

  buildPayslipHtml(payslip) {
    const { company, run, item, adjustments } = payslip;
    const cur = escapeHtml(company.currencySymbol);
    const emp = item.emp_snapshot || {};
    const money = (v) => `${cur}${Number(v || 0).toFixed(2)}`;

    const adjAdd = adjustments.filter((a) => a.adj_type === 'addition');
    const adjDed = adjustments.filter((a) => a.adj_type === 'advance' || a.adj_type === 'deduction');

    const heldBanner = item.held_for_review
      ? `<div class="held-banner">HELD FOR REVIEW: ${item.missing_punch_days} day(s) have a missing punch. Please verify before releasing payment.</div>`
      : '';

    const totalAllDed = Number(item.advances_total || 0) + Number(item.deductions_total || 0)
      + Number(item.pf_employee || 0) + Number(item.esi_employee || 0) + Number(item.pt_amount || 0);

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Payslip ${escapeHtml(emp.emp_code)} - ${escapeHtml(run.payroll_month)}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 10.5px; }
  .sheet { border: 1.5px solid #0f285c; padding: 18px; border-radius: 4px; }
  .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f285c; padding-bottom: 10px; margin-bottom: 12px; }
  .brand { font-size: 19px; font-weight: 800; color: #0f285c; }
  .sub { font-size: 9.5px; color: #475569; margin-top: 2px; }
  .badge { background: ${run.status === 'locked' ? '#065f46' : '#92400e'}; color: #fff; padding: 3px 8px; border-radius: 3px; font-size: 9px; text-transform: uppercase; display: inline-block; margin-top: 4px; }
  .held-banner { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; padding: 7px 10px; margin-bottom: 10px; font-weight: 600; }
  .grid { width: 100%; border-collapse: collapse; margin-bottom: 11px; }
  .grid td { padding: 4px 7px; border: 1px solid #cbd5e1; font-size: 10px; }
  .grid .lbl { background: #f1f5f9; font-weight: 600; width: 17%; color: #334155; }
  .split { display: flex; gap: 10px; margin-bottom: 12px; }
  .split table { width: 50%; border-collapse: collapse; }
  .split th { background: #0f285c; color: #fff; padding: 5px 7px; text-align: left; font-size: 10px; }
  .split td { padding: 4px 7px; border: 1px solid #cbd5e1; font-size: 10px; }
  .amt { text-align: right; }
  .net-box { background: #eff6ff; border: 2px solid #0f285c; padding: 10px 16px; display: flex; justify-content: space-between; align-items: center; margin-top: 8px; }
  .net-amt { font-size: 19px; font-weight: 800; color: #0f285c; }
  .sigs { display: flex; justify-content: space-between; margin-top: 38px; font-size: 10px; color: #475569; }
  .sig-line { border-top: 1px solid #64748b; width: 180px; text-align: center; padding-top: 4px; }
  .footer { margin-top: 16px; border-top: 1px solid #e2e8f0; padding-top: 6px; font-size: 8.5px; color: #64748b; text-align: center; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="brand">${escapeHtml(company.name)}</div>
        <div class="sub">${escapeHtml(company.address)} &bull; ${escapeHtml(company.website)} &bull; ${escapeHtml(company.email)}</div>
      </div>
      <div style="text-align:right">
        <div style="font-size:14px;font-weight:700;">PAYSLIP — ${escapeHtml(run.payroll_month)}</div>
        <div class="badge">${escapeHtml(run.status)}</div>
      </div>
    </div>

    ${heldBanner}

    <table class="grid">
      <tr>
        <td class="lbl">Employee ID</td><td>${escapeHtml(emp.emp_code)}</td>
        <td class="lbl">Name</td><td><strong>${escapeHtml(emp.full_name)}</strong></td>
      </tr>
      <tr>
        <td class="lbl">Department</td><td>${escapeHtml(emp.department)}</td>
        <td class="lbl">Designation</td><td>${escapeHtml(emp.designation)} (${escapeHtml(emp.employment_type || 'Permanent')})</td>
      </tr>
      <tr>
        <td class="lbl">Shift</td><td>${escapeHtml(emp.shift_name)}</td>
        <td class="lbl">Pay Basis</td><td>${escapeHtml(String(emp.salary_type || '').toUpperCase())} (${money(item.hourly_rate)}/hr)</td>
      </tr>
      <tr>
        <td class="lbl">Bank A/C</td><td>${escapeHtml(emp.bank_name ? `${emp.bank_name} — ${emp.account_number}` : (emp.account_number || '-'))}</td>
        <td class="lbl">IFSC / PAN</td><td>${escapeHtml(emp.ifsc_code || '-')} / ${escapeHtml(emp.pan_number || '-')}</td>
      </tr>
      <tr>
        <td class="lbl">UAN (PF)</td><td>${escapeHtml(emp.uan_number || '-')}</td>
        <td class="lbl">ESIC No</td><td>${escapeHtml(emp.esic_number || '-')}</td>
      </tr>
    </table>

    <table class="grid">
      <tr>
        <td class="lbl">Working Days</td><td>${item.working_days_in_month} (${item.standard_daily_hours}h/d)</td>
        <td class="lbl">Present</td><td>${item.present_days}</td>
        <td class="lbl">Absent</td><td>${item.absent_days}</td>
        <td class="lbl">Late</td><td>${item.late_days}</td>
      </tr>
      <tr>
        <td class="lbl">Paid Holidays</td><td>${item.paid_holiday_days}</td>
        <td class="lbl">Paid Leave</td><td>${item.paid_leave_days}</td>
        <td class="lbl">Unpaid Leave</td><td>${item.unpaid_leave_days}</td>
        <td class="lbl">Payable Hrs</td><td><strong>${item.payable_hours} h</strong></td>
      </tr>
    </table>

    <div class="split">
      <table>
        <thead><tr><th>Earnings</th><th class="amt">Amount</th></tr></thead>
        <tbody>
          <tr><td>Basic Salary</td><td class="amt">${money(item.basic_pay != null ? item.basic_pay : item.regular_pay)}</td></tr>
          <tr><td>HRA / Other Allowances</td><td class="amt">${money(item.hra_allowance_pay || 0)}</td></tr>
          ${Number(item.overtime_pay || 0) > 0 ? `<tr><td>Overtime Pay (${item.overtime_hours} h)</td><td class="amt">${money(item.overtime_pay)}</td></tr>` : ''}
          ${Number(item.shift_allowance_pay || 0) > 0 ? `<tr><td>Shift Allowance (${item.shift_allowance_days} d)</td><td class="amt">${money(item.shift_allowance_pay)}</td></tr>` : ''}
          ${Number(item.attendance_bonus || 0) > 0 ? `<tr><td>Attendance Bonus</td><td class="amt">${money(item.attendance_bonus)}</td></tr>` : ''}
          ${adjAdd.map((a) => `<tr><td>${escapeHtml(a.title)}</td><td class="amt">${money(a.amount)}</td></tr>`).join('')}
          <tr style="font-weight:700;background:#f8fafc;"><td>Gross Earnings</td><td class="amt">${money(item.gross_pay)}</td></tr>
        </tbody>
      </table>
      <table>
        <thead><tr><th>Deductions</th><th class="amt">Amount</th></tr></thead>
        <tbody>
          ${Number(item.pf_employee || 0) > 0 ? `<tr><td>Provident Fund (PF)</td><td class="amt">${money(item.pf_employee)}</td></tr>` : ''}
          ${Number(item.esi_employee || 0) > 0 ? `<tr><td>ESI Contribution</td><td class="amt">${money(item.esi_employee)}</td></tr>` : ''}
          ${Number(item.pt_amount || 0) > 0 ? `<tr><td>Professional Tax (PT)</td><td class="amt">${money(item.pt_amount)}</td></tr>` : ''}
          ${adjDed.map((a) => `<tr><td>${escapeHtml(a.title)} (${escapeHtml(a.adj_type)})</td><td class="amt">${money(a.amount)}</td></tr>`).join('')}
          ${totalAllDed === 0 ? '<tr><td>None</td><td class="amt">0.00</td></tr>' : ''}
          <tr style="font-weight:700;background:#f8fafc;"><td>Total Deductions</td><td class="amt">${money(totalAllDed)}</td></tr>
        </tbody>
      </table>
    </div>

    <div class="net-box">
      <div style="font-size:12.5px;font-weight:700;">NET SALARY PAYABLE</div>
      <div class="net-amt">${money(item.net_pay)}</div>
    </div>

    <div class="sigs">
      <div class="sig-line">Employee Signature</div>
      <div class="sig-line">HR / Authorized Signatory</div>
    </div>
    <div class="footer">
      This is a computer-generated payslip from ${escapeHtml(company.name)} (${escapeHtml(company.website)} &bull; ${escapeHtml(company.email)}).
    </div>
  </div>
</body>
</html>`;
  }

  async exportHtmlToPdf(html, outputPath, { landscape = false } = {}) {
    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });
    try {
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      const pdfBuffer = await win.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        landscape
      });
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, pdfBuffer);
      return { path: outputPath, size: pdfBuffer.length };
    } finally {
      win.destroy();
    }
  }

  async printHtmlA4(html, { landscape = false } = {}) {
    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    return new Promise((resolve) => {
      win.webContents.print({ silent: false, printBackground: true, landscape }, (success, failureReason) => {
        win.destroy();
        resolve({ success, failureReason: failureReason || null });
      });
    });
  }
}

module.exports = { ExportService };
