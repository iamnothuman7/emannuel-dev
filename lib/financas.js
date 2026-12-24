'use strict';
// Finanças: separa trabalho e pessoal, contas fixas, cartões com parcelas e retiradas.
// Tudo fica na tabela de lançamentos; as contas fixas só viram lançamento quando o mês chega.
const { db, getConfig, setConfig } = require('./db');

const temColuna = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some((x) => x.name === c);
db.exec(`
CREATE TABLE IF NOT EXISTS cartoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  fechamento INTEGER NOT NULL,
  vencimento INTEGER NOT NULL,
  limite INTEGER NOT NULL DEFAULT 0,
  ativo INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS fixas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  esfera TEXT NOT NULL,
  tipo TEXT NOT NULL,
  descricao TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT '',
  valor INTEGER NOT NULL,
  dia INTEGER NOT NULL,
  forma TEXT NOT NULL DEFAULT '',
  cartao_id INTEGER REFERENCES cartoes(id) ON DELETE SET NULL,
  cliente_id INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
  inicio TEXT NOT NULL,
  fim TEXT NOT NULL DEFAULT '',
  ativa INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS fixas_meses (
  fixa_id INTEGER NOT NULL REFERENCES fixas(id) ON DELETE CASCADE,
  mes TEXT NOT NULL,
  PRIMARY KEY (fixa_id, mes)
);`);
for (const [c, tipo] of [['esfera', "TEXT NOT NULL DEFAULT 'trabalho'"], ['cartao_id', 'INTEGER'], ['compra', "TEXT NOT NULL DEFAULT ''"], ['fixa_id', 'INTEGER'], ['par_id', 'INTEGER']]) {
  if (!temColuna('lancamentos', c)) db.exec(`ALTER TABLE lancamentos ADD COLUMN ${c} ${tipo}`);
}

const ESFERAS = ['trabalho', 'pessoal'];
const falha = (m, status = 400) => Object.assign(new Error(m), { status });
const hoje = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const mesAtual = () => hoje().slice(0, 7);
const somarMes = (ym, n) => { const [a, m] = ym.split('-').map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); };
const diaNoMes = (ym, dia) => { const [a, m] = ym.split('-').map(Number); return `${ym}-${String(Math.min(dia, new Date(Date.UTC(a, m, 0)).getUTCDate())).padStart(2, '0')}`; };
const ehData = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const ehMes = (v) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
function transacao(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }
function inserir(tabela, dados) {
  const c = Object.keys(dados);
  return Number(db.prepare(`INSERT INTO ${tabela} (${c.join(',')}) VALUES (${c.map(() => '?').join(',')})`).run(...c.map((k) => dados[k])).lastInsertRowid);
}
const lanc = (id) => db.prepare('SELECT t.*, c.nome AS cliente_nome FROM lancamentos t LEFT JOIN clientes c ON c.id = t.cliente_id WHERE t.id = ?').get(id);
function cartao(id) { const c = db.prepare('SELECT * FROM cartoes WHERE id = ?').get(Number(id)); if (!c) throw falha('Cartão não encontrado.', 404); return c; }

// Em que dia vence a fatura de uma compra. Compra no dia do fechamento já entra na próxima.
function vencimentoFatura(c, compra) {
  let mes = compra.slice(0, 7);
  if (compra >= diaNoMes(mes, c.fechamento)) mes = somarMes(mes, 1);
  return diaNoMes(c.vencimento > c.fechamento ? mes : somarMes(mes, 1), c.vencimento);
}
const mesesDepois = (iso, n, dia) => diaNoMes(somarMes(iso.slice(0, 7), n), dia);

