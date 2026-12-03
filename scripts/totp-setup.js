// gera o segredo do google authenticator: node scripts/totp-setup.js
const totp = require('../services/telegram/totp');

const label = (process.argv[2] || 'Pix').replace(/[^\w .-]/g, '');
const secret = totp.newSecret();
const grouped = secret.match(/.{1,4}/g).join(' ');

console.log(`
Segredo (Render):        ${secret}
Chave p/ digitar no app: ${grouped}
Link otpauth (para gerar QR offline, se quiser):
  otpauth://totp/DonJuan:${encodeURIComponent(label)}?secret=${secret}&issuer=DonJuan&digits=6&period=30

Código agora (para conferir com o app): ${totp.codeAt(secret, Math.floor(Date.now() / 1000 / totp.STEP))}
`);
