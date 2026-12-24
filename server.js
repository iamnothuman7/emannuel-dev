'use strict';
// O dia vira à meia-noite daqui, mesmo com o servidor em outro fuso.
process.env.TZ = process.env.TZ || 'America/Fortaleza';
// Emannuel Márdyan — site público + painel interno (sem dependências externas).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { db, getConfig, setConfig } = require('./lib/db');
const auth = require('./lib/auth');
const marketing = require('./lib/marketing');
const financas = require('./lib/financas');

const PORT = Number(process.env.PORT) || 5180;
const HOST = process.env.HOST || '127.0.0.1';
const RAIZ = __dirname;
const COOKIE = 'em_sessao';

// ---------------------------------------------------------------- utilidades
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4',
};

const CSP_PAINEL = [
  "default-src 'self'", "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob:", "media-src 'self' blob:",
  "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'",
].join('; ');

function cabecalhosBase(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

function json(res, status, dados) {
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(dados));
}

function erro(res, status, mensagem) { json(res, status, { erro: mensagem }); }

function lerCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function ehHttps(req) {
  return process.env.EM_HTTPS === '1' || req.headers['x-forwarded-proto'] === 'https';
}

function lerCorpo(req, limite = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let tam = 0; const partes = [];
    req.on('data', (c) => {
      tam += c.length;
      if (tam > limite) { reject(Object.assign(new Error('Conteúdo grande demais.'), { status: 413 })); req.destroy(); return; }
      partes.push(c);
    });
    req.on('end', () => {
      if (!partes.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(partes).toString('utf8'))); }
      catch { reject(Object.assign(new Error('JSON inválido.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function servirArquivo(req, res, base, rel, opcoes = {}) {
  const alvo = path.normalize(path.join(base, rel));
  if (!alvo.startsWith(base)) { res.writeHead(403); return res.end(); }
  fs.stat(alvo, (e, st) => {
    let arquivo = alvo;
    if (!e && st.isDirectory()) arquivo = path.join(alvo, 'index.html');
    fs.readFile(arquivo, (err, buf) => {
      if (err) {
        if (opcoes.fallback) return servirArquivo(req, res, base, opcoes.fallback, {});
        res.writeHead(404, { 'Content-Type': MIME['.html'] });
        return res.end('<!doctype html><meta charset="utf-8"><title>404</title><body style="background:#030604;color:#f4f7f4;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0"><p>Página não encontrada. <a style="color:#2be45a" href="/">Voltar</a></p>');
      }
      const ext = path.extname(arquivo).toLowerCase();
      const h = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
      // HTML/CSS/JS revalidam sempre (atualizações aparecem na hora); imagens e fontes ficam 1 dia.
      h['Cache-Control'] = ['.html', '.css', '.js', '.json', '.svg'].includes(ext) ? 'no-cache' : 'public, max-age=86400';
      h['Last-Modified'] = st && !st.isDirectory() ? st.mtime.toUTCString() : new Date().toUTCString();
      if (opcoes.csp) h['Content-Security-Policy'] = opcoes.csp;
      res.writeHead(200, h);
      res.end(req.method === 'HEAD' ? undefined : buf);
    });
  });
}

// ---------------------------------------------------------------- recursos
const STATUS = {
  projetos: ['ideia', 'proposta', 'producao', 'revisao', 'entregue', 'pausado'],
  lancamentos: ['pendente', 'pago', 'cancelado'],
  propostas: ['rascunho', 'enviada', 'aprovada', 'recusada', 'expirada'],
  contratos: ['rascunho', 'enviado', 'assinado', 'encerrado', 'cancelado'],
};

const RECURSOS = {
  clientes: {
    campos: ['nome', 'tipo', 'documento', 'representante', 'email', 'telefone', 'endereco', 'cidade', 'uf', 'cep', 'observacoes'],
    obrigatorios: ['nome'], ordem: 't.nome COLLATE NOCASE', semCliente: true,
  },
  projetos: {
    campos: ['cliente_id', 'nome', 'status', 'valor', 'inicio', 'prazo', 'descricao'],
    obrigatorios: ['nome'], ordem: 't.criado_em DESC',
  },
  lancamentos: {
    campos: ['tipo', 'descricao', 'categoria', 'valor', 'vencimento', 'status', 'pago_em', 'forma', 'cliente_id', 'projeto_id', 'observacoes', 'esfera', 'cartao_id', 'compra'],
    obrigatorios: ['tipo', 'descricao', 'vencimento'], ordem: 't.vencimento DESC, t.id DESC',
  },
  propostas: {
    campos: ['cliente_id', 'titulo', 'status', 'data', 'total', 'dados'],
    obrigatorios: ['titulo', 'data'], ordem: 't.data DESC, t.id DESC', prefixo: 'PROP',
  },
  contratos: {
    campos: ['cliente_id', 'proposta_id', 'modelo', 'titulo', 'status', 'data', 'valor', 'conteudo'],
    obrigatorios: ['titulo', 'data'], ordem: 't.data DESC, t.id DESC', prefixo: 'CT',
  },
};

const INTEIROS = new Set(['valor', 'total', 'cliente_id', 'projeto_id', 'proposta_id', 'cartao_id']);
const DATAS = new Set(['vencimento', 'pago_em', 'compra', 'data', 'inicio', 'prazo']);
const LIMITE_TEXTO = { conteudo: 300000, dados: 300000, observacoes: 5000, descricao: 10000 };

function normalizar(nome, corpo, parcial) {
  const def = RECURSOS[nome];
  const out = {};
  for (const campo of def.campos) {
    if (!(campo in corpo)) continue;
    let v = corpo[campo];
    if (INTEIROS.has(campo)) {
      if (v === '' || v === null || v === undefined) v = campo === 'valor' || campo === 'total' ? 0 : null;
      else {
        v = Math.round(Number(v));
        if (!Number.isFinite(v)) throw Object.assign(new Error(`Valor inválido em ${campo}.`), { status: 400 });
      }
    } else if (campo === 'dados') {
      v = typeof v === 'string' ? v : JSON.stringify(v ?? {});
    } else {
      v = v === null || v === undefined ? '' : String(v).trim();
      if (DATAS.has(campo) && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
        throw Object.assign(new Error(`Data inválida em ${campo}.`), { status: 400 });
      }
    }
    if (typeof v === 'string' && v.length > (LIMITE_TEXTO[campo] || 2000)) {
      throw Object.assign(new Error(`Texto longo demais em ${campo}.`), { status: 400 });
    }
    out[campo] = v;
  }
  if (out.status !== undefined && STATUS[nome] && !STATUS[nome].includes(out.status)) {
    throw Object.assign(new Error('Status inválido.'), { status: 400 });
  }
  if (nome === 'lancamentos' && out.tipo !== undefined && !['receita', 'despesa'].includes(out.tipo)) {
    throw Object.assign(new Error('Tipo inválido.'), { status: 400 });
  }
  if (nome === 'lancamentos' && out.esfera !== undefined && !financas.ESFERAS.includes(out.esfera)) {
    throw Object.assign(new Error('Escolha pessoal ou trabalho.'), { status: 400 });
  }
  if (nome === 'clientes' && out.tipo !== undefined && !['PF', 'PJ'].includes(out.tipo)) out.tipo = 'PJ';
  if (!parcial) {
    for (const o of def.obrigatorios) {
      if (out[o] === undefined || out[o] === '' || out[o] === null) {
        throw Object.assign(new Error(`Preencha o campo ${o}.`), { status: 400 });
      }
    }
  }
  return out;
}

function proximoNumero(tabela, prefixo, data) {
  const ano = (data || hoje()).slice(0, 4);
  const linhas = db.prepare(`SELECT numero FROM ${tabela} WHERE numero LIKE ?`).all(`${prefixo}-${ano}-%`);
  const maior = linhas.reduce((m, r) => Math.max(m, Number(r.numero.split('-')[2]) || 0), 0);
  return `${prefixo}-${ano}-${String(maior + 1).padStart(3, '0')}`;
}

function hoje() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function selecionar(nome) {
  return RECURSOS[nome].semCliente
    ? `SELECT t.* FROM ${nome} t`
    : `SELECT t.*, c.nome AS cliente_nome FROM ${nome} t LEFT JOIN clientes c ON c.id = t.cliente_id`;
}

function listar(nome, q) {
  const where = []; const args = [];
  if (q.get('cliente_id')) { where.push('t.cliente_id = ?'); args.push(Number(q.get('cliente_id'))); }
  if (nome === 'lancamentos') {
    if (q.get('mes')) { where.push('substr(t.vencimento,1,7) = ?'); args.push(q.get('mes')); }
    if (q.get('tipo')) { where.push('t.tipo = ?'); args.push(q.get('tipo')); }
    if (q.get('status')) { where.push('t.status = ?'); args.push(q.get('status')); }
  }
  const sql = `${selecionar(nome)}${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY ${RECURSOS[nome].ordem} LIMIT 2000`;
  return db.prepare(sql).all(...args);
}

function obter(nome, id) {
  return db.prepare(`${selecionar(nome)} WHERE t.id = ?`).get(id);
}

function criar(nome, corpo) {
  const def = RECURSOS[nome];
  const dados = normalizar(nome, corpo, false);
  if (def.prefixo) dados.numero = proximoNumero(nome, def.prefixo, dados.data);

  if (nome === 'lancamentos') return financas.criar(dados, corpo);
  return obter(nome, inserir(nome, dados));
}

function inserir(nome, dados) {
  const cols = Object.keys(dados);
  const r = db.prepare(`INSERT INTO ${nome} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
    .run(...cols.map((c) => dados[c]));
  return Number(r.lastInsertRowid);
}

function atualizar(nome, id, corpo) {
  const dados = normalizar(nome, corpo, true);
  if (nome === 'lancamentos' && dados.status === 'pago' && !dados.pago_em) {
    const atual = obter(nome, id);
    if (atual && !atual.pago_em) dados.pago_em = hoje();
  }
  if (nome === 'lancamentos' && dados.status && dados.status !== 'pago') dados.pago_em = '';
  if (nome === 'lancamentos') financas.antesDeMudar(id, dados);
  const cols = Object.keys(dados);
  if (!cols.length) return obter(nome, id);
  const extra = ['propostas', 'contratos'].includes(nome) ? ", atualizado_em = datetime('now','localtime')" : '';
  db.prepare(`UPDATE ${nome} SET ${cols.map((c) => `${c} = ?`).join(', ')}${extra} WHERE id = ?`)
    .run(...cols.map((c) => dados[c]), id);
  if (nome === 'lancamentos') financas.depoisDeMudar(id);
  return obter(nome, id);
}

// ---------------------------------------------------------------- painel: resumo
function resumo(mes) {
  const m = /^\d{4}-\d{2}$/.test(mes || '') ? mes : hoje().slice(0, 7);
  financas.garantir();
  const dataRef = "COALESCE(NULLIF(pago_em,''), vencimento)";
  const soma = (sql, ...a) => db.prepare(sql).get(...a).v || 0;

  const receitasMes = soma(`SELECT SUM(valor) v FROM lancamentos WHERE tipo='receita' AND status='pago' AND par_id IS NULL AND substr(${dataRef},1,7)=?`, m);
  const despesasMes = soma(`SELECT SUM(valor) v FROM lancamentos WHERE tipo='despesa' AND status='pago' AND par_id IS NULL AND substr(${dataRef},1,7)=?`, m);
  const previstoReceitaMes = soma(`SELECT SUM(valor) v FROM lancamentos WHERE tipo='receita' AND status!='cancelado' AND par_id IS NULL AND substr(vencimento,1,7)=?`, m);
  const previstoDespesaMes = soma(`SELECT SUM(valor) v FROM lancamentos WHERE tipo='despesa' AND status!='cancelado' AND par_id IS NULL AND substr(vencimento,1,7)=?`, m);
  const aReceber = soma("SELECT SUM(valor) v FROM lancamentos WHERE tipo='receita' AND status='pendente' AND par_id IS NULL");
  const aPagar = soma("SELECT SUM(valor) v FROM lancamentos WHERE tipo='despesa' AND status='pendente' AND par_id IS NULL");
  const saldos = financas.saldos();
  const vencidos = db.prepare("SELECT COUNT(*) n, SUM(valor) v FROM lancamentos WHERE tipo='receita' AND status='pendente' AND vencimento < ?").get(hoje());

  const serie = [];
  const [ay, am] = m.split('-').map(Number);
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(ay, am - 1 - i, 1));
    const chave = d.toISOString().slice(0, 7);
    serie.push({
      mes: chave,
      receitas: soma(`SELECT SUM(valor) v FROM lancamentos WHERE tipo='receita' AND status='pago' AND par_id IS NULL AND substr(${dataRef},1,7)=?`, chave),
      despesas: soma(`SELECT SUM(valor) v FROM lancamentos WHERE tipo='despesa' AND status='pago' AND par_id IS NULL AND substr(${dataRef},1,7)=?`, chave),
    });
  }

  const categorias = db.prepare(`SELECT COALESCE(NULLIF(categoria,''),'Sem categoria') categoria, SUM(valor) v FROM lancamentos
    WHERE tipo='despesa' AND status='pago' AND par_id IS NULL AND substr(${dataRef},1,7)=? GROUP BY 1 ORDER BY v DESC LIMIT 6`).all(m);

  const proximos = [];
  for (const l of db.prepare(`SELECT t.*, c.nome cliente_nome, k.nome cartao_nome FROM lancamentos t LEFT JOIN clientes c ON c.id=t.cliente_id LEFT JOIN cartoes k ON k.id=t.cartao_id
    WHERE t.status='pendente' AND (t.par_id IS NULL OR t.tipo='despesa') ORDER BY t.vencimento ASC, t.id LIMIT 400`).all()) {
    const f = l.cartao_id && proximos.find((x) => x.cartao_id === l.cartao_id && x.vencimento === l.vencimento);
    if (f) f.valor += l.valor; else proximos.push(l.cartao_id ? { ...l, fatura: true, descricao: `Fatura ${l.cartao_nome}`, cliente_nome: '' } : l);
  }

  const prop = db.prepare(`SELECT
      SUM(status='enviada') enviadas, SUM(CASE WHEN status='enviada' THEN total ELSE 0 END) valor_enviadas,
      SUM(status='aprovada') aprovadas, SUM(status='recusada') recusadas, COUNT(*) total FROM propostas`).get();
  const contratosAtivos = db.prepare("SELECT COUNT(*) n, SUM(valor) v FROM contratos WHERE status='assinado'").get();
  const projetosStatus = db.prepare('SELECT status, COUNT(*) n FROM projetos GROUP BY status').all();
  const clientes = db.prepare('SELECT COUNT(*) n FROM clientes').get().n;

  return {
    mes: m, hoje: hoje(), receitasMes, despesasMes, previstoReceitaMes, previstoDespesaMes,
    aReceber, aPagar, saldo: saldos.tudo, saldos, vencidos: { n: vencidos.n || 0, v: vencidos.v || 0 },
    serie, categorias, proximos: proximos.slice(0, 8),
    propostas: { enviadas: prop.enviadas || 0, valorEnviadas: prop.valor_enviadas || 0, aprovadas: prop.aprovadas || 0, recusadas: prop.recusadas || 0, total: prop.total || 0 },
    contratosAtivos: { n: contratosAtivos.n || 0, v: contratosAtivos.v || 0 },
    projetosStatus, clientes,
  };
}

// ---------------------------------------------------------------- empresa (timbrado)
const EMPRESA_PADRAO = {
  nome: 'Emannuel Márdyan',
  assinatura: 'Emannuel Márdyan',
  titulo: 'Engenharia de Software & Comunicação',
  documento: '', tipoDocumento: 'CPF',
  email: '', telefone: '(88) 99274-5456', whatsapp: '5588992745456',
  site: 'emannuel.tech', instagram: '@emannuel.dev',
  endereco: '', cidade: 'Tianguá', uf: 'CE', cep: '',
  pix: '', banco: '', foro: 'Tianguá/CE',
  validadePadrao: 15, lema: 'Visão. Execução. Resultado.',
};
const CAMPOS_EMPRESA = Object.keys(EMPRESA_PADRAO);

function empresa() { return { ...EMPRESA_PADRAO, ...(getConfig('empresa', {}) || {}) }; }

// ---------------------------------------------------------------- API
async function api(req, res, url) {
  const rota = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const metodo = req.method;
  const cookies = lerCookies(req);
  // Atrás do nginx local, o IP real vem em X-Real-IP (só confiado quando a conexão é do próprio servidor).
  const remoto = req.socket.remoteAddress || '?';
  const local = remoto === '127.0.0.1' || remoto === '::1' || remoto === '::ffff:127.0.0.1';
  const ip = local && req.headers['x-real-ip'] ? String(req.headers['x-real-ip']) : remoto;

  if (metodo !== 'GET' && req.headers['x-painel'] !== '1') return erro(res, 403, 'Requisição recusada.');

  if (rota[0] === 'estado' && metodo === 'GET') {
    return json(res, 200, { acessoDefinido: auth.acessoDefinido(), logado: auth.sessaoValida(cookies[COOKIE]) });
  }
  if (rota[0] === 'convite' && metodo === 'POST') {
    if (!auth.podeTentar(ip)) return erro(res, 429, 'Muitas tentativas. Aguarde alguns minutos.');
    const { codigo, usuario, senha } = await lerCorpo(req, 4096);
    try { auth.usarConvite(String(codigo || ''), String(usuario || ''), senha); }
    catch (e) { auth.registrarFalha(ip); return erro(res, 400, e.message); }
    auth.limparFalhas(ip);
    const s = auth.criarSessao();
    res.setHeader('Set-Cookie', `${COOKIE}=${s.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${s.maxAge}${ehHttps(req) ? '; Secure' : ''}`);
    return json(res, 200, { ok: true });
  }
  if (rota[0] === 'entrar' && metodo === 'POST') {
    if (!auth.podeTentar(ip)) return erro(res, 429, 'Muitas tentativas. Aguarde alguns minutos.');
    const { usuario, senha } = await lerCorpo(req, 4096);
    if (!auth.conferirSenha(senha, String(usuario || ''))) { auth.registrarFalha(ip); return erro(res, 401, 'Usuário ou senha incorretos.'); }
    auth.limparFalhas(ip);
    const s = auth.criarSessao();
    res.setHeader('Set-Cookie', `${COOKIE}=${s.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${s.maxAge}${ehHttps(req) ? '; Secure' : ''}`);
    return json(res, 200, { ok: true });
  }

  if (!auth.sessaoValida(cookies[COOKIE])) return erro(res, 401, 'Sessão expirada. Entre novamente.');

  if (rota[0] === 'sair' && metodo === 'POST') {
    auth.encerrarSessao(cookies[COOKIE]);
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
    return json(res, 200, { ok: true });
  }
  if (rota[0] === 'senha' && metodo === 'POST') {
    const { atual, nova } = await lerCorpo(req, 4096);
    if (!auth.conferirSenha(atual)) return erro(res, 400, 'Senha atual incorreta.');
    try { auth.definirSenha(nova); } catch (e) { return erro(res, 400, e.message); }
    const s = auth.criarSessao();
    res.setHeader('Set-Cookie', `${COOKIE}=${s.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${s.maxAge}${ehHttps(req) ? '; Secure' : ''}`);
    return json(res, 200, { ok: true });
  }
  if (rota[0] === 'resumo' && metodo === 'GET') return json(res, 200, resumo(url.searchParams.get('mes')));
  if (rota[0] === 'empresa') {
    if (metodo === 'GET') return json(res, 200, empresa());
    if (metodo === 'PUT') {
      const corpo = await lerCorpo(req);
      const novo = empresa();
      for (const k of CAMPOS_EMPRESA) if (k in corpo) novo[k] = typeof EMPRESA_PADRAO[k] === 'number' ? Number(corpo[k]) || 0 : String(corpo[k] ?? '').slice(0, 500);
      setConfig('empresa', novo);
      return json(res, 200, novo);
    }
  }
  if (rota[0] === 'modelos') {
    if (metodo === 'GET') return json(res, 200, getConfig('modelos', null));
    if (metodo === 'PUT') { const corpo = await lerCorpo(req); setConfig('modelos', corpo); return json(res, 200, corpo); }
  }
  if (rota[0] === 'financas') return await financas.rotas(req, res, url, rota.slice(1), { json, lerCorpo });
  if (rota[0] === 'marketing') return await marketing.rotas(req, res, url, rota.slice(1), { json, lerCorpo });
  if (rota[0] === 'backup' && metodo === 'GET') {
    const dump = { gerado_em: new Date().toISOString(), empresa: empresa(), modelos: getConfig('modelos', null) };
    for (const t of Object.keys(RECURSOS)) dump[t] = db.prepare(`SELECT * FROM ${t}`).all();
    Object.assign(dump, financas.copia(), marketing.copia());
    res.setHeader('Content-Disposition', `attachment; filename="backup-emannuel-${hoje()}.json"`);
    return json(res, 200, dump);
  }

  const nome = rota[0];
  if (!RECURSOS[nome]) return erro(res, 404, 'Rota não encontrada.');
  const id = rota[1] ? Number(rota[1]) : null;
  if (rota[1] && !Number.isInteger(id)) return erro(res, 400, 'Identificador inválido.');

  if (metodo === 'GET' && !id) return json(res, 200, listar(nome, url.searchParams));
  if (metodo === 'GET' && id) { const r = obter(nome, id); return r ? json(res, 200, r) : erro(res, 404, 'Registro não encontrado.'); }
  if (metodo === 'POST' && !id) return json(res, 201, criar(nome, await lerCorpo(req)));
  if (metodo === 'PUT' && id) {
    if (!obter(nome, id)) return erro(res, 404, 'Registro não encontrado.');
    return json(res, 200, atualizar(nome, id, await lerCorpo(req)));
  }
  if (metodo === 'DELETE' && id) {
    if (nome === 'lancamentos') financas.apagar(id); else db.prepare(`DELETE FROM ${nome} WHERE id = ?`).run(id);
    return json(res, 200, { ok: true });
  }
  return erro(res, 405, 'Método não permitido.');
}

// ---------------------------------------------------------------- servidor
const servidor = http.createServer(async (req, res) => {
  cabecalhosBase(res);
  let url;
  try { url = new URL(req.url, 'http://local'); } catch { res.writeHead(400); return res.end(); }
  const p = decodeURIComponent(url.pathname);

  try {
    if (p.startsWith('/api/') || p === '/api') return await api(req, res, url);
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); return res.end(); }
    if (p === '/painel') { res.writeHead(301, { Location: '/painel/' }); return res.end(); }
    if (p.startsWith('/painel/')) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return servirArquivo(req, res, path.join(RAIZ, 'painel'), p.slice('/painel/'.length) || 'index.html', { csp: CSP_PAINEL });
    }
    if (p.startsWith('/acompanhar/')) {
      // Página de acompanhamento: código no endereço, sem login, só leitura e fora dos buscadores.
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive'); res.setHeader('Referrer-Policy', 'no-referrer');
      const base = path.join(RAIZ, 'acompanhar'); const [codigo, ...resto] = p.slice('/acompanhar/'.length).split('/').filter(Boolean);
      if (!resto.length && ['pagina.css', 'pagina.js'].includes(codigo)) return servirArquivo(req, res, base, codigo);
      if (!codigo || !marketing.codigoConfere(codigo)) {
        res.writeHead(404, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store', 'Content-Security-Policy': CSP_PAINEL });
        return res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(path.join(base, 'desligado.html')));
      }
      if (resto.length) return await marketing.rotasPublicas(req, res, url, resto, { json });
      return servirArquivo(req, res, base, 'index.html', { csp: CSP_PAINEL });
    }
    if (p.startsWith('/shared/')) return servirArquivo(req, res, path.join(RAIZ, 'shared'), p.slice('/shared/'.length));
    return servirArquivo(req, res, path.join(RAIZ, 'site'), p.slice(1) || 'index.html');
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) erro(res, status, status === 500 ? 'Erro interno. Tente novamente.' : e.message);
  }
});

servidor.listen(PORT, HOST, () => {
  console.log(`\n  Emannuel Márdyan — rodando em http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`  Site público:  /`);
  console.log(`  Painel:        /painel/`);
  if (!auth.acessoDefinido()) console.log('\n  ! Defina a senha do painel com:  npm run acesso\n');
});