// ---------------------------------------------------------------- lançamentos (chamado pelo server.js, já com os campos conferidos)
function criar(d, corpo) {
  d.esfera = d.esfera || 'trabalho';
  if (!(d.valor > 0)) throw falha('Informe um valor maior que zero.');
  const vezes = Math.min(Math.max(Math.round(Number(corpo.parcelas) || 1), 1), 60);
  if (d.cartao_id) {
    if (d.tipo !== 'despesa') throw falha('No cartão só entram saídas.');
    const c = cartao(d.cartao_id); const compra = d.compra || d.vencimento;
    const primeira = vencimentoFatura(c, compra); const base = Math.floor(d.valor / vezes);
    if (base < 1) throw falha('Valor pequeno demais para tantas parcelas.');
    return transacao(() => {
      let id0;
      for (let i = 0; i < vezes; i++) {
        const id = inserir('lancamentos', { ...d, compra, forma: 'Cartão de crédito', status: 'pendente', pago_em: '', valor: i ? base : d.valor - base * (vezes - 1),
          descricao: vezes > 1 ? `${d.descricao} (${i + 1}/${vezes})` : d.descricao, vencimento: mesesDepois(primeira, i, c.vencimento) });
        id0 = id0 || id;
      }
      return lanc(id0);
    });
  }
  delete d.cartao_id;
  if (d.status === 'pago' && !d.pago_em) d.pago_em = hoje();
  return transacao(() => {
    let id0;
    for (let i = 0; i < vezes; i++) {
      const p = { ...d, descricao: vezes > 1 ? `${d.descricao} (${i + 1}/${vezes})` : d.descricao, vencimento: i ? mesesDepois(d.vencimento, i, Number(d.vencimento.slice(8))) : d.vencimento };
      if (i) { p.status = 'pendente'; p.pago_em = ''; }
      const id = inserir('lancamentos', p); id0 = id0 || id;
    }
    return lanc(id0);
  });
}

// Cartão e data da compra só se definem ao lançar; a retirada não troca de lado.
function antesDeMudar(id, d) {
  delete d.cartao_id; delete d.compra;
  if (d.valor !== undefined && !(d.valor > 0)) throw falha('Informe um valor maior que zero.');
  const l = lanc(id); if (l && l.par_id) { delete d.tipo; delete d.esfera; }
  if (l && l.cartao_id) { delete d.tipo; delete d.forma; }
}
// Mudou um lado da retirada, muda o outro junto.
function depoisDeMudar(id) {
  const l = lanc(id);
  if (l && l.par_id) db.prepare('UPDATE lancamentos SET valor = ?, vencimento = ?, status = ?, pago_em = ?, descricao = ? WHERE id = ?').run(l.valor, l.vencimento, l.status, l.pago_em, l.descricao, l.par_id);
}
function apagar(id) { const l = lanc(id); transacao(() => { if (l && l.par_id) db.prepare('DELETE FROM lancamentos WHERE id = ?').run(l.par_id); db.prepare('DELETE FROM lancamentos WHERE id = ?').run(id); }); }

function retirada({ valor, data, pago }) {
  valor = Math.round(Number(valor)); if (!(valor > 0)) throw falha('Informe um valor maior que zero.');
  if (!ehData(String(data || ''))) throw falha('Informe a data.');
  const st = pago === false ? { status: 'pendente', pago_em: '' } : { status: 'pago', pago_em: data };
  return transacao(() => {
    const b = { valor, vencimento: data, forma: 'Transferência', categoria: 'Retirada', descricao: 'Retirada para mim', ...st };
    const a = inserir('lancamentos', { ...b, tipo: 'despesa', esfera: 'trabalho' }); const p = inserir('lancamentos', { ...b, tipo: 'receita', esfera: 'pessoal', par_id: a });
    db.prepare('UPDATE lancamentos SET par_id = ? WHERE id = ?').run(p, a);
    return lanc(a);
  });
}

// ---------------------------------------------------------------- contas fixas
const daFixa = (f, mes, c) => {
  const cobranca = diaNoMes(mes, f.dia);
  return { tipo: f.tipo, descricao: f.descricao, categoria: f.categoria, valor: f.valor, forma: f.cartao_id ? 'Cartão de crédito' : f.forma, cartao_id: f.cartao_id, cliente_id: f.cliente_id,
    esfera: f.esfera, fixa_id: f.id, compra: f.cartao_id ? cobranca : '', vencimento: c ? vencimentoFatura(c, cobranca) : cobranca, status: 'pendente' };
};
function gerar(f, mes) {
  inserir('fixas_meses', { fixa_id: f.id, mes });
  return inserir('lancamentos', daFixa(f, mes, f.cartao_id ? cartao(f.cartao_id) : null));
}
const jaGerou = (id, mes) => Boolean(db.prepare('SELECT 1 FROM fixas_meses WHERE fixa_id = ? AND mes = ?').get(id, mes));
const valeEm = (f, mes) => f.ativa && mes >= f.inicio && (!f.fim || mes <= f.fim);
// Transforma em lançamento tudo o que venceu ou vence até o mês atual. Rodar de novo não duplica.
function garantir() {
  const fim = mesAtual();
  const faltam = [];
  for (const f of db.prepare('SELECT * FROM fixas WHERE ativa = 1').all()) for (let m = f.inicio; m <= fim; m = somarMes(m, 1)) if (valeEm(f, m) && !jaGerou(f.id, m)) faltam.push([f, m]);
  if (faltam.length) transacao(() => faltam.forEach(([f, m]) => gerar(f, m)));
}
// O que ainda vai virar lançamento, com vencimento no mês pedido.
function previstos(mes) {
  const out = [];
  for (const f of db.prepare('SELECT t.*, c.nome AS cliente_nome FROM fixas t LEFT JOIN clientes c ON c.id = t.cliente_id WHERE t.ativa = 1').all()) {
    const c = f.cartao_id ? cartao(f.cartao_id) : null;
    for (const m of [somarMes(mes, -2), somarMes(mes, -1), mes]) {
      if (m <= mesAtual() || !valeEm(f, m) || jaGerou(f.id, m)) continue;
      const l = daFixa(f, m, c);
      if (l.vencimento.slice(0, 7) === mes) out.push({ ...l, id: null, previsto: true, mes: m, cliente_nome: f.cliente_nome, par_id: null });
    }
  }
  return out;
}

