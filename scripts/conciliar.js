// conciliacao sem subir o servidor: node scripts/conciliar.js <arquivos...> [--xlsx saida.xlsx | --tsv | --json] [--todos] [--desde/--hasta AAAA-MM-DD]
const fs = require('fs');
const path = require('path');
const { parseFiles } = require('../api/conciliacion/conciliacion.sources');
const { reconcile } = require('../api/conciliacion/conciliacion.matcher');
const { validate } = require('../api/conciliacion/conciliacion.validacion');
const { buildWorkbook } = require('../api/conciliacion/conciliacion.workbook');
const { toTsv } = require('../api/conciliacion/conciliacion.router');
const prices = require('../api/conciliacion/conciliacion.prices');
const db = require('../config/database');

async function main() {
  const args = process.argv.slice(2);
  const option = name => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const xlsxOut = option('--xlsx');
  const inputs = args.filter((a, i) => !a.startsWith('--') && !['--xlsx', '--desde', '--hasta'].includes(args[i - 1]));
  if (!inputs.length) {
    console.error('Uso: node scripts/conciliar.js <arquivos...> [--xlsx saida.xlsx | --tsv | --json] [--todos] [--desde AAAA-MM-DD] [--hasta AAAA-MM-DD]');
    process.exit(1);
  }

  const parsed = await parseFiles(
    inputs.map(f => ({ name: path.basename(f), buffer: fs.readFileSync(f) })),
    { desde: option('--desde'), hasta: option('--hasta') }
  );
  // Histórico (se não veio .txt) e cotações manuais do banco, quando DATABASE_URL está configurada
  const { history, market, manualPrices } = await prices.loadDbPrices(parsed);
  Object.assign(parsed, { history, market });
  const useLinked = !args.includes('--todos');
  const result = reconcile(parsed, { useLinked, manualPrices });
  result.validacion = validate(parsed, result, { useLinked });
  result.resumen.validacion = result.validacion.resumen;

  if (args.includes('--tsv')) return console.log(toTsv(result.cambios));
  if (args.includes('--json')) return console.log(JSON.stringify(result, null, 2));

  console.log(parsed.sources.join('\n'));
  console.log(result.resumen);
  console.table(
    result.cambios.map(c => ({
      fecha: c.fecha,
      cliente: c.cliente.slice(0, 28),
      recibido: `${c.recibido.monto} ${c.recibido.moneda}`,
      entregado: `${c.entregado.monto} ${c.entregado.moneda}`,
      formulas: `${c.recibido.formula} ⇄ ${c.entregado.formula}`,
      margen: `${(c.margen * 100).toFixed(2)}%`,
      confianza: c.confianza
    }))
  );
  if (xlsxOut) {
    fs.writeFileSync(xlsxOut, Buffer.from(await buildWorkbook(parsed, result)));
    console.log(`📄 Planilha gravada em ${xlsxOut}`);
  }
}

main()
  .catch(err => {
    console.error('❌', err.message);
    process.exitCode = 1;
  })
  .finally(() => db.close());
