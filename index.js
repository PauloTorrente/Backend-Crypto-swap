const cors = require('cors');
const express = require('express');
const path = require('path');
const db = require('./config/database');
const router = require('./api/router');
const exchangeService = require('./api/exchange/exchange.service');
const andamento = require('./services/andamento');
const telegram = require('./services/telegram'); // registra a tabela do bot antes do sync

const PORT = process.env.PORT || 3000;
const RATES_LOG_INTERVAL_MS = 30 * 1000;
const app = express();

// erro solto numa tarefa do bot nao derruba o servidor, so vai pro log
process.on('unhandledRejection', (err) => console.error('🔴 Erro não tratado:', err));

app.disable('x-powered-by');
app.set('trust proxy', 1); // Render fica na frente, assim req.ip e o IP real do cliente
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Strict-Transport-Security': 'max-age=31536000' });
  next();
});

// CORS_ORIGINS=https://a.com,https://b.com fecha pros fronts conhecidos; sem ela fica aberto
const origens = (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.use(cors({ origin: origens.length ? origens : true, exposedHeaders: ['Content-Disposition', 'X-Conciliacion-Resumen'] }));

// rawBody guarda o corpo original pra conferir a assinatura dos webhooks
app.use(express.json({ limit: '1mb', verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use('/api', router);

const pagina = nome => (req, res) => res.sendFile(path.join(__dirname, 'public', nome));
app.get('/historico', pagina('historico.html'));
app.get('/privacidade', pagina('privacidade.html')); // a Meta pede esse link pro WhatsApp

app.get('/', async (req, res) => {
  try {
    const [[row]] = await db.query('SELECT NOW() AS now');
    res.json({ success: true, time: row.now });
  } catch (err) {
    console.error('Erro na rota /:', err.message);
    res.status(500).json({ success: false, error: 'database unavailable' });
  }
});

// qualquer erro que escapar das rotas cai aqui sem vazar detalhe pro cliente
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ message: 'Payload too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON' });
  console.error('🔴 Erro na rota', req.method, req.path, err.message);
  if (res.headersSent) return next(err);
  res.status(500).json({ message: 'Internal error' });
});

// cotacao no log a cada 30s e grava no banco quando tiver
async function logPairRates() {
  try {
    const p = await exchangeService.saveSnapshot();
    const time = new Date().toLocaleTimeString('pt-BR');
    const banco = exchangeService.hasDatabase ? ' 💾' : '';
    console.log(`📈 [${time}] BOB/BRL ${p.bob_per_brl.toFixed(4)} | BOB→BRL ${p.BOB_BRL.toFixed(4)} | BRL→BOB ${p.BRL_BOB.toFixed(4)} (margem ${p.margin})${banco}`);
  } catch (err) {
    console.error('❌ Erro ao buscar/gravar cotações:', err.message);
  }
}

async function start() {
  if (process.env.DATABASE_URL) {
    await db.sync(); // so cria as tabelas que faltam
    await exchangeService.ensureHistorySchema();
    console.log('✅ Tabelas sincronizadas com o banco de dados');
  }
  if (!require('./middlewares/auth.middleware').jwtSecret()) console.warn('⚠️ JWT_SECRET ausente ou curto: login e rotas de admin desligados');

  const servidor = app.listen(PORT, () => {
    console.log(`🚀 Servidor rodando em http://localhost:${PORT}`);
    logPairRates();
    telegram.setup().catch(err => console.error('🔴 Telegram não iniciou:', err.message));
    setInterval(logPairRates, RATES_LOG_INTERVAL_MS);
  });

  // deploy novo: o Render da 30s, espera o pix que ta saindo terminar
  process.once('SIGTERM', async () => {
    console.log('🛑 Desligando, esperando o que está em andamento...');
    servidor.close();
    const sobrou = await andamento.terminar(27000);
    if (sobrou) console.error(`🔴 Desligou com ${sobrou} tarefa(s) sem terminar`);
    process.exit(0);
  });
}

start().catch(err => {
  console.error('🔴 Falha ao iniciar o servidor:', err);
  process.exit(1);
});