function lerFixa(c) {
  const f = {
    esfera: String(c.esfera || ''), tipo: String(c.tipo || ''), descricao: String(c.descricao || '').trim().slice(0, 200), categoria: String(c.categoria || '').trim().slice(0, 80),
    valor: Math.round(Number(c.valor)), dia: Math.round(Number(c.dia)), forma: String(c.forma || '').slice(0, 60), cartao_id: Number(c.cartao_id) || null, cliente_id: Number(c.cliente_id) || null,
    inicio: String(c.inicio || mesAtual()), fim: String(c.fim || ''),
  };
  if (!ESFERAS.includes(f.esfera)) throw falha('Escolha pessoal ou trabalho.');
  if (!['receita', 'despesa'].includes(f.tipo)) throw falha('Tipo inválido.');
  if (!f.descricao) throw falha('Escreva a descrição.');
  if (!(f.valor > 0)) throw falha('Informe um valor maior que zero.');
  if (!(f.dia >= 1 && f.dia <= 31)) throw falha('O dia vai de 1 a 31.');
  if (!ehMes(f.inicio) || (f.fim && !ehMes(f.fim))) throw falha('Mês inválido.');
  if (f.inicio < somarMes(mesAtual(), -12)) throw falha('O começo pode ser de até 12 meses atrás.');
  if (f.fim && f.fim < f.inicio) throw falha('O fim precisa ser depois do começo.');
  if (f.cartao_id) { cartao(f.cartao_id); if (f.tipo !== 'despesa') throw falha('No cartão só entram saídas.'); }
  return f;
}
function salvarFixa(id, corpo) {
  if (!id) { const n = inserir('fixas', lerFixa(corpo)); garantir(); return; }
  const antes = db.prepare('SELECT * FROM fixas WHERE id = ?').get(id); if (!antes) throw falha('Conta fixa não encontrada.', 404);
  if (Object.keys(corpo).length === 1 && 'ativa' in corpo) {
    if (corpo.ativa) db.prepare("UPDATE fixas SET ativa = 1, inicio = ?, fim = '' WHERE id = ?").run(mesAtual(), id);
    else db.prepare('UPDATE fixas SET ativa = 0 WHERE id = ?').run(id);
    return garantir();
  }
  // o começo não muda depois de criada: os meses passados já estão lançados
  const f = lerFixa({ ...corpo, inicio: mesAtual() }); delete f.inicio;
  if (f.fim && f.fim < antes.inicio) throw falha('O fim precisa ser depois do começo.');
  transacao(() => {
    db.prepare(`UPDATE fixas SET ${Object.keys(f).map((k) => k + ' = ?').join(', ')} WHERE id = ?`).run(...Object.values(f), id);
    const nova = { ...antes, ...f }; const c = f.cartao_id ? cartao(f.cartao_id) : null; const m = mesAtual();
    // o do mês atual acompanha a mudança, se ainda não foi pago
    if (!jaGerou(id, m)) return;
    const refer = antes.cartao_id ? diaNoMes(m, antes.dia) : null;
    const l = db.prepare(`SELECT id FROM lancamentos WHERE fixa_id = ? AND status = 'pendente' AND ${refer ? 'compra = ?' : 'substr(vencimento,1,7) = ?'} ORDER BY id DESC LIMIT 1`).get(id, refer || m);
    if (l) { const d = daFixa(nova, m, c); delete d.status; db.prepare(`UPDATE lancamentos SET ${Object.keys(d).map((k) => k + ' = ?').join(', ')} WHERE id = ?`).run(...Object.values(d), l.id); }
  });
  garantir();
}
const fixas = () => db.prepare('SELECT t.*, c.nome AS cliente_nome FROM fixas t LEFT JOIN clientes c ON c.id = t.cliente_id ORDER BY t.ativa DESC, t.dia, t.descricao').all();

