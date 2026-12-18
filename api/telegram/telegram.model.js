// chats que mandaram /start com a senha; so usam o bot depois de aprovados no PC do admin
module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'TelegramSubscriber',
    {
      chat_id: { type: DataTypes.STRING, primaryKey: true },
      name: { type: DataTypes.STRING },
      username: { type: DataTypes.STRING },
      aprovado: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      aprovado_em: { type: DataTypes.DATE },
    },
    { tableName: 'telegram_subscribers', timestamps: true }
  );
