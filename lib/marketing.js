'use strict';
// Marketing: agenda de conteúdos, pendências e arquivos de cada perfil atendido.
// Agenda no SQLite; arquivos em EM_DATA_DIR/marketing (nunca no repositório).
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream');
const { db, getConfig, setConfig, DATA_DIR } = require('./db');

const RAIZ = path.join(DATA_DIR, 'marketing');
const ENVIOS = path.join(RAIZ, '.envios');
const MINIS = path.join(RAIZ, '.miniaturas');
const LIXEIRA = path.join(RAIZ, '.lixeira');
const PEDACO = 3 * 1024 * 1024;           // o nginx aceita até 4 MB por pedido
const LIMITE = 1024 * 1024 * 1024;        // 1 GB por arquivo
const LIVRE_MINIMO = 5 * 1024 ** 3;       // nunca encher o disco do servidor

db.exec(`
CREATE TABLE IF NOT EXISTS mkt_itens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  perfil TEXT NOT NULL,
  data TEXT NOT NULL,
  hora TEXT NOT NULL DEFAULT '',
  tipo TEXT NOT NULL DEFAULT 'Post',
  titulo TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ideia',
  nota TEXT NOT NULL DEFAULT '',
  legenda TEXT NOT NULL DEFAULT '',
  pasta TEXT NOT NULL DEFAULT '',
  tirado INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS mkt_pendencias (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  perfil TEXT NOT NULL,
  texto TEXT NOT NULL,
  prazo TEXT NOT NULL DEFAULT '',
  feito INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_mkt_data ON mkt_itens(data);
`);

// Pendência só aparece no link público quando marcada no painel.
if (!db.prepare('PRAGMA table_info(mkt_pendencias)').all().some((c) => c.name === 'visivel')) db.exec('ALTER TABLE mkt_pendencias ADD COLUMN visivel INTEGER NOT NULL DEFAULT 0');

const STATUS = ['ideia', 'gravar', 'produzir', 'pronto', 'programado', 'postado'];
const TIPOS = ['Post', 'Carrossel', 'Reel', 'Story'];
const TIPO_MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.heic': 'image/heic',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8', '.zip': 'application/zip', '.cr3': 'application/octet-stream',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const falha = (mensagem, status = 400) => Object.assign(new Error(mensagem), { status });
const perfis = () => getConfig('mkt_perfis', []) || [];