// ---------------------------------------------------------------- cartões
function salvarCartao(id, corpo) {
  const c = { nome: String(corpo.nome || '').trim().slice(0, 40), fechamento: Math.round(Number(corpo.fechamento)), vencimento: Math.round(Number(corpo.vencimento)), limite: Math.max(0, Math.round(Number(corpo.limite) || 0)) };
  if (!c.nome) throw falha('Dê um nome ao cartão.');
  if (/\d[\d .-]{10,}\d/.test(c.nome)) throw falha('Use só um apelido. Não guarde o número do cartão.');
  for (const k of ['fechamento', 'vencimento']) if (!(c[k] >= 1 && c[k] <= 31)) throw falha('Os dias vão de 1 a 31.');
  if (c.fechamento === c.vencimento) throw falha('O fechamento e o vencimento não podem ser no mesmo dia.');
  if (id) { cartao(id); db.prepare('UPDATE cartoes SET nome = ?, fechamento = ?, vencimento = ?, limite = ? WHERE id = ?').run(c.nome, c.fechamento, c.vencimento, c.limite, id); } else inserir('cartoes', c);
}
function apagarCartao(id) {
  cartao(id);
  if (db.prepare('SELECT 1 FROM lancamentos WHERE cartao_id = ? LIMIT 1').get(id) || db.prepare('SELECT 1 FROM fixas WHERE cartao_id = ? AND ativa = 1').get(id)) db.prepare('UPDATE cartoes SET ativo = 0 WHERE id = ?').run(id);
  else db.prepare('DELETE FROM cartoes WHERE id = ?').run(id);
}
function cartoes() {
  return db.prepare('SELECT * FROM cartoes WHERE ativo = 1 ORDER BY nome').all().map((c) => {
    const faturas = db.prepare("SELECT vencimento, SUM(valor) valor, COUNT(*) n FROM lancamentos WHERE cartao_id = ? AND status = 'pendente' GROUP BY vencimento ORDER BY vencimento").all(c.id);
    return { ...c, usado: faturas.reduce((s, f) => s + f.valor, 0), faturas, aberta: vencimentoFatura(c, hoje()) };
  });
}
function pagarFatura({ cartao_id, vencimento, pago = true }) {
  cartao(cartao_id); if (!ehData(String(vencimento || ''))) throw falha('Fatura inválida.');
  const r = pago ? db.prepare("UPDATE lancamentos SET status = 'pago', pago_em = ? WHERE cartao_id = ? AND vencimento = ? AND status = 'pendente'").run(hoje(), cartao_id, vencimento)
    : db.prepare("UPDATE lancamentos SET status = 'pendente', pago_em = '' WHERE cartao_id = ? AND vencimento = ? AND status = 'pago'").run(cartao_id, vencimento);
  if (!r.changes) throw falha('Nada para mudar nessa fatura.', 404);
}

// ---------------------------------------------------------------- saldos e resumo do mês
const pago = (e) => db.prepare(`SELECT COALESCE(SUM(CASE WHEN tipo='receita' THEN valor ELSE -valor END),0) v FROM lancamentos WHERE status='pago' AND esfera = ?`).get(e).v;
const iniciais = () => ({ trabalho: 0, pessoal: 0, ...getConfig('fin_saldos', {}) });
function saldos() { const i = iniciais(); const s = { trabalho: i.trabalho + pago('trabalho'), pessoal: i.pessoal + pago('pessoal') }; return { ...s, tudo: s.trabalho + s.pessoal }; }
function acertarSaldo({ esfera, valor }) {
  if (!ESFERAS.includes(esfera)) throw falha('Escolha pessoal ou trabalho.');
  valor = Math.round(Number(valor)); if (!Number.isFinite(valor)) throw falha('Valor inválido.');
  setConfig('fin_saldos', { ...iniciais(), [esfera]: valor - pago(esfera) });
}

