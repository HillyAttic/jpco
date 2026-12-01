import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

export type CsvCell = string | number | boolean | null | undefined;

const escape = (cell: CsvCell) => {
  const value = cell === null || cell === undefined ? '' : String(cell);
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
};

/** Write a CSV to the cache and open the OS share sheet (opens in Excel/Sheets). */
export async function shareCsv(filename: string, rows: CsvCell[][]) {
  const csv = rows.map((row) => row.map(escape).join(',')).join('\r\n');
  const uri = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, `﻿${csv}`, { encoding: 'utf8' });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'text/csv', dialogTitle: filename });
  }
  return uri;
}