// ---------------------------------------------------------------- caminhos
function dentro(rel) {
  const partes = String(rel || '').split('/').filter(Boolean);
  if (partes.some((p) => p.startsWith('.') || /[\\:\0]/.test(p))) throw falha('Caminho inválido.');
  if (partes.length && !perfis().some((p) => p.id === partes[0])) throw falha('Essa pasta não existe.', 404);
  return path.join(RAIZ, ...partes);
}
const relativo = (p) => path.relative(RAIZ, p).split(path.sep).join('/');
const compara = new Intl.Collator('pt-BR', { numeric: true }).compare;
const ler = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')).sort((a, b) => compara(a.name, b.name)); } catch { return []; } };
function especie(nome) {
  const t = TIPO_MIME[path.extname(nome).toLowerCase()] || '';
  if (/^image\/(?!heic)/.test(t)) return 'imagem';
  return t.startsWith('video/') ? 'video' : t.startsWith('text/') ? 'texto' : 'outro';
}
function arquivosDe(rel) {
  if (!rel) return [];
  const dir = dentro(rel);
  return ler(dir).filter((e) => e.isFile()).map((e) => {
    const st = fs.statSync(path.join(dir, e.name));
    return { nome: e.name, p: `${relativo(dir)}/${e.name}`, tipo: especie(e.name), tamanho: st.size, v: Math.floor(st.mtimeMs) };
  });
}
function completar(it) {
  const arquivos = arquivosDe(it.pasta);
  const imagens = arquivos.filter((a) => a.tipo === 'imagem');
  return { ...it, arquivos, capa: imagens.find((a) => a.nome.includes('capa')) || imagens[0] || null };
}
const curto = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'conteudo';
function pastaDoItem(it) {
  if (!it.pasta) {
    const [a, m, d] = it.data.split('-');
    const base = `${it.perfil}/${a}-${m}/${d}-${m}-${curto(it.titulo)}`;
    let pasta = base;
    for (let n = 2; fs.existsSync(dentro(pasta)); n += 1) pasta = `${base}-${n}`;
    it.pasta = pasta;
    db.prepare('UPDATE mkt_itens SET pasta = ? WHERE id = ?').run(pasta, it.id);
  }
  const dir = dentro(it.pasta);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// ---------------------------------------------------------------- agenda
const buscar = (id, tirado = 0) => {
  const it = db.prepare('SELECT * FROM mkt_itens WHERE id = ? AND tirado = ?').get(Number(id) || 0, tirado);
  if (!it) throw falha('Esse conteúdo não está mais na agenda.', 404);
  return it;
};
const dataValida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
function salvarItem(corpo, atual) {
  const it = { perfil: '', data: '', hora: '', tipo: 'Post', titulo: '', status: 'ideia', nota: '', legenda: '', ...(atual || {}) };
  for (const c of ['perfil', 'data', 'hora', 'tipo', 'titulo', 'status', 'nota', 'legenda']) if (c in corpo) it[c] = c === 'legenda' ? String(corpo[c]).slice(0, 5000) : String(corpo[c]).trim().slice(0, 2000);
  if (!perfis().some((p) => p.id === it.perfil)) throw falha('Escolha o perfil.');
  if (!it.titulo) throw falha('Escreva um título.');
  if (!dataValida(it.data)) throw falha('Escolha uma data.');
  if (it.hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(it.hora)) throw falha('Horário inválido.');
  if (!TIPOS.includes(it.tipo)) throw falha('Tipo inválido.');
  if (!STATUS.includes(it.status)) throw falha('Situação inválida.');
  const v = [it.perfil, it.data, it.hora, it.tipo, it.titulo, it.status, it.nota, it.legenda];
  if (atual) db.prepare('UPDATE mkt_itens SET perfil=?, data=?, hora=?, tipo=?, titulo=?, status=?, nota=?, legenda=? WHERE id=?').run(...v, atual.id);
  const id = atual ? atual.id : Number(db.prepare('INSERT INTO mkt_itens (perfil, data, hora, tipo, titulo, status, nota, legenda) VALUES (?,?,?,?,?,?,?,?)').run(...v).lastInsertRowid);
  return completar(buscar(id));
}
const pendencias = () => db.prepare("SELECT * FROM mkt_pendencias ORDER BY feito, prazo = '', prazo, id").all();
function salvarPendencia(corpo, id) {
  if (id) {
    for (const c of ['feito', 'visivel']) if (c in corpo) db.prepare(`UPDATE mkt_pendencias SET ${c} = ? WHERE id = ?`).run(corpo[c] ? 1 : 0, id);
    return;
  }
  const texto = String(corpo.texto || '').trim().slice(0, 300); const prazo = String(corpo.prazo || '');
  if (!texto) throw falha('Escreva o que falta.');
  if (prazo && !dataValida(prazo)) throw falha('Prazo inválido.');
  if (!perfis().some((p) => p.id === corpo.perfil)) throw falha('Escolha o perfil.');
  db.prepare('INSERT INTO mkt_pendencias (perfil, texto, prazo) VALUES (?,?,?)').run(corpo.perfil, texto, prazo);
}

// ---------------------------------------------------------------- arquivos
const existente = (rel) => {
  const alvo = dentro(rel);
  let st; try { st = fs.statSync(alvo); } catch { throw falha('Arquivo não encontrado.', 404); }
  if (!st.isFile()) throw falha('Arquivo não encontrado.', 404);
  return { alvo, st };
};
function transmitir(req, res, alvo, st, cab, baixar) {
  const h = { 'Content-Type': TIPO_MIME[path.extname(alvo).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400', ...cab };
  if (baixar) h['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(alvo))}`;
  let ini = 0; let fim = st.size - 1; let cod = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2]) && st.size) {
    if (m[1]) { ini = Number(m[1]); if (m[2]) fim = Math.min(Number(m[2]), fim); } else ini = Math.max(0, st.size - Number(m[2]));
    if (ini > fim) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    cod = 206; h['Content-Range'] = `bytes ${ini}-${fim}/${st.size}`;
  }
  h['Content-Length'] = fim - ini + 1;
  res.writeHead(cod, h);
  if (!st.size) return res.end();
  return pipeline(fs.createReadStream(alvo, { start: ini, end: fim }), res, () => {});
}
const caminhoMini = (rel) => path.join(MINIS, `${rel}.jpg`);
function mini(req, res, rel) {
  const { alvo, st } = existente(rel);
  const m = caminhoMini(relativo(alvo));
  let sm; try { sm = fs.statSync(m); } catch { return transmitir(req, res, alvo, st); }
  return transmitir(req, res, m, sm);
}

// ZIP sem compressão (imagens e vídeos já são comprimidos).
async function zip(res, it) {
  const lista = arquivosDe(it.pasta).map((a) => ({ nome: a.nome, ler: () => fs.promises.readFile(dentro(a.p)) }));
  if (it.legenda) lista.push({ nome: 'legenda.txt', ler: async () => Buffer.from('\ufeff' + it.legenda, 'utf8') });
  if (!lista.length) throw falha('Esse conteúdo ainda não tem arquivos.', 404);
  const [, m, d] = it.data.split('-');
  res.writeHead(200, { 'Content-Type': 'application/zip', 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="${d}-${m}-${curto(it.titulo)}.zip"` });
  const manda = (b) => new Promise((ok, nao) => { if (res.destroyed) return nao(new Error('conexão encerrada')); return res.write(b, (e) => (e ? nao(e) : ok())); });
  const centro = []; let pos = 0;
  try {
    for (const f of lista) {
      const dados = await f.ler(); const nome = Buffer.from(f.nome, 'utf8');
      const base = Buffer.alloc(26);
      base.writeUInt16LE(20, 0); base.writeUInt16LE(0x0800, 2); base.writeUInt16LE(0x21, 8);
      base.writeUInt32LE(zlib.crc32(dados), 10); base.writeUInt32LE(dados.length, 14); base.writeUInt32LE(dados.length, 18); base.writeUInt16LE(nome.length, 22);
      await manda(Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), base, nome])); await manda(dados);
      const c = Buffer.alloc(46); c.write('PK\x01\x02', 0, 'latin1'); c.writeUInt16LE(20, 4); base.copy(c, 6); c.writeUInt32LE(pos, 42);
      centro.push(c, nome); pos += 30 + nome.length + dados.length;
    }
    const cd = Buffer.concat(centro); const f = Buffer.alloc(22);
    f.write('PK\x05\x06', 0, 'latin1'); f.writeUInt16LE(lista.length, 8); f.writeUInt16LE(lista.length, 10); f.writeUInt32LE(cd.length, 12); f.writeUInt32LE(pos, 16);
    res.end(Buffer.concat([cd, f]));
  } catch { res.destroy(); }
}

function lerBytes(req, limite) {
  return new Promise((ok, nao) => {
    const partes = []; let tam = 0;
    req.on('data', (c) => { tam += c.length; if (tam > limite) { nao(falha('Pedaço grande demais.', 413)); req.destroy(); } else partes.push(c); });
    req.on('end', () => ok(Buffer.concat(partes))); req.on('error', nao); req.on('aborted', () => nao(falha('O envio parou no meio.')));
  });
}
const limparNome = (n) => path.basename(String(n || '').replace(/\\/g, '/')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/^[ .]+|[ .]+$/g, '').slice(-120);
async function enviar(req, q) {
  const nome = limparNome(q.get('nome')); const ext = path.extname(nome).toLowerCase();
  const envio = q.get('envio') || ''; const inicio = Number(q.get('inicio')); const total = Number(q.get('total'));
  if (!nome || !TIPO_MIME[ext]) throw falha(`Esse tipo de arquivo não é aceito: ${nome || 'sem nome'}`);
  if (!/^[a-f0-9-]{16,40}$/.test(envio) || !Number.isInteger(inicio) || inicio < 0) throw falha('Envio inválido.');
  if (!Number.isInteger(total) || total < 1) throw falha('O arquivo está vazio.');
  if (total > LIMITE) throw falha('O arquivo passa de 1 GB.', 413);
  const it = q.get('id') ? buscar(q.get('id')) : null;
  if (!it && !q.get('p')) throw falha('Escolha para onde vai o arquivo.');
  if (!it && !fs.existsSync(dentro(q.get('p')))) throw falha('Essa pasta não existe.', 404);
  fs.mkdirSync(ENVIOS, { recursive: true });
  const parte = path.join(ENVIOS, envio);
  if (inicio === 0) {
    const disco = fs.statfsSync(RAIZ);
    if (disco.bavail * disco.bsize - total < LIVRE_MINIMO) throw falha('O servidor está quase sem espaço.', 507);
    for (const e of fs.readdirSync(ENVIOS)) { const p = path.join(ENVIOS, e); if (Date.now() - fs.statSync(p).mtimeMs > 864e5) fs.rmSync(p, { force: true }); }
  }
  const bytes = await lerBytes(req, PEDACO);
  const jaTem = fs.existsSync(parte) ? fs.statSync(parte).size : 0;
  if (inicio === 0) fs.writeFileSync(parte, bytes);
  else if (inicio === jaTem) fs.appendFileSync(parte, bytes);
  else throw falha('O envio saiu de ordem. Tente de novo.', 409);
  const agora = inicio + bytes.length;
  if (agora > total || !bytes.length) { fs.rmSync(parte, { force: true }); throw falha('O envio não confere com o arquivo.'); }
  if (agora < total) return { recebido: agora };
  const dir = it ? pastaDoItem(it) : dentro(q.get('p'));
  const base = path.basename(nome, path.extname(nome)); let alvo = path.join(dir, nome);
  for (let n = 2; fs.existsSync(alvo); n += 1) alvo = path.join(dir, `${base} (${n})${path.extname(nome)}`);
  fs.renameSync(parte, alvo);
  return { ok: true, p: relativo(alvo) };
}
async function guardarMini(req, rel) {
  const { alvo } = existente(rel); const b = await lerBytes(req, 1024 * 1024);
  if (b[0] !== 0xff || b[1] !== 0xd8) throw falha('Miniatura inválida.');
  const m = caminhoMini(relativo(alvo)); fs.mkdirSync(path.dirname(m), { recursive: true }); fs.writeFileSync(m, b);
  return { ok: true };
}
function removerArquivo(rel) {
  const { alvo } = existente(rel); const r = relativo(alvo);
  const destino = path.join(LIXEIRA, `${Date.now()}-${r.replaceAll('/', '__')}`);
  fs.mkdirSync(LIXEIRA, { recursive: true }); fs.renameSync(alvo, destino); fs.rmSync(caminhoMini(r), { force: true });
  return { ok: true };
}

// ---------------------------------------------------------------- link público (só leitura)
// Um código aleatório abre a página de acompanhamento. Trocar ou desligar o código corta o acesso na hora.
const linkAtual = () => { const l = getConfig('mkt_link', null); return { codigo: (l && l.codigo) || '', ligado: Boolean(l && l.ligado && l.codigo) }; };
function mudarLink(acao) {
  const l = linkAtual();
  if (acao === 'desligar') l.ligado = false;
  else if (acao === 'ligar' || acao === 'trocar') {
    if (acao === 'trocar' || !l.codigo) l.codigo = crypto.randomBytes(18).toString('base64url');
    l.ligado = true;
  } else throw falha('Ação inválida.');
  setConfig('mkt_link', l);
  return linkAtual();
}
function codigoConfere(codigo) {
  const l = linkAtual(); if (!l.ligado) return false;
  const h = (t) => crypto.createHash('sha256').update(String(t)).digest();
  return crypto.timingSafeEqual(h(codigo), h(l.codigo));
}
// Só saem campos escolhidos: observações internas e caminhos do servidor ficam de fora.
function dadosPublicos() {
  const itens = db.prepare("SELECT * FROM mkt_itens WHERE tirado = 0 ORDER BY data, hora = '', hora, id").all().map(completar);
  return {
    perfis: perfis().map((p) => ({ id: p.id, nome: p.nome })),
    itens: itens.map((i) => ({
      id: i.id, perfil: i.perfil, data: i.data, hora: i.hora, tipo: i.tipo, titulo: i.titulo, status: i.status, legenda: i.legenda,
      capa: i.capa ? i.capa.nome : '', arquivos: i.arquivos.map(({ nome, tipo, tamanho, v }) => ({ nome, tipo, tamanho, v })),
    })),
    pendencias: pendencias().filter((p) => p.visivel && !p.feito).map(({ perfil, texto, prazo }) => ({ perfil, texto, prazo })),
  };
}
// Arquivo só sai se fizer parte da pasta de um conteúdo que está na agenda.
function rotasPublicas(req, res, url, [oque, id], { json }) {
  const q = url.searchParams;
  if (oque === 'dados') return json(res, 200, dadosPublicos());
  if (oque === 'zip') return zip(res, buscar(id));
  if (oque === 'arquivo' || oque === 'mini') {
    const a = arquivosDe(buscar(id).pasta).find((x) => x.nome === q.get('n'));
    if (!a) throw falha('Arquivo não encontrado.', 404);
    if (oque === 'mini') return mini(req, res, a.p);
    const { alvo, st } = existente(a.p); return transmitir(req, res, alvo, st, {}, q.get('baixar') === '1');
  }
  throw falha('Página não encontrada.', 404);
}

// ---------------------------------------------------------------- rotas (sessão já conferida em server.js)
async function rotas(req, res, url, partes, { json, lerCorpo }) {
  const [oque, id, acao] = partes; const m = req.method; const q = url.searchParams;
  const ok = (d) => json(res, 200, d);
  if (m === 'GET') {
    if (oque === 'dados') return ok({ perfis: perfis(), itens: db.prepare("SELECT * FROM mkt_itens WHERE tirado = 0 ORDER BY data, hora = '', hora, id").all().map(completar), pendencias: pendencias() });
    if (oque === 'item') return ok(completar(buscar(id)));
    if (oque === 'pasta') {
      const dir = dentro(q.get('p'));
      if (dir === RAIZ) return ok({ p: '', pastas: perfis().map((p) => ({ nome: p.nome, p: p.id, n: ler(path.join(RAIZ, p.id)).length })), arquivos: [] });
      if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw falha('Essa pasta não existe.', 404);
      const rel = relativo(dir);
      return ok({ p: rel, pastas: ler(dir).filter((e) => e.isDirectory()).map((e) => ({ nome: e.name, p: `${rel}/${e.name}`, n: ler(path.join(dir, e.name)).length })), arquivos: arquivosDe(rel) });
    }
    if (oque === 'arquivo') { const { alvo, st } = existente(q.get('p')); return transmitir(req, res, alvo, st, {}, q.get('baixar') === '1'); }
    if (oque === 'mini') return mini(req, res, q.get('p'));
    if (oque === 'zip') return zip(res, buscar(id));
    if (oque === 'link') return ok(linkAtual());
  }
  if (m === 'POST' && oque === 'link') return ok(mudarLink((await lerCorpo(req)).acao));
  if (m === 'POST' && oque === 'enviar') return ok(await enviar(req, q));
  if (m === 'POST' && oque === 'mini') return ok(await guardarMini(req, q.get('p')));
  if (m === 'DELETE' && oque === 'arquivo') return ok(removerArquivo(q.get('p')));
  if (oque === 'item') {
    if (m === 'POST' && !id) return ok(salvarItem(await lerCorpo(req)));
    if (m === 'POST' && acao === 'voltar') { const it = buscar(id, 1); db.prepare('UPDATE mkt_itens SET tirado = 0 WHERE id = ?').run(it.id); return ok(completar(buscar(it.id))); }
    if (m === 'PUT') { const corpo = await lerCorpo(req); return ok(salvarItem(corpo, buscar(id))); }
    if (m === 'DELETE') { db.prepare('UPDATE mkt_itens SET tirado = 1 WHERE id = ?').run(buscar(id).id); return ok({ ok: true }); }
  }
  if (oque === 'pendencia') {
    if (m === 'POST' && !id) { salvarPendencia(await lerCorpo(req)); return ok(pendencias()); }
    if (m === 'PUT' && id) { salvarPendencia(await lerCorpo(req), Number(id)); return ok(pendencias()); }
    if (m === 'DELETE' && id) { db.prepare('DELETE FROM mkt_pendencias WHERE id = ?').run(Number(id)); return ok(pendencias()); }
  }
  throw falha('Rota não encontrada.', 404);
}

const copia = () => ({ marketing: { perfis: perfis(), itens: db.prepare('SELECT * FROM mkt_itens').all(), pendencias: pendencias() } });

// Primeira carga (scripts/importar-marketing.js). Recusa se já houver agenda.
function importar(d) {
  if (db.prepare('SELECT COUNT(*) n FROM mkt_itens').get().n) throw falha('A agenda já tem conteúdos.');
  db.exec('BEGIN');
  try {
    setConfig('mkt_perfis', d.perfis);
    const a = db.prepare('INSERT INTO mkt_itens (perfil, data, hora, tipo, titulo, status, nota, legenda, pasta) VALUES (?,?,?,?,?,?,?,?,?)');
    for (const i of d.itens) a.run(i.perfil, i.data, i.hora, i.tipo, i.titulo, i.status, i.nota, i.legenda, i.pasta);
    const b = db.prepare('INSERT INTO mkt_pendencias (perfil, texto, prazo, feito) VALUES (?,?,?,?)');
    for (const p of d.pendencias) b.run(p.perfil, p.texto, p.prazo, p.feito ? 1 : 0);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return { itens: d.itens.length, pendencias: d.pendencias.length };
}

module.exports = { rotas, rotasPublicas, codigoConfere, mudarLink, copia, importar };
