'use strict';
// Banco SQLite embutido do Node (node:sqlite) — sem dependências externas.
process.removeAllListeners('warning');
process.on('warning', (w) => { if (w.name !== 'ExperimentalWarning') console.warn(w); });

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.EM_DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'emannuel.db'));

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS config (
  chave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessoes (
  token TEXT PRIMARY KEY,
  expira INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS clientes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'PJ',
  documento TEXT DEFAULT '',
  representante TEXT DEFAULT '',
  email TEXT DEFAULT '',
  telefone TEXT DEFAULT '',
  endereco TEXT DEFAULT '',
  cidade TEXT DEFAULT '',
  uf TEXT DEFAULT '',
  cep TEXT DEFAULT '',
  observacoes TEXT DEFAULT '',
  criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS projetos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
  nome TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ideia',
  valor INTEGER NOT NULL DEFAULT 0,
  inicio TEXT DEFAULT '',
  prazo TEXT DEFAULT '',
  descricao TEXT DEFAULT '',
  criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS lancamentos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK (tipo IN ('receita','despesa')),
  descricao TEXT NOT NULL,
  categoria TEXT DEFAULT '',
  valor INTEGER NOT NULL DEFAULT 0,
  vencimento TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente',
  pago_em TEXT DEFAULT '',
  forma TEXT DEFAULT '',
  cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
  projeto_id INTEGER REFERENCES projetos(id) ON DELETE SET NULL,
  observacoes TEXT DEFAULT '',
  criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS propostas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  numero TEXT NOT NULL UNIQUE,
  cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
  titulo TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'rascunho',
  data TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  dados TEXT NOT NULL DEFAULT '{}',
  criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS contratos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  numero TEXT NOT NULL UNIQUE,
  cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
  proposta_id INTEGER REFERENCES propostas(id) ON DELETE SET NULL,
  modelo TEXT NOT NULL DEFAULT '',
  titulo TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'rascunho',
  data TEXT NOT NULL,
  valor INTEGER NOT NULL DEFAULT 0,
  conteudo TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_lanc_venc ON lancamentos(vencimento);
CREATE INDEX IF NOT EXISTS idx_proj_cliente ON projetos(cliente_id);
`);

function getConfig(chave, padrao = null) {
  const row = db.prepare('SELECT valor FROM config WHERE chave = ?').get(chave);
  if (!row) return padrao;
  try { return JSON.parse(row.valor); } catch { return padrao; }
}

function setConfig(chave, valor) {
  db.prepare('INSERT INTO config (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor')
    .run(chave, JSON.stringify(valor));
}

module.exports = { db, getConfig, setConfig, DATA_DIR };
