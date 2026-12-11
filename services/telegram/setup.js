// registra o webhook e a lista de comandos quando o servidor sobe
const fmt = require('./format');
const { WEBHOOK_SECRET, enabled, api, broadcast } = require('./bot');
const { hasPassword } = require('./access');
const { scheduleDaily } = require('./daily');
const { scheduleNoturno } = require('./noturno');

const COMMANDS = [
  { command: 'start', description: 'Ativar notificações (com senha)' },
  { command: 'pix', description: 'Enviar Pix passo a passo (cliente, chave, valor, BOB)' },
  { command: 'kyc', description: 'Cadastrar cliente pela foto do documento' },
  { command: 'cambio', description: 'Cotação BOB/BRL (ex: /cambio 0.025 1000)' },
  { command: 'lucro', description: 'Simular lucro: /lucro 1000 BOB 470' },
  { command: 'hoje', description: 'Lucro dos câmbios de hoje' },
  { command: 'nota', description: 'Emitir nota fiscal de um Pix' },
  { command: 'notas', description: 'Últimas notas fiscais emitidas' },
  { command: 'saldo', description: 'Saldo da conta GOWD' },
  { command: 'noturno', description: 'Modo noturno: máximo de R$ 5 mil por Pix' },
  { command: 'usuarios', description: 'Quem tem acesso ao bot' },
  { command: 'cancelar', description: 'Cancelar o /pix ou /kyc em andamento' },
  { command: 'status', description: 'Ver se está cadastrado' },
  { command: 'stop', description: 'Parar notificações' },
];

async function setup() {
  if (!enabled()) {
    console.warn('⚠️  TELEGRAM_BOT_TOKEN não definido: bot do Telegram desativado');
    return;
  }
  scheduleDaily();
  scheduleNoturno();
  if (!hasPassword()) console.error('🔴 BOT_ACCESS_PASSWORD vazio: ninguém consegue se cadastrar no bot!');
  const base = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL;
  if (!base) {
    console.warn('⚠️  Sem PUBLIC_URL/RENDER_EXTERNAL_URL: bot só envia avisos, comandos (/start) desativados');
    return;
  }
  try {
    await api('setWebhook', {
      url: `${base.replace(/\/$/, '')}/api/telegram/webhook`,
      secret_token: WEBHOOK_SECRET,
      allowed_updates: ['message', 'callback_query'],
    });
    await api('setMyCommands', { commands: COMMANDS });
    console.log('🤖 Telegram: webhook registrado');
    await broadcast(fmt.startup());
  } catch (err) {
    console.error('⚠️ Telegram: erro no setup:', err.message);
  }
}

module.exports = { setup };
