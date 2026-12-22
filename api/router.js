const express = require('express');
const { exigirAdmin } = require('../middlewares/auth.middleware');

const router = express.Router();

// publico: cotacao e login
router.use('/rates', require('./exchange/exchange.router'));
router.use('/auth', require('./auth/auth.router'));

// dados da empresa: so admin logado
router.use('/cambios', exigirAdmin, require('./cambios/cambios.router'));
router.use('/conciliacion', exigirAdmin, require('./conciliacion/conciliacion.router'));

// webhooks: cada um confere a propria assinatura
router.use('/qrsimple', require('./cobros/cobros.router'));
router.use('/whatsapp', require('./whatsapp/whatsapp.router'));
router.use('/robo', require('./robo/robo.router')); // robo do celular, token proprio
router.use('/', require('./telegram/telegram.router'));

module.exports = router;
