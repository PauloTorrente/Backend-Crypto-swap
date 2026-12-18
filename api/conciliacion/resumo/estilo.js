const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const COLORS = { blue: '2F6EBA', green: '3A9D5D', orange: 'E08A2E', gray: '8C8C8C', red: 'C0504D', purple: '7E57C2', teal: '2A9D8F' };
const HEADER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
const CARD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F6FB' } };

// Destino de cada lançamento, pelo texto da coluna "Uso" dos extratos
const DESTINATIONS = [
  ['Câmbio', '*Cambios*', COLORS.blue],
  ['P2P (Bybit/Binance)', '*P2P*', COLORS.teal],
  ['Tarifa bancária', 'tarifa', COLORS.gray],
  ['Entre contas próprias', 'conta própria', COLORS.purple],
  ['Comércio / sem nome', 'comércio/sem nome', COLORS.orange],
  ['Gastos', '*GASTOS*', 'B8860B'],
  ['Pendiente', 'Pendiente', COLORS.red]
];

const matches = (text, pattern) =>
  pattern.startsWith('*') ? text.includes(pattern.slice(1, -1)) : text === pattern;

function headerCell(cell, text) {
  cell.value = text;
  cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  cell.fill = HEADER;
  cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
}

function styleHeader(row, headers) {
  headers.forEach((h, i) => headerCell(row.getCell(i + 1), h));
  row.height = 30;
}

function numberFormats(row, formats) {
  for (const [c, f] of Object.entries(formats)) row.getCell(+c).numFmt = f;
}

module.exports = { MONTHS, COLORS, CARD, DESTINATIONS, matches, headerCell, styleHeader, numberFormats };
