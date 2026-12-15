'use strict';
// Define (ou redefine) a senha do painel interno. Uso: npm run acesso
const readline = require('node:readline');
const auth = require('../lib/auth');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
let mascarar = false;
rl._writeToOutput = function (s) { rl.output.write(mascarar && !/[\r\n]/.test(s) ? '' : s); };

function perguntar(texto) {
  return new Promise((r) => { mascarar = false; rl.output.write(texto); mascarar = true; rl.question('', (v) => { mascarar = false; rl.output.write('\n'); r(v); }); });
}

(async () => {
  console.log('\nAcesso ao painel — senha com no mínimo 10 caracteres.');
  const padrao = auth.usuarioAtual();
  const u = await new Promise((r) => rl.question(`Usuário [${padrao}]: `, (v) => r(v.trim() || padrao)));
  const a = await perguntar('Nova senha: ');
  const b = await perguntar('Repita a senha: ');
  rl.close();
  if (a !== b) { console.error('As senhas não conferem.'); process.exit(1); }
  try { auth.definirSenha(a, u); console.log(`Pronto. Usuário "${u.toLowerCase()}" definido; sessões antigas foram encerradas.\n`); }
  catch (e) { console.error(e.message); process.exit(1); }
})();
