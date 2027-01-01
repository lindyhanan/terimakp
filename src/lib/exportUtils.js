import { formatDateId, formatDateTimeId } from './formatters'

/**
 * Ekspor data tabel ke file CSV/Excel yang kompatibel penuh dengan Microsoft Excel (UTF-8 BOM)
 */
export function exportRowsToExcelCsv(filename, columns, rows) {
  const escapeCell = (val) => {
    const str = val === null || val === undefined ? '' : String(val)
    if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes(';')) {
      return `"${str.replace(/"/g, '""')}"`
    }
    return str
  }

  const headerLine = columns.map((c) => escapeCell(c.header)).join(',')
  const bodyLines = rows.map((row) =>
    columns.map((c) => escapeCell(typeof c.accessor === 'function' ? c.accessor(row) : row[c.accessor])).join(',')
  )

  const csvContent = '\uFEFF' + [headerLine, ...bodyLines].join('\r\n')
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)

  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', `${filename}.csv`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * Cetak / Simpan PDF Bukti Serah Terima Kartu Pengemudi (Individu maupun Massal)
 * Memuat identitas penerima, daftar seluruh KP dalam transaksi, petugas penyerah, dan foto bukti penyerahan KP.
 */
export function printHandoverReceiptPdf(transaction) {
  const items = transaction.items || []
  const win = window.open('', '_blank', 'width=900,height=720')
  if (!win) {
    alert('Izinkan pop-up pada browser untuk mencetak dokumen PDF Bukti Serah Terima.')
    return
  }

  const rowsHtml = items
    .map(
      (item, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td><strong>${item.permit_number || '-'}</strong></td>
        <td><strong>${item.employee_name || '-'}</strong>${
          item.employee_nik
            ? `<br/><span style="font-size:10px;color:#475569;">KTP: ${item.employee_nik}${
                item.employee_badge ? ` | Badge: ${item.employee_badge}` : ''
              }</span>`
            : ''
        }</td>
        <td>${item.rig_code || '-'} — ${item.rig_name || ''}</td>
        <td>${formatDateId(item.expired_at)}</td>
      </tr>
    `
    )
    .join('')

  const photoUrl = transaction.photo_url || transaction.signature_data_url
  const photoHtml = photoUrl
    ? `<img src="${photoUrl}" alt="Foto Penyerahan KP" style="max-height:150px;max-width:260px;border-radius:6px;object-fit:contain;" />`
    : `<div style="height:90px;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:11px;">(Foto dokumentasi penyerahan KP tersimpan di sistem)</div>`

  const html = `
    <!doctype html>
    <html lang="id">
    <head>
      <meta charset="utf-8" />
      <title>Bukti Serah Terima KP — ${transaction.recipient_name || ''}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 28px; font-size: 12px; }
        .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1d4ed8; padding-bottom: 12px; margin-bottom: 18px; }
        .title { font-size: 18px; font-weight: 700; color: #1e3a8a; margin: 0; }
        .subtitle { font-size: 11px; color: #475569; margin: 3px 0 0; }
        .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; margin-bottom: 16px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
        th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; font-size: 11.5px; }
        th { background: #eff6ff; color: #1e3a8a; font-weight: 600; }
        .sig-box { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 24px; page-break-inside: avoid; }
        .sig-col { border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; text-align: center; }
        .disclaimer { margin-top: 24px; font-size: 10px; color: #64748b; border-top: 1px dashed #cbd5e1; padding-top: 8px; }
      </style>
    </head>
    <body>
      <div class="header">
        <div>
          <h1 class="title">BUKTI SERAH TERIMA KARTU PENGEMUDI (KP)</h1>
          <p class="subtitle">Serah Terima KP — Sistem Informasi Administrasi Kartu Pengemudi PHR</p>
        </div>
        <div style="text-align:right;">
          <div style="font-size:12px;font-weight:700;color:#1d4ed8;">${formatDateTimeId(transaction.handed_over_at)}</div>
          <div style="font-size:11px;color:#475569;">Status: ${transaction.status === 'completed' ? 'SELESAI (SAH)' : 'DIBATALKAN'}</div>
        </div>
      </div>

      <div class="meta-grid">
        <div>
          <div><strong>Penerima KP:</strong> ${transaction.recipient_name}</div>
          <div><strong>Identitas Penerima (No. KTP / Badge):</strong> ${transaction.recipient_identifier || '-'}</div>
          <div><strong>Jumlah Kartu Diserahkan:</strong> ${items.length} Kartu Pengemudi</div>
        </div>
        <div>
          <div><strong>Waktu Penyerahan:</strong> ${formatDateTimeId(transaction.handed_over_at)}</div>
          <div><strong>Petugas Penyerah (Admin):</strong> ${transaction.handed_over_by_name || 'Admin KP'}</div>
          <div><strong>Catatan Transaksi:</strong> ${transaction.notes || '-'}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width:36px;text-align:center;">No</th>
            <th>Nomor Permit KP</th>
            <th>Nama Karyawan Pemilik</th>
            <th>Rig Asal</th>
            <th>Tanggal Expired</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <div class="sig-box">
        <div class="sig-col">
          <div style="font-weight:600;margin-bottom:8px;">Petugas Administrasi & Penerima KP</div>
          <div style="min-height:110px;display:flex;flex-direction:column;justify-content:center;gap:6px;text-align:left;font-size:11.5px;padding:4px 8px;">
            <div><strong>Diserahkan Oleh:</strong> ${transaction.handed_over_by_name || 'Admin KP'}</div>
            <div><strong>Diterima Oleh:</strong> ${transaction.recipient_name}</div>
            <div><strong>Identitas Penerima:</strong> ${transaction.recipient_identifier || '-'}</div>
          </div>
        </div>
        <div class="sig-col">
          <div style="font-weight:600;margin-bottom:8px;">Foto Bukti Penyerahan KP</div>
          <div style="min-height:110px;display:flex;align-items:center;justify-content:center;">${photoHtml}</div>
        </div>
      </div>

      <div class="disclaimer">
        Dokumen ini dihasilkan otomatis oleh sistem <strong>Serah Terima KP</strong> pada ${formatDateTimeId(new Date().toISOString())}.
        Foto dokumentasi penyerahan pada dokumen ini merupakan bukti operasional penyerahan fisik Kartu Pengemudi kepada penerima.
      </div>

      <script>
        window.onload = function() { window.print(); };
      </script>
    </body>
    </html>
  `

  win.document.open()
  win.document.write(html)
  win.document.close()
}

/**
 * Cetak / Simpan PDF Laporan Rekapitulasi
 */
export function printReportTablePdf(reportTitle, subtitle, columns, rows) {
  const win = window.open('', '_blank', 'width=1024,height=740')
  if (!win) {
    alert('Izinkan pop-up pada browser untuk mencetak laporan PDF.')
    return
  }

  const thHtml = columns.map((c) => `<th>${c.header}</th>`).join('')
  const trHtml = rows
    .map(
      (r) =>
        `<tr>${columns
          .map(
            (c) =>
              `<td>${
                typeof c.accessor === 'function' ? c.accessor(r) : r[c.accessor] ?? '-'
              }</td>`
          )
          .join('')}</tr>`
    )
    .join('')

  const html = `
    <!doctype html>
    <html lang="id">
    <head>
      <meta charset="utf-8" />
      <title>${reportTitle}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 24px; font-size: 11px; }
        h1 { font-size: 16px; color: #1e3a8a; margin: 0 0 4px; }
        p { margin: 0 0 14px; color: #475569; font-size: 11px; }
        table { width: 100%; border-collapse: collapse; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
        th { background: #eff6ff; color: #1e3a8a; font-weight: 600; }
      </style>
    </head>
    <body>
      <h1>${reportTitle}</h1>
      <p>${subtitle} | Dicetak pada: ${formatDateTimeId(new Date().toISOString())} | Total Data: ${rows.length} baris</p>
      <table>
        <thead><tr>${thHtml}</tr></thead>
        <tbody>${trHtml}</tbody>
      </table>
      <script>window.onload = function() { window.print(); };</script>
    </body>
    </html>
  `
  win.document.open()
  win.document.write(html)
  win.document.close()
}
