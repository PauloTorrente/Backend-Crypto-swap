// lancamentos guardados pra conciliacao automatica: extrato do banco economico e pix da gowd
const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');

// fonte: ECOPJ (banco economico), GOWD (extrato da gowd) ou GOWDW (webhook e pix do bot, quando nao tem extrato)
const Lancamento = sequelize.define(
  'ConcLancamento',
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    fonte: { type: DataTypes.STRING(12), allowNull: false },
    ref: { type: DataTypes.STRING(120), allowNull: false }, // id do movimento na origem
    data: { type: DataTypes.DATE, allowNull: false }, // hora local (utc-4) gravada como utc, igual aos extratos
    valor: { type: DataTypes.DECIMAL(14, 2), allowNull: false }, // entrada positiva, saida negativa
    tipo: { type: DataTypes.STRING(120) },
    contraparte: { type: DataTypes.STRING(255) },
    saldo: { type: DataTypes.DECIMAL(14, 2) },
  },
  {
    tableName: 'conc_lancamentos',
    timestamps: true,
    indexes: [{ unique: true, fields: ['fonte', 'ref'] }, { fields: ['data'] }],
  }
);

let pronto = false;
Lancamento.ensure = async () => {
  if (pronto) return;
  await Lancamento.sync();
  pronto = true;
};

module.exports = Lancamento;
