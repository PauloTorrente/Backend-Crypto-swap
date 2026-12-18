// le cada arquivo enviado e separa por tipo: extrato cru, P2P, GOWD, cotacoes ou o relatorio
const crypto = require('crypto');
const { parseRelatorio } = require('../conciliacion.parser');
const { readEconomico, isEconomico } = require('./economico');
const { readPicpay, isPicpayXlsx, readPicpayXlsx } = require('./picpay');
const { lerFiducia, ehFiducia } = require('./fiducia');
const { isGowd, readGowd, gowdRows } = require('./gowd');
const { sheetRows, findExchangeHeader, readExchange, isExchange } = require('./exchanges');
const { readQuotesTxt } = require('./cotacoes');

function kindOf(buffer) {
  const head = buffer.subarray(0, 200).toString('utf8');
  if (head.startsWith('Histórico de preços do USDT')) return 'cotacoes';
  if (/^﻿?data;movimento;/i.test(head)) return 'picpay';
  if (buffer[0] === 0x50 && buffer[1] === 0x4b) return 'xlsx'; // zip
  if (buffer[0] === 0xd0 && buffer[1] === 0xcf) return 'xls'; // Excel antigo (exportação da Bybit)
  throw new Error(`formato não reconhecido (esperado .xlsx, .xls, extrato PicPay .csv ou cotações .txt)`);
}

async function lerArquivos(files) {
  const raw = {}; // aba → lançamentos vindos de arquivo cru
  const rawP2P = {}; // BYBIT/BNB → ordens vindas da exportação da exchange (Nº de orden → ordem)
  const snapshots = [];
  const sources = [];
  const erros = []; // um arquivo com formato estranho nao pode derrubar os outros que estavam certos
  let relatorio = null;
  const seen = new Map(); // conteúdo do arquivo → nome: o mesmo arquivo enviado 2× não duplica lançamentos
  const gowd = new Map(); // Id da GOWD → transferência (Payins/Payouts de períodos sobrepostos)

  for (const { name, buffer } of files) {
    try {
      const hash = crypto.createHash('sha1').update(buffer).digest('hex');
      if (seen.has(hash)) {
        sources.push(`${name}: ignorado (mesmo conteúdo de ${seen.get(hash)})`);
        continue;
      }
      seen.set(hash, name);
      const kind = kindOf(buffer);
      if (kind === 'cotacoes') {
        snapshots.push(...readQuotesTxt(buffer.toString('utf8')));
        sources.push(`${name}: cotações`);
      } else if (kind === 'xls' || (kind === 'xlsx' && (await isExchange(buffer)))) {
        const rows = await sheetRows(buffer);
        const found = findExchangeHeader(rows);
        if (!found) throw new Error('arquivo .xls sem as colunas do histórico P2P da Bybit (Order No., Direction, Fiat Amount, ...)');
        const { sheet, name: exchange, orders } = readExchange(rows, found);
        const byOrder = (rawP2P[sheet] ||= new Map());
        orders.forEach(o => byOrder.set(o.order, o)); // exportações sobrepostas não duplicam ordens
        const done = orders.filter(o => o.status === 'Completado').length;
        sources.push(`${name}: ${sheet} – ${exchange} (${orders.length} ordens, ${done} completadas)`);
      } else if (kind === 'picpay') {
        const { sheet, rows } = readPicpay(buffer.toString('utf8'));
        raw[sheet] = (raw[sheet] || []).concat(rows);
        sources.push(`${name}: ${sheet} (${rows.length} lançamentos)`);
      } else if (isGowd(buffer)) {
        const { transfers } = readGowd(buffer);
        let novas = 0;
        for (const t of transfers) if (!gowd.has(t.id)) { gowd.set(t.id, t); novas++; }
        const tipos = [...new Set(transfers.map(t => (t.kind === 'payin' ? 'Payins' : 'Payouts')))].join(' + ');
        const repetidas = transfers.length - novas;
        const naoPagas = transfers.filter(t => t.status !== 'PAID').length;
        sources.push(
          `${name}: GOWD ${tipos} (${transfers.length} Pix` +
            (repetidas ? `, ${repetidas} já vieram em outro arquivo` : '') +
            (naoPagas ? `, ${naoPagas} não pagos ignorados` : '') +
            ')'
        );
      } else if (await isEconomico(buffer)) {
        const { sheet, holder, rows } = await readEconomico(buffer);
        raw[sheet] = (raw[sheet] || []).concat(rows);
        sources.push(`${name}: ${sheet} – ${holder} (${rows.length} lançamentos)`);
      } else if (await ehFiducia(buffer)) {
        const { sheet, rows } = await lerFiducia(buffer);
        raw[sheet] = (raw[sheet] || []).concat(rows);
        sources.push(`${name}: ${sheet} (${rows.length} lançamentos)`);
      } else if (await isPicpayXlsx(buffer)) {
        const { sheet, rows } = await readPicpayXlsx(buffer);
        raw[sheet] = (raw[sheet] || []).concat(rows);
        sources.push(`${name}: ${sheet} (${rows.length} lançamentos)`);
      } else {
        relatorio = await parseRelatorio(buffer);
        sources.push(`${name}: planilha (${relatorio.sheets.join(', ')})`);
      }
    } catch (error) {
      erros.push(`${name}: ${error.message}`);
    }
  }
  if (erros.length) sources.push(...erros.map(e => `⚠ ${e}`));
  if (gowd.size) {
    raw.GOWD = gowdRows([...gowd.values()]);
    // A aba GOWD crua substitui a da planilha inteira: avisa se só veio um dos dois lados
    const kinds = new Set([...gowd.values()].map(t => t.kind));
    if (relatorio?.bank.some(t => t.sheet === 'GOWD') && kinds.size < 2) {
      const falta = kinds.has('payin') ? 'Payouts' : 'Payins';
      sources.push(`⚠ GOWD: veio só ${kinds.has('payin') ? 'Payins' : 'Payouts'}; as ${falta} da planilha não entram — envie também a exportação de ${falta}`);
    }
  }
  return { raw, rawP2P, snapshots, sources, erros, relatorio };
}

module.exports = { lerArquivos };
