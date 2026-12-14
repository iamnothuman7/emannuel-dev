'use strict';
const crypto = require('node:crypto');
const { db, getConfig, setConfig } = require('./db');

const SESSAO_DIAS = 14;

function hashSenha(senha) {
  const sal = crypto.randomBytes(16);
  const hash = crypto.scryptSync(senha, sal, 64, { N: 16384, r: 8, p: 1 });
  return { sal: sal.toString('hex'), hash: hash.toString('hex') };
}

function definirSenha(senha) {
  if (typeof senha !== 'string' || senha.length < 10) {
    throw new Error('A senha precisa ter pelo menos 10 caracteres.');
  }
  setConfig('acesso', hashSenha(senha));
  db.prepare('DELETE FROM sessoes').run(); // derruba sessões antigas
}

function acessoDefinido() {
  return !!getConfig('acesso');
}

function conferirSenha(senha) {
  const acesso = getConfig('acesso');
  if (!acesso || typeof senha !== 'string') return false;
  const calc = crypto.scryptSync(senha, Buffer.from(acesso.sal, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  const salvo = Buffer.from(acesso.hash, 'hex');
  return salvo.length === calc.length && crypto.timingSafeEqual(salvo, calc);
}

function criarSessao() {
  const token = crypto.randomBytes(32).toString('base64url');
  const expira = Date.now() + SESSAO_DIAS * 864e5;
  db.prepare('DELETE FROM sessoes WHERE expira < ?').run(Date.now());
  db.prepare('INSERT INTO sessoes (token, expira) VALUES (?, ?)').run(token, expira);
  return { token, maxAge: SESSAO_DIAS * 86400 };
}

function sessaoValida(token) {
  if (!token) return false;
  const row = db.prepare('SELECT expira FROM sessoes WHERE token = ?').get(token);
  return !!row && row.expira > Date.now();
}

function encerrarSessao(token) {
  if (token) db.prepare('DELETE FROM sessoes WHERE token = ?').run(token);
}

// Limite simples de tentativas de login por IP (memória).
const tentativas = new Map();
function podeTentar(ip) {
  const agora = Date.now();
  const t = tentativas.get(ip) || { n: 0, desde: agora };
  if (agora - t.desde > 15 * 60e3) { t.n = 0; t.desde = agora; }
  tentativas.set(ip, t);
  return t.n < 8;
}
function registrarFalha(ip) {
  const t = tentativas.get(ip) || { n: 0, desde: Date.now() };
  t.n += 1;
  tentativas.set(ip, t);
}
function limparFalhas(ip) { tentativas.delete(ip); }

module.exports = {
  definirSenha, acessoDefinido, conferirSenha,
  criarSessao, sessaoValida, encerrarSessao,
  podeTentar, registrarFalha, limparFalhas,
};
