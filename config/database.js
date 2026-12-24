const dns = require('dns');
const net = require('net');
const { Sequelize } = require('sequelize');
require('dotenv').config();

// Neon tem IPv4 e IPv6; sem IPv6 o Node desiste em 250 ms por tentativa, entao IPv4 primeiro e mais tempo
dns.setDefaultResultOrder('ipv4first');
net.setDefaultAutoSelectFamilyAttemptTimeout(2000);

// sem DATABASE_URL sobe com URL ficticia, so as rotas que usam banco falham
const DATABASE_URL = process.env.DATABASE_URL || 'postgres://user:password@localhost:5432/placeholder';

// no neon o certificado e publico, entao confere pra ninguem se passar pelo banco
const neon = /@[^/@]+\.neon\.tech[:/]/.test(DATABASE_URL);

const sequelize = new Sequelize(DATABASE_URL, {
  dialect: 'postgres',
  logging: false,
  dialectOptions: { ssl: { require: true, rejectUnauthorized: neon } }
});

if (process.env.DATABASE_URL) {
  sequelize.authenticate()
    .then(() => console.log('🟢 Conexão com PostgreSQL estabelecida com sucesso'))
    .catch(err => console.error('🔴 Erro ao conectar ao PostgreSQL:', err.message));
} else {
  console.warn('⚠️  DATABASE_URL não definida: servidor rodando sem banco de dados');
}

module.exports = sequelize;
