/** Tiny CSV helper. UTF-8 BOM so Excel opens Arabic correctly. */
const esc = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(rows: Record<string, unknown>[], cols?: string[]) {
  const keys = cols ?? (rows[0] ? Object.keys(rows[0]) : []);
  return [keys.join(','), ...rows.map((r) => keys.map((k) => esc(r[k])).join(','))].join('\r\n');
}
export function downloadCsv(filename: string, rows: Record<string, unknown>[], cols?: string[]) {
  const blob = new Blob(['\ufeff' + toCsv(rows, cols)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
