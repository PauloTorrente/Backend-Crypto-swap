const fill = argb => (argb ? { type: 'pattern', pattern: 'solid', fgColor: { argb } } : undefined);
const GREEN = 'FFD9F2D9';
const YELLOW = 'FFFFF4CC';
const RED = 'FFF8D7DA';
const BANK_COLORS = { Conciliada: GREEN, 'Falta extracto': YELLOW, 'Otra moneda': YELLOW, 'Sin movimiento en banco': RED };
const MARKET_COLORS = { OK: GREEN, 'Sin cotización': YELLOW, 'Revisar (muy distinto)': YELLOW, Desfavorable: RED };
const bold = ws => (ws.getRow(1).font = { bold: true });

module.exports = { fill, GREEN, YELLOW, RED, BANK_COLORS, MARKET_COLORS, bold };
