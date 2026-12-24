const express = require('express');
const multer = require('multer');
const { parseFiles } = require('./conciliacion.sources');
const { reconcile } = require('./conciliacion.matcher');
const { validate } = require('./conciliacion.validacion');
const { buildWorkbook } = require('./conciliacion.workbook');
const prices = require('./conciliacion.prices');
const { semFormula } = require('../../services/seguro');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024, files: 20 } });

// Linhas prontas para colar na aba Cambios (colunas B–J), separadas por tab
function toTsv(cambios) {
  const date = iso => iso.split('-').reverse().join('/');
  const num = n => String(n).replace('.', ',');
  return cambios
    .map(c =>
      [
        date(c.fecha),
        semFormula(c.cliente),
        c.recibido.moneda,
        c.recibido.formula,
        c.entregado.moneda,
        c.entregado.formula, // a fórmula já dá negativo (saída)
        num(c.precio_usdt_recibida),
        num(c.precio_usdt_entregada),
        `auto ${c.confianza}: ${c.motivos.join(', ')}`
      ].join('\t')
    )
    .join('\n');
}

// POST multipart (campo arquivos): extratos, P2P, cotacoes e relatorio -> ?formato=json|tsv|xlsx&todos=1&desde=&hasta= (nada e gravado)
router.post('/', upload.any(), async (req, res) => {
  // O multer entrega o nome em latin1; "Histórico" chegaria como "HistoÌrico"
  const files = (req.files || []).map(f => ({ name: Buffer.from(f.originalname, 'latin1').toString('utf8'), buffer: f.buffer }));
  if (!files.length) {
    return res.status(400).json({ success: false, message: 'Envie os arquivos no campo "arquivos" (multipart/form-data)' });
  }
  try {
    const period = {};
    for (const key of ['desde', 'hasta']) {
      if (!req.query[key]) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(req.query[key])) throw new Error(`"${key}" deve estar no formato AAAA-MM-DD`);
      period[key] = req.query[key];
    }
    const parsed = await parseFiles(files, period);
    const { history, market, manualPrices } = await prices.loadDbPrices(parsed);
    Object.assign(parsed, { history, market });
    // moeda sem nenhuma cotacao nao monta cambio: avisa em vez de deixar tudo pendente sem explicacao
    const semCotacao = ['BRL', 'BOB'].filter(
      cur =>
        parsed.bank.some(t => t.currency === cur) &&
        !history[cur]?.length &&
        !Object.keys(manualPrices[cur] || {}).length &&
        !parsed.p2p.some(o => o.currency === cur && o.price)
    );
    if (semCotacao.length) {
      parsed.sources.push(
        `⚠ Sem cotação de ${semCotacao.join(' e ')} no período: os câmbios não podem ser montados. Envie o .txt de /historico, ordens P2P do mês ou cadastre a cotação manual dos dias.`
      );
    }
    const useLinked = req.query.todos !== '1';
    const result = reconcile(parsed, { useLinked, manualPrices });
    result.validacion = validate(parsed, result, { useLinked });
    result.resumen.validacion = result.validacion.resumen;
    console.log(`🔗 Conciliação: ${result.resumen.cambios} câmbios sugeridos, ${result.resumen.pendientes} pendentes, ${result.validacion.resumen.ordenes} ordens P2P validadas`);

    if (req.query.formato === 'tsv') {
      res.setHeader('Content-Type', 'text/tab-separated-values; charset=utf-8');
      return res.send(toTsv(result.cambios));
    }
    if (req.query.formato === 'xlsx') {
      const dated = parsed.bank.length ? parsed.bank : parsed.p2p;
      const days = dated.map(t => t.date.toISOString().slice(0, 10)).sort();
      const name = days.length ? `relatorio_conciliado_${days[0]}_a_${days.at(-1)}.xlsx` : 'relatorio_conciliado.xlsx';
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
      // Resumo junto com o arquivo, para o front mostrar sem mandar os extratos duas vezes
      res.setHeader('X-Conciliacion-Resumen', encodeURIComponent(JSON.stringify({ resumen: result.resumen, arquivos: parsed.sources })));
      return res.send(Buffer.from(await buildWorkbook(parsed, result)));
    }
    res.json({ success: true, arquivos: parsed.sources, ...result });
  } catch (error) {
    console.error('❌ Conciliação:', error.message);
    res.status(400).json({ success: false, message: 'Failed to reconcile statements', error: error.message });
  }
});

// cotacao manual por dia (preco de 1 USDT), so vale nos dias sem historico nem P2P
router.get('/cotacoes', async (req, res) => {
  try {
    res.json({ success: true, data: await prices.listManual(req.query) });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to list manual prices', error: error.message });
  }
});

router.put('/cotacoes', async (req, res) => {
  try {
    res.json({ success: true, data: await prices.saveManual(req.body) });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Failed to save manual price', error: error.message });
  }
});

router.delete('/cotacoes/:fecha/:moneda', async (req, res) => {
  try {
    const deleted = await prices.deleteManual(req.params.fecha, req.params.moneda);
    if (!deleted) return res.status(404).json({ success: false, message: 'Manual price not found' });
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Failed to delete manual price', error: error.message });
  }
});

module.exports = router;
module.exports.toTsv = toTsv;
