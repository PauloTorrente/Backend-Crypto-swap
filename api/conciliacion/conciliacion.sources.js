// junta os extratos crus e o relatorio num formato so, renumerando as abas como na planilha gerada
const { BANKS } = require('./conciliacion.config');
const { lerArquivos } = require('./fontes/ler');
const { readGowd, gowdRows } = require('./fontes/gowd');
const { historyFromSnapshots, sideHistoryFromSnapshots, readQuotesTxt } = require('./fontes/cotacoes');

// files: [{ name, buffer }], period { desde, hasta } inclusive -> { bank, p2p, linked, history, market, sources, generated }
async function parseFiles(files, { desde, hasta } = {}) {
  const inPeriod = date => {
    const day = date.toISOString().slice(0, 10);
    return (!desde || day >= desde) && (!hasta || day <= hasta);
  };
  const { raw, rawP2P, snapshots, sources, erros, relatorio } = await lerArquivos(files);

  // O mesmo filtro nos extratos crus e nos da planilha mantém os dois na mesma ordem
  for (const sheet of Object.keys(raw)) raw[sheet] = raw[sheet].filter(r => inPeriod(r.date));
  for (const sheet of Object.keys(rawP2P)) rawP2P[sheet] = [...rawP2P[sheet].values()].filter(o => inPeriod(o.date));
  if (relatorio) {
    relatorio.bank = relatorio.bank.filter(t => inPeriod(t.date));
    relatorio.p2p = relatorio.p2p.filter(o => inPeriod(o.date));
  }
  if (desde || hasta) sources.push(`período: ${desde || 'início'} a ${hasta || 'fim'}`);

  const generated = Object.keys(raw).length + Object.keys(rawP2P).length > 0;
  if (!generated) {
    if (!relatorio) {
      const detalhe = erros.length ? ` — ${erros.join('; ')}` : '';
      throw new Error(`Nenhum extrato enviado${detalhe}`);
    }
    return { ...relatorio, history: historyFromSnapshots(snapshots), market: sideHistoryFromSnapshots(snapshots), sources, generated };
  }

  // Abas: as cruas substituem as da planilha; as outras vêm da planilha, sem as linhas em branco
  const bank = [];
  const renumber = new Map(); // "FIDU:227" (planilha antiga) → 215 (planilha gerada)
  const sheets = new Set([...Object.keys(BANKS).filter(s => raw[s] || relatorio?.bank.some(t => t.sheet === s))]);
  for (const sheet of sheets) {
    const fromRelatorio = (relatorio?.bank || []).filter(t => t.sheet === sheet).sort((a, b) => a.row - b.row);
    const rows = raw[sheet] || fromRelatorio;
    // Para traduzir as referências antigas: o extrato cru tem os mesmos lançamentos na mesma ordem
    fromRelatorio.forEach((t, i) => renumber.set(`${sheet}:${t.row}`, i + 2));
    rows.forEach((r, i) => {
      const row = i + 2;
      bank.push({
        id: `${sheet}!D${row}`, // na planilha gerada o valor fica sempre na coluna D
        sheet,
        row,
        currency: BANKS[sheet].currency,
        date: r.date,
        hasTime: r.hasTime,
        amount: r.amount,
        type: r.type,
        counterparty: r.counterparty,
        balance: r.balance ?? null
      });
    });
  }

  // ordens P2P: a exportacao crua substitui a aba da planilha e a referencia antiga e traduzida pelo n da ordem
  const p2p = [];
  const p2pRows = new Map(); // "BYBIT:7" (planilha antiga) → 9 (planilha gerada)
  const fromRelatorioP2P = relatorio?.p2p || [];
  for (const sheet of new Set([...fromRelatorioP2P.map(o => o.sheet), ...Object.keys(rawP2P)])) {
    const old = fromRelatorioP2P.filter(o => o.sheet === sheet).sort((a, b) => a.row - b.row);
    const orders = rawP2P[sheet] ? [...rawP2P[sheet]].sort((a, b) => a.date - b.date) : old;
    const newRow = new Map(orders.map((o, i) => [o.order, i + 2]));
    for (const o of old) if (newRow.has(o.order)) p2pRows.set(`${sheet}:${o.row}`, newRow.get(o.order));
    orders.forEach((o, i) => p2p.push({ ...o, id: `${sheet}#${o.order}`, sheet, row: i + 2 }));
  }

  const linked = new Map();
  for (const [key, link] of relatorio?.linked || []) {
    const newRow = renumber.get(key) ?? p2pRows.get(key);
    if (newRow) linked.set(`${key.split(':')[0]}:${newRow}`, link);
  }

  return { bank, p2p, linked, history: historyFromSnapshots(snapshots), market: sideHistoryFromSnapshots(snapshots), sources, generated };
}

module.exports = { parseFiles, readGowd, gowdRows, historyFromSnapshots, sideHistoryFromSnapshots, readQuotesTxt };
