'use strict';
// Gera um link de uso único (24 h) para criar ou redefinir o acesso ao painel pelo navegador.
// Uso: node scripts/gerar-convite.js [https://emannuel.tech]
const auth = require('../lib/auth');
const base = (process.argv[2] || 'https://emannuel.tech').replace(/\/$/, '');
const codigo = auth.gerarConvite(24);
console.log(`\nLink de acesso (uso único, vale 24 h):\n${base}/painel/#convite=${codigo}\n`);
