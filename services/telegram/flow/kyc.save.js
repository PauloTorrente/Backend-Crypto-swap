// salva o cliente no kyc com as fotos
const fmt = require('../format');
const pix = require('../pix');
const kyc = require('../kyc.client');
const { end, cancelRow, ask, esc } = require('./session');
const { isoDate } = require('./kyc.review');

const NACIONALIDADE = { CPF: 'Brasileira', CI: 'Boliviana' };

async function kycSave(ctx, s) {
  if (s.data.saving) return;
  const f = s.data.f;
  if (!s.data.front) return ask(ctx, '❌ Falta a foto da frente do documento.', [cancelRow(s)]);
  if (!f.nome || f.nome.length < 3) return ask(ctx, '❌ Falta o nome. Manda <code>nome: Nome Completo</code>', [cancelRow(s)]);
  if (!f.tipo) return ask(ctx, '❌ Falta o tipo. Manda <code>tipo: CPF</code> (ou CI / NIE)', [cancelRow(s)]);
  s.data.saving = true;
  await ctx.sendTo(ctx.chatId, '💾 Salvando no KYC...');
  try {
    const nasc = isoDate(f.nascimento);
    const created = await kyc.create({
      nome: f.nome,
      documento: f.tipo,
      numero: f.numero || null,
      nacionalidade: NACIONALIDADE[f.tipo] || null,
      telefone: f.telefone || null,
      plataforma: f.plataforma,
      estado_kyc: 'PENDENTE',
      endereco_completo: f.endereco || null,
      data_nascimento: nasc,
      data_cadastro: new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10),
      extra: `Cadastro pelo bot do Telegram (${ctx.name})` + (f.nascimento && !nasc ? ` · nasc. ${f.nascimento}` : '') +
        (f.obs ? ` · ${f.obs}` : ''),
    });
    end(ctx.chatId);

    const uploads = [];
    for (const [tipo, file] of [['CPF_FRENTE', s.data.front], ['CPF_VERSO', s.data.back]]) {
      if (!file) continue;
      try {
        await kyc.uploadDocument(created.id, tipo, file.buffer, file.mime, file.filename);
        uploads.push(`✅ ${tipo === 'CPF_FRENTE' ? 'frente' : 'verso'}`);
      } catch (err) {
        console.error(`⚠️ KYC upload ${tipo}:`, err.message);
        uploads.push(`❌ ${tipo === 'CPF_FRENTE' ? 'frente' : 'verso'} (${esc(err.message.slice(0, 80))})`);
      }
    }
    console.log(`🪪 KYC via bot: ${created.codigo} ${created.nome} por ${ctx.name}`);
    const art = fmt.card(
      ['=== CLIENTE CADASTRADO ==='],
      [`CODIGO ${created.codigo}`],
      [
        ['Nome', created.nome],
        ['Doc', `${f.tipo} ${created.numero || ''}`.trim()],
        ['Status', created.estado_kyc],
        ['Data', fmt.fmtDate()],
      ]
    );
    return ctx.sendTo(
      ctx.chatId,
      fmt.wrapPre('🪪 <b>Salvo no KYC</b>', art, `Fotos: ${uploads.join(' · ') || '-'}\nJá aparece no /pix como recorrente.`)
    );
  } catch (err) {
    s.data.saving = false;
    throw err;
  }
}

module.exports = { kycSave };
