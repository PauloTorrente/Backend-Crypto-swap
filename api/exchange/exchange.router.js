const express = require('express');
const controller = require('./exchange.controller');

const router = express.Router();

// so leitura: as taxas vem da Binance/Bybit, nao tem como editar
router.get('/', controller.getAllRates);
router.get('/pairs', controller.getPairRates);
router.get('/history/download', controller.downloadHistory);
router.get('/:currencyCode', controller.getRate);
router.post('/convert', controller.convert);

module.exports = router;
