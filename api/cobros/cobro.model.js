// cobros por QR do Banco Economico feitos pelo bot
// status: CREATING -> PENDING -> PAID | CANCELED | EXPIRED ; ou ERROR
module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'CobroQr',
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      ambiente: { type: DataTypes.STRING, allowNull: false }, // desa | prd
      transaction_id: { type: DataTypes.STRING(30), allowNull: false, unique: true },
      qr_id: { type: DataTypes.STRING, unique: true },
      chat_id: { type: DataTypes.STRING, allowNull: false },
      requested_by: { type: DataTypes.STRING },
      client_name: { type: DataTypes.STRING },
      amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false }, // em BOB
      due_date: { type: DataTypes.DATEONLY, allowNull: false },
      status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'CREATING' },
      paid_amount: { type: DataTypes.DECIMAL(14, 2) },
      paid_at: { type: DataTypes.DATE },
      payer_name: { type: DataTypes.STRING },
      payer_account: { type: DataTypes.STRING }, // ja vem com asteriscos do banco
      payer_bank: { type: DataTypes.STRING },
      error: { type: DataTypes.TEXT },
    },
    { tableName: 'cobros_qr', timestamps: true }
  );
