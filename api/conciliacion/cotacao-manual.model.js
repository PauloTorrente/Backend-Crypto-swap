const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');

// cotacao do USDT digitada a mao pra um dia, so usada quando o dia nao tem historico nem P2P
const CotacaoManual = sequelize.define('CotacaoManual', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  date: {
    type: DataTypes.DATEONLY,
    allowNull: false
  },
  currency: {
    type: DataTypes.STRING(4),
    allowNull: false,
    validate: { isIn: [['BOB', 'BRL']] }
  },
  price: {
    type: DataTypes.DECIMAL(20, 6),
    allowNull: false,
    validate: { min: 0.000001 },
    comment: 'Preço de 1 USDT na moeda'
  },
  note: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  tableName: 'cotacoes_manuais',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [{ unique: true, fields: ['date', 'currency'] }]
});

module.exports = CotacaoManual;
