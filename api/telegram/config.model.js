// configuracoes do bot que precisam sobreviver a um restart (ex: modo noturno)
module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'TelegramConfig',
    {
      chave: { type: DataTypes.STRING, primaryKey: true },
      valor: { type: DataTypes.TEXT },
      por: { type: DataTypes.STRING }, // quem mudou por ultimo
    },
    { tableName: 'telegram_config', timestamps: true }
  );
