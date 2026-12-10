// Chats do Telegram que mandaram /start com a senha certa
// so usam o bot depois de aprovados no PC do administrador (aprovado = true)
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
