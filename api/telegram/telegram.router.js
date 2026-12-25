const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const telegram = require('../../services/telegram');
const { iguais, hmacSha256 } = require('../../services/seguro');
const { acompanhar } = require('../../services/andamento');

// Comandos do Telegram (/start, /status, /stop). O Telegram manda o segredo neste header.
router.post('/telegram/webhook', async (req, res) => {
  if (!iguais(req.get('X-Telegram-Bot-Api-Secret-Token'), telegram.WEBHOOK_SECRET)) {
    return res.sendStatus(401);
  }
  // responde logo senao o telegram reenvia, a IA/kyc demoram
  res.sendStatus(200);
  if (repetido(req.rawBody)) return; // o telegram reenvia se a resposta se perder
  acompanhar(telegram.handleUpdate(req.body)).catch((err) => {
    console.error('⚠️ Telegram: erro ao tratar comando:', err.message);
  });
});

// aprovacao de acesso feita pelo PC do administrador (pedido assinado, ver scripts/aprovar.js)
router.post('/telegram/aprovacao', async (req, res) => {
  try {
    const r = await telegram.handleAprovacao(req.body);
    res.status(r.status).json(r.json);
  } catch (err) {
    console.error('⚠️ Aprovação:', err.message);
    res.status(500).json({ erro: 'falha ao processar' });
  }
});

// a gowd e o telegram reenviam se demorar, entao guarda os ultimos avisos pra nao repetir
const vistos = new Set();
function repetido(corpo) {
  const h = crypto.createHash('sha256').update(corpo || '').digest('hex');
  if (vistos.has(h)) return true;
  vistos.add(h);
  if (vistos.size > 1000) vistos.delete(vistos.values().next().value);
  return false;
}

// Postbacks da GOWD (Pix recebido/enviado). Assinatura: X-Signature-SHA256 = sha256=<hmac hex do corpo>
router.post('/webhooks/gowd', async (req, res) => {
  const secret = process.env.GOWD_WEBHOOK_SECRET;
  if (!secret) {
    console.error('🔴 GOWD_WEBHOOK_SECRET não definido: webhook GOWD recusado');
    return res.sendStatus(503);
  }
  const received = String(req.get('X-Signature-SHA256') || '').replace(/^sha256=/, '').trim();
  const hmac = hmacSha256(secret, req.rawBody);
  // a doc diz hex; aceita base64 também por garantia
  if (!iguais(received.toLowerCase(), hmac.toString('hex')) && !iguais(received, hmac.toString('base64'))) {
    console.warn('⚠️ Webhook GOWD com assinatura inválida');
    return res.sendStatus(401);
  }

  const p = req.body || {};
  console.log(`🏦 GOWD event=${p.event || p.type} status=${p.status}`);
  res.json({ returnCode: 'SUCCESS' }); // responde logo, os comprovantes demoram
  if (repetido(req.rawBody)) return;
  acompanhar(telegram.notifyGowdEvent(p)).catch((err) => console.error('⚠️ Aviso da GOWD:', err.message));
});

module.exports = router;