function mes(m, esfera) {
  garantir();
  const filtro = esfera === 'tudo' ? '' : ' AND t.esfera = ?'; const arg = esfera === 'tudo' ? [] : [esfera];
  const doMes = (x) => [...db.prepare(`SELECT t.*, c.nome AS cliente_nome FROM lancamentos t LEFT JOIN clientes c ON c.id = t.cliente_id WHERE substr(t.vencimento,1,7) = ?${filtro}`).all(x, ...arg),
    ...previstos(x).filter((l) => esfera === 'tudo' || l.esfera === esfera)].sort((a, b) => a.vencimento.localeCompare(b.vencimento) || (a.id || 1e9) - (b.id || 1e9));
  // olhando tudo junto, a retirada só troca de bolso: não conta como ganho nem gasto
  const conta = (l) => l.status !== 'cancelado' && !(esfera === 'tudo' && l.par_id);
  const lista = doMes(m); const soma = (l, f) => l.filter((x) => conta(x) && f(x)).reduce((s, x) => s + x.valor, 0);
  const cat = new Map(); lista.filter((l) => conta(l) && l.tipo === 'despesa').forEach((l) => { const k = l.categoria || 'Sem categoria'; cat.set(k, (cat.get(k) || 0) + l.valor); });
  const futuro = [1, 2, 3, 4, 5, 6].map((n) => { const x = somarMes(m, n); const l = doMes(x); return { mes: x, entra: soma(l, (i) => i.tipo === 'receita'), sai: soma(l, (i) => i.tipo === 'despesa') }; });
  return {
    mes: m, esfera, hoje: hoje(), lista,
    entrou: soma(lista, (l) => l.tipo === 'receita' && l.status === 'pago'), saiu: soma(lista, (l) => l.tipo === 'despesa' && l.status === 'pago'),
    entra: soma(lista, (l) => l.tipo === 'receita'), sai: soma(lista, (l) => l.tipo === 'despesa'),
    categorias: [...cat].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor), futuro, saldos: saldos(), cartoes: cartoes(),
    usadas: db.prepare("SELECT esfera, tipo, categoria, COUNT(*) n FROM lancamentos WHERE categoria <> '' GROUP BY 1,2,3 ORDER BY n DESC LIMIT 60").all(),
  };
}

// ---------------------------------------------------------------- rotas (sessão já conferida em server.js)
async function rotas(req, res, url, [oque, id, extra], { json, lerCorpo }) {
  const m = req.method; const ok = (d) => json(res, 200, d === undefined ? { ok: true } : d);
  if (id !== undefined && !/^\d+$/.test(id)) throw falha('Identificador inválido.');
  const n = id ? Number(id) : 0;
  if (m === 'GET' && oque === 'mes') {
    const x = url.searchParams.get('mes') || mesAtual(); const e = url.searchParams.get('esfera') || 'tudo';
    if (!ehMes(x) || ![...ESFERAS, 'tudo'].includes(e)) throw falha('Período inválido.');
    return ok(mes(x, e));
  }
  if (oque === 'fixas') {
    if (m === 'POST' && n && extra === 'gerar') {
      const { mes: x } = await lerCorpo(req); const f = db.prepare('SELECT * FROM fixas WHERE id = ?').get(n);
      if (!f || !ehMes(String(x)) || !valeEm(f, x) || x > somarMes(mesAtual(), 24)) throw falha('Mês inválido para essa conta.');
      if (jaGerou(n, x)) throw falha('Esse mês já foi lançado. Atualize a tela.', 409);
      return ok(lanc(transacao(() => gerar(f, x))));
    }
    if (m === 'POST' && !n) salvarFixa(0, await lerCorpo(req)); else if (m === 'PUT' && n) salvarFixa(n, await lerCorpo(req)); else if (m !== 'GET') throw falha('Método não permitido.', 405);
    return ok({ fixas: fixas(), cartoes: cartoes() });
  }
  if (oque === 'cartoes') {
    if (m === 'POST') salvarCartao(0, await lerCorpo(req)); else if (m === 'PUT' && n) salvarCartao(n, await lerCorpo(req)); else if (m === 'DELETE' && n) apagarCartao(n); else if (m !== 'GET') throw falha('Método não permitido.', 405);
    garantir(); return ok(cartoes());
  }
  if (m === 'POST' && oque === 'retirada') return ok(retirada(await lerCorpo(req)));
  if (m === 'POST' && oque === 'fatura') return ok(pagarFatura(await lerCorpo(req)));
  if (m === 'POST' && oque === 'saldo') { acertarSaldo(await lerCorpo(req)); return ok(saldos()); }
  throw falha('Rota não encontrada.', 404);
}

const copia = () => ({ cartoes: db.prepare('SELECT * FROM cartoes').all(), fixas: db.prepare('SELECT * FROM fixas').all(), fixas_meses: db.prepare('SELECT * FROM fixas_meses').all(), fin_saldos: iniciais() });

module.exports = { rotas, criar, antesDeMudar, depoisDeMudar, apagar, garantir, saldos, copia, vencimentoFatura, ESFERAS };
