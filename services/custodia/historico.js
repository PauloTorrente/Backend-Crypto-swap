// fotos da custodia guardadas a cada 10 min (sem aviso) e o fechamento de cada dia pro excel
const { DataTypes, Op } = require('sequelize');
const sequelize = require('../../config/database');

const Foto = sequelize.define(
  'CustodiaFoto',
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    total_usdt: { type: DataTypes.DECIMAL(16, 2), allowNull: false },
    contas: { type: DataTypes.JSONB, allowNull: false }, // [{ conta, moeda, saldo, usdt }]
    precos: { type: DataTypes.JSONB, allowNull: false }, // { BOB, BRL }
  },
  { tableName: 'custodia_fotos', timestamps: true, updatedAt: false }
);

let pronto = false;
const ensure = async () => { if (!pronto) { await Foto.sync(); pronto = true; } };
const LOCAL_MS = 4 * 3600000;
const diaLocal = (d) => new Date(new Date(d).getTime() - LOCAL_MS).toISOString().slice(0, 10);

// so guarda se todas as contas da api responderam, senao o total cai e parece prejuizo
async function guardar(c) {
  if (c.linhas.some((l) => l.erro) || !c.total) return null;
  await ensure();
  const contas = c.linhas.map(({ conta, moeda, saldo, usdt }) => ({ conta, moeda, saldo, usdt: Math.round(usdt * 100) / 100 }));
  return Foto.create({ total_usdt: Math.round(c.total * 100) / 100, contas, precos: { BOB: c.preco.BOB, BRL: c.preco.BRL } });
}

// ultima foto de cada dia (fechamento), do mais antigo pro mais novo
async function fechamentos(dias = 31) {
  await ensure();
  const desde = new Date(Date.now() - (dias + 1) * 86400000);
  const fotos = await Foto.findAll({ where: { createdAt: { [Op.gte]: desde } }, order: [['createdAt', 'ASC']], raw: true });
  const porDia = new Map();
  for (const f of fotos) porDia.set(diaLocal(f.createdAt), f);
  let antes = null;
  return [...porDia.entries()].map(([dia, f]) => {
    const total = Number(f.total_usdt);
    const soma = (m) => f.contas.filter((x) => x.moeda === m).reduce((s, x) => s + Number(x.saldo || 0), 0);
    const linha = {
      dia, total, variacao: antes === null ? null : total - antes, pct: antes ? (total - antes) / antes : null,
      bob: soma('BOB'), brl: soma('BRL'), usdt: soma('USDT'), precoBob: f.precos.BOB, precoBrl: f.precos.BRL,
    };
    antes = total;
    return linha;
  });
}

// total de ontem pra comparar no cartao
async function ontem() {
  const lista = await fechamentos(3);
  const hoje = diaLocal(Date.now());
  const ant = lista.filter((l) => l.dia < hoje).at(-1);
  return ant ? ant.total : null;
}

module.exports = { guardar, fechamentos, ontem };
