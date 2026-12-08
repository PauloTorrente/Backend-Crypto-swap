// notas fiscais (nfs-e) emitidas pelo bot, uma por pix
// status: processando -> autorizado | erro ; autorizado -> cancelado
module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'TelegramNota',
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      ambiente: { type: DataTypes.STRING, allowNull: false }, // homologacao | producao
      ref: { type: DataTypes.STRING, unique: true }, // referencia mandada pra focus
      numero_dps: { type: DataTypes.INTEGER, allowNull: false },
      pix_order_id: { type: DataTypes.UUID },
      cambio_id: { type: DataTypes.INTEGER },
      chat_id: { type: DataTypes.STRING },
      pedido_por: { type: DataTypes.STRING },
      tomador_doc: { type: DataTypes.STRING },
      tomador_nome: { type: DataTypes.STRING },
      valor: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
      descricao: { type: DataTypes.TEXT },
      status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'processando' },
      numero: { type: DataTypes.STRING }, // numero da nfs-e depois de autorizada
      codigo_verificacao: { type: DataTypes.STRING },
      url_danfse: { type: DataTypes.TEXT }, // pdf
      url: { type: DataTypes.TEXT }, // consulta no portal nacional
      erro: { type: DataTypes.TEXT },
    },
    { tableName: 'telegram_notas', timestamps: true }
  );
