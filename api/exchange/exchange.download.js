// GET /api/rates/history/download?from=<ISO>&to=<ISO>&tz=America/La_Paz -> .txt com o preco do USDT por corretora
const service = require('./exchange.service');

const MAX_DIAS = 400;

function fusoValido(tz) {
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: tz });
    return tz;
  } catch {
    return 'America/La_Paz';
  }
}

async function downloadHistory(req, res) {
  const from = new Date(req.query.from);
  const to = new Date(req.query.to);
  if (isNaN(from) || isNaN(to)) return res.status(400).json({ success: false, message: 'Parameters "from" and "to" must be valid dates' });
  if (from > to) return res.status(400).json({ success: false, message: '"from" must be before "to"' });
  if (to - from > MAX_DIAS * 86400000) return res.status(400).json({ success: false, message: `Período máximo de ${MAX_DIAS} dias` });

  const timeZone = fusoValido(String(req.query.tz || 'America/La_Paz'));
  const fmt = date => new Date(date).toLocaleString('pt-BR', { timeZone });
  const num = v => parseFloat(v).toFixed(4);
  const day = date => fmt(date).slice(0, 10).split('/').reverse().join('-');

  try {
    const batches = service.iterateHistory(from, to);
    const first = await batches.next(); // testa o banco antes de comecar a mandar o arquivo

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="cotacoes_${day(from)}_a_${day(to)}.txt"`);
    res.write('Histórico de preços do USDT em BRL e BOB (compra/venda por corretora)\n');
    res.write(`Período: ${fmt(from)} até ${fmt(to)} (${timeZone})\n\n`);

    let count = 0;
    const writeRows = rows => {
      for (const r of rows) {
        const prices = ['BRL', 'BOB'].map(code => {
          const sources = (r.prices[code] || []).map(s => `${s.exchange} ${num(s.buy)}/${num(s.sell)}`).join(', ');
          return `${code}: ${sources || '-'}`;
        });
        res.write(`[${fmt(r.created_at)}] ${prices.join(' | ')}\n`);
      }
      count += rows.length;
    };

    if (!first.done) writeRows(first.value);
    for await (const rows of batches) writeRows(rows);
    res.end(count === 0 ? 'Nenhum registro no período.\n' : `\nTotal: ${count} registros\n`);
  } catch (error) {
    console.error('❌ Error downloading history:', error.message);
    if (res.headersSent) return res.end('\nERRO ao gerar o histórico\n');
    res.status(500).json({ success: false, message: 'Failed to download history' });
  }
}

module.exports = downloadHistory;
