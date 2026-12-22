// cliente que ja mandou o dinheiro antes: WHATSAPP_CREDITO="59173345202:10000" = pode pedir ate R$10 mil por dia sem pagar QR
const { Op } = require('sequelize');
const { Pedido } = require('./contatos');

function creditoDe(tel) {
  const l = (process.env.WHATSAPP_CREDITO || '').split(',').map((x) => x.split(':'))
    .find(([n]) => n && n.replace(/\D/g, '').length >= 8 && String(tel || '').replace(/\D/g, '').endsWith(n.replace(/\D/g, '').slice(-8)));
  return l ? Number(l[1]) || 0 : null;
}

// quanto ja usou hoje (dia de la paz/campo grande, utc-4)
async function usadoHoje(c) {
  const ini = new Date(Date.now() - 4 * 3600000);
  ini.setUTCHours(0, 0, 0, 0);
  const lista = await Pedido.findAll({
    where: { contato_id: c.id, status: ['RECEBIDO', 'CONCLUIDO'], createdAt: { [Op.gte]: new Date(ini.getTime() + 4 * 3600000) } },
    attributes: ['brl', 'destino'], raw: true,
  });
  return lista.filter((p) => p.destino && p.destino.credito).reduce((s, p) => s + Number(p.brl), 0);
}

// null = cliente sem credito (fluxo normal); { cabe, resta } = tem credito
async function conferir(c, p) {
  const total = creditoDe(c.telefone);
  if (total === null || p.recebe !== 'BOB') return null;
  const resta = Math.round((total - (await usadoHoje(c))) * 100) / 100;
  return { cabe: Number(p.brl) <= resta, resta };
}

module.exports = { creditoDe, usadoHoje, conferir };
