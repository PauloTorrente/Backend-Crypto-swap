// contatos do whatsapp ligados ao KYC e os pedidos de cambio feitos por la
module.exports = (sequelize, DataTypes) => {
  const Contato = sequelize.define(
    'ZapContato',
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      telefone: { type: DataTypes.STRING, unique: true }, // so digitos, pode faltar se o cliente usar @username
      user_id: { type: DataTypes.STRING, unique: true }, // id do cliente na meta
      perfil: { type: DataTypes.STRING }, // nome que o cliente pos
      agenda: { type: DataTypes.STRING }, // nome que nos salvamos, ex: "3 Samuel"
      kyc_id: { type: DataTypes.INTEGER },
      kyc_codigo: { type: DataTypes.STRING }, // igual vem do kyc, ex: 3.0
      kyc_nome: { type: DataTypes.STRING },
      ligado_por: { type: DataTypes.STRING }, // agenda ou quem ligou no telegram
      pausa_ate: { type: DataTypes.DATE }, // bot quieto enquanto alguem atende na mao
    },
    { tableName: 'zap_contatos', timestamps: true }
  );
  // DESTINO -> REVISAO (se precisar) -> PAGAR -> RECEBIDO -> CONCLUIDO ; ou CANCELADO | EXPIRADO | DIVERGENTE
  const Pedido = sequelize.define(
    'ZapPedido',
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      contato_id: { type: DataTypes.INTEGER, allowNull: false },
      recebe: { type: DataTypes.STRING(3), allowNull: false }, // moeda que o cliente manda: BOB | BRL
      bob: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
      brl: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
      taxa: { type: DataTypes.DECIMAL(14, 6), allowNull: false },
      destino: { type: DataTypes.JSONB }, // { chave, tipo }, { texto } ou { foto } (base64 do QR do cliente)
      status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'DESTINO' },
      motivo: { type: DataTypes.STRING }, // porque caiu em revisao
      cobro_id: { type: DataTypes.INTEGER }, // QR do banco economico
      pix_order_id: { type: DataTypes.UUID },
      pix_em: { type: DataTypes.DATE },
      por: { type: DataTypes.STRING }, // quem mexeu por ultimo no telegram
    },
    { tableName: 'zap_pedidos', timestamps: true }
  );
  return { Contato, Pedido };
};
