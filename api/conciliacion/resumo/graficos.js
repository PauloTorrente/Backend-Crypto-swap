const { COLORS } = require('./estilo');

const round = (n, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;
// data do Excel: dias desde 30/12/1899
const excelSerial = day => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000);

// graficos a direita das tabelas do resumo
function graficos({ headRow, first, lastDay, headers, daily, destFirst, destLast, destinations }) {
  const ref = (c, a, b = a) => `Resumo!$${c}$${a}:$${c}$${b}`;
  const cats = { ref: ref('A', first, lastDay), values: daily.map(d => excelSerial(d.day)), dates: true };
  const nameOf = c => ({ nameRef: `Resumo!$${c}$${headRow}`, name: headers[c.charCodeAt(0) - 65] });
  return [
    {
      type: 'combo',
      title: 'Lucro diário e acumulado (R$)',
      categories: cats,
      series: [{ ...nameOf('D'), ref: ref('D', first, lastDay), values: daily.map(d => round(d.profitBrl)), color: COLORS.blue }],
      line: [{ ...nameOf('E'), ref: ref('E', first, lastDay), values: daily.map(d => round(d.cumulative)), color: COLORS.orange }],
      format: '#,##0',
      anchor: { from: [13, 2], to: [22, 20] }
    },
    {
      type: 'bar',
      title: 'Volume diário em reais',
      categories: cats,
      series: [
        { ...nameOf('F'), ref: ref('F', first, lastDay), values: daily.map(d => round(d.brlIn)), color: COLORS.green },
        { ...nameOf('G'), ref: ref('G', first, lastDay), values: daily.map(d => round(d.brlOut)), color: COLORS.blue }
      ],
      format: '#,##0',
      anchor: { from: [23, 2], to: [32, 20] }
    },
    {
      type: 'bar',
      title: 'Quanto foi preenchido automático por dia',
      categories: cats,
      series: [{ ...nameOf('K'), ref: ref('K', first, lastDay), values: daily.map(d => round(d.auto, 4)), color: COLORS.teal, format: '0%' }],
      format: '0%',
      anchor: { from: [13, 21], to: [22, 39] }
    },
    {
      type: 'doughnut',
      title: 'Para onde foi cada lançamento',
      categories: { ref: ref('A', destFirst, destLast), values: destinations.map(d => d.label) },
      series: [{ nameRef: `Resumo!$C$${destFirst - 1}`, name: 'Lançamentos', ref: ref('C', destFirst, destLast), values: destinations.map(d => d.count) }],
      colors: destinations.map(d => d.color),
      anchor: { from: [23, 21], to: [32, 39] }
    }
  ];
}

module.exports = { graficos };
