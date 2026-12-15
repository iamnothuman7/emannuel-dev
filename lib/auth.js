'use strict';
const crypto = require('node:crypto');
const { db, getConfig, setConfig } = require('./db');

const SESSAO_DIAS = 14;

function hashSenha(senha) {
  const sal = crypto.randomBytes(16);
  const hash = crypto.scryptSync(senha, sal, 64, { N: 16384, r: 8, p: 1 });
  return { sal: sal.toString('hex'), hash: hash.toString('hex') };
}

const USUARIO_PADRAO = 'emannuel.dev';
const normalizarUsuario = (u) => String(u || '').trim().toLowerCase();

function usuarioAtual() {
  const acesso = getConfig('acesso');
  return (acesso && acesso.usuario) || USUARIO_PADRAO;
}

function definirSenha(senha, usuario) {
  if (typeof senha !== 'string' || senha.length < 10) {
    throw new Error('A senha precisa ter pelo menos 10 caracteres.');
  }
  const u = normalizarUsuario(usuario || usuarioAtual());
  if (!/^[a-z0-9._-]{3,40}$/.test(u)) throw new Error('Usuário inválido: use 3 a 40 letras, números, ponto, hífen ou sublinhado.');
  setConfig('acesso', { ...hashSenha(senha), usuario: u });
  db.prepare('DELETE FROM sessoes').run(); // derruba sessões antigas
}

function acessoDefinido() {
  return !!getConfig('acesso');
}

// Confere usuário (quando informado) e senha. A senha é sempre calculada, para não revelar usuários válidos pelo tempo.
function conferirSenha(senha, usuario) {
  const acesso = getConfig('acesso');
  if (!acesso || typeof senha !== 'string') return false;
  const usuarioOk = usuario === undefined || normalizarUsuario(usuario) === (acesso.usuario || USUARIO_PADRAO);
  const calc = crypto.scryptSync(senha, Buffer.from(acesso.sal, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  const salvo = Buffer.from(acesso.hash, 'hex');
  return usuarioOk && salvo.length === calc.length && crypto.timingSafeEqual(salvo, calc);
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

// Convite de uso único para criar/redefinir o acesso pelo navegador (gerado no servidor).
const hashCodigo = (c) => crypto.createHash('sha256').update(String(c)).digest('hex');
function gerarConvite(horas = 24) {
  const codigo = crypto.randomBytes(24).toString('base64url');
  setConfig('convite', { hash: hashCodigo(codigo), expira: Date.now() + horas * 3600e3 });
  return codigo;
}
function usarConvite(codigo, usuario, senha) {
  const c = getConfig('convite');
  if (!c || !codigo || c.expira < Date.now()) throw new Error('Convite inválido ou expirado.');
  const a = Buffer.from(c.hash, 'hex'); const b = Buffer.from(hashCodigo(codigo), 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('Convite inválido ou expirado.');
  definirSenha(senha, usuario);
  db.prepare("DELETE FROM config WHERE chave = 'convite'").run();
}

module.exports = {
  definirSenha, acessoDefinido, conferirSenha, usuarioAtual,
  criarSessao, sessaoValida, encerrarSessao,
  podeTentar, registrarFalha, limparFalhas, gerarConvite, usarConvite,
};
