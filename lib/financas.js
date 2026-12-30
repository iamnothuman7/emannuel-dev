'use strict';
// Finanças: separa trabalho e pessoal, contas fixas, cartões com parcelas e retiradas.
// Tudo fica na tabela de lançamentos; as contas fixas só viram lançamento quando o mês chega.
// Cartão: a compra (cartao_id) é o gasto; o dinheiro só sai no pagamento da fatura (fatura_cartao + fatura_venc).
// Por isso o saldo e os totais do mês nunca somam a compra e o pagamento dela.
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
for (const [c, tipo] of [['esfera', "TEXT NOT NULL DEFAULT 'trabalho'"], ['cartao_id', 'INTEGER'], ['compra', "TEXT NOT NULL DEFAULT ''"], ['fixa_id', 'INTEGER'], ['par_id', 'INTEGER'],
  ['fatura_cartao', 'INTEGER'], ['fatura_venc', "TEXT NOT NULL DEFAULT ''"], ['quita', 'INTEGER NOT NULL DEFAULT 0'], ['grupo', 'INTEGER'], ['parcela', 'INTEGER NOT NULL DEFAULT 0']]) {
  if (!temColuna('lancamentos', c)) db.exec(`ALTER TABLE lancamentos ADD COLUMN ${c} ${tipo}`);
}

if (!temColuna('fixas', 'regra')) db.exec("ALTER TABLE fixas ADD COLUMN regra TEXT NOT NULL DEFAULT ''"); // 'util' = enésimo dia útil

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

// ---------------------------------------------------------------- faturas
const CAT_FATURA = 'Pagamento de fatura';
const somaEsferas = (linhas) => linhas.reduce((o, l) => { o[l.esfera] += l.valor; return o; }, { trabalho: 0, pessoal: 0 });
// Divide um valor entre trabalho e pessoal, na proporção do que cada lado ainda deve na fatura.
function dividir(valor, itens, pagos) {
  const n = { trabalho: Math.max(0, itens.trabalho - pagos.trabalho), pessoal: Math.max(0, itens.pessoal - pagos.pessoal) }; const t = n.trabalho + n.pessoal;
  const trabalho = t ? Math.round((valor * n.trabalho) / t) : 0;
  return { trabalho, pessoal: valor - trabalho };
}
const pagamentosDa = (c, v) => db.prepare('SELECT * FROM lancamentos WHERE fatura_cartao = ? AND fatura_venc = ? ORDER BY vencimento, id').all(c, v);
// Situação de uma fatura. Os previstos (contas fixas que ainda vão entrar) somam no total.
function situacao(c, v, previstosDela = []) {
  const itens = db.prepare("SELECT esfera, valor FROM lancamentos WHERE cartao_id = ? AND vencimento = ? AND status <> 'cancelado'").all(c, v);
  const pagamentos = pagamentosDa(c, v); const I = somaEsferas([...itens, ...previstosDela]); const P = somaEsferas(pagamentos);
  const total = I.trabalho + I.pessoal; const pagoAte = P.trabalho + P.pessoal; const falta = Math.max(0, total - pagoAte);
  return { cartao_id: c, vencimento: v, itens: itens.length, total, pago: pagoAte, falta, porEsfera: I, faltaPor: dividir(falta, I, P), pagosPor: P, pagamentos };
}
// Confere a fatura depois de qualquer mudança: as compras ficam pagas quando os pagamentos cobrem o total.
function acertarFatura(c, v) {
  if (!c || !v) return;
  let f = situacao(c, v); let sobra = f.pago - f.total;
  // pagamento só presumido (quita = 2) encolhe quando o pagamento de verdade aparece
  for (const p of f.pagamentos.filter((x) => x.quita === 2)) {
    if (sobra <= 0) break;
    if (p.valor <= sobra) db.prepare('DELETE FROM lancamentos WHERE id = ?').run(p.id); else db.prepare('UPDATE lancamentos SET valor = valor - ? WHERE id = ?').run(sobra, p.id);
    sobra -= p.valor;
  }
  f = situacao(c, v); const ok = f.total > 0 && f.falta === 0;
  db.prepare("UPDATE lancamentos SET status = ?, pago_em = ? WHERE cartao_id = ? AND vencimento = ? AND status <> 'cancelado'").run(ok ? 'pago' : 'pendente', ok ? f.pagamentos.at(-1).vencimento : '', c, v);
}
function inserirPagamento(c, v, valores, data, quita) {
  const nome = cartao(c).nome;
  for (const e of ESFERAS) if (valores[e] > 0) inserir('lancamentos', { tipo: 'despesa', descricao: `Fatura ${nome}`, categoria: CAT_FATURA, valor: valores[e], vencimento: data, status: 'pago', pago_em: data, esfera: e, fatura_cartao: c, fatura_venc: v, quita });
}
// Fatura antiga que já foi paga fora do sistema: completa o que falta, com a data do vencimento.
function presumirPaga(c, v) { const f = situacao(c, v); if (v < hoje() && f.falta > 0) inserirPagamento(c, v, f.faltaPor, v, 2); acertarFatura(c, v); }
function lerFatura(corpo) {
  const id = Number(corpo.fatura_cartao); if (!id) return null;
  const c = cartao(id); const v = String(corpo.fatura_venc || '');
  if (!ehData(v) || (v !== diaNoMes(v.slice(0, 7), c.vencimento) && !situacao(id, v).itens)) throw falha('Escolha a fatura.');
  return { c: id, v };
}
const primeiraFaturaDesde = (c, data) => { const v = diaNoMes(data.slice(0, 7), c.vencimento); return v >= data ? v : diaNoMes(somarMes(data.slice(0, 7), 1), c.vencimento); };
// Se o saldo já foi acertado à mão depois dessa data, arrumar um lançamento antigo não pode mexer no saldo de hoje.
function mantendoSaldo(datas, fn) {
  const i = iniciais(); const antes = { trabalho: pago('trabalho'), pessoal: pago('pessoal') }; const r = fn(); let mudou = false;
  for (const e of ESFERAS) { const em = (i.em || {})[e]; const dif = pago(e) - antes[e]; if (em && dif && datas.every((d) => d <= em)) { i[e] -= dif; mudou = true; } }
  if (mudou) setConfig('fin_saldos', i);
  return r;
}

// ---------------------------------------------------------------- lançamentos (chamado pelo server.js, já com os campos conferidos)
function criar(d, corpo) {
  d.esfera = d.esfera || 'trabalho';
  if (!(d.valor > 0)) throw falha('Informe um valor maior que zero.');
  if (!ehData(d.vencimento)) throw falha('Informe a data.');
  const fat = lerFatura(corpo);
  if (fat) {
    if (d.tipo !== 'despesa' || d.cartao_id) throw falha('Pagamento de fatura é uma saída, fora do cartão.');
    if (d.vencimento > hoje()) throw falha('Lance o pagamento da fatura no dia em que pagar.');
    return transacao(() => { const id = inserir('lancamentos', { ...d, cartao_id: null, compra: '', categoria: CAT_FATURA, status: 'pago', pago_em: d.vencimento, fatura_cartao: fat.c, fatura_venc: fat.v }); acertarFatura(fat.c, fat.v); return lanc(id); });
  }
  const vezes = Math.min(Math.max(Math.round(Number(corpo.parcelas) || 1), 1), 60);
  if (d.cartao_id) return transacao(() => { const id = inserir('lancamentos', { ...d, status: 'pendente', pago_em: '' }); porNoCartao(id, d.cartao_id, d.compra || d.vencimento, vezes, corpo.quitada); return lanc(id); });
  delete d.cartao_id; delete d.compra;
  if (d.status === 'pago' && !d.pago_em) d.pago_em = hoje();
  return transacao(() => {
    let id0;
    for (let i = 0; i < vezes; i++) {
      const p = { ...d, descricao: vezes > 1 ? `${d.descricao} (${i + 1}/${vezes})` : d.descricao, vencimento: i ? mesesDepois(d.vencimento, i, Number(d.vencimento.slice(8))) : d.vencimento };
      if (i) { p.status = 'pendente'; p.pago_em = ''; }
      if (vezes > 1) p.parcela = i + 1; if (i) p.grupo = id0;
      const id = inserir('lancamentos', p); id0 = id0 || id;
    }
    if (vezes > 1) db.prepare('UPDATE lancamentos SET grupo = ? WHERE id = ?').run(id0, id0);
    return lanc(id0);
  });
}
// Leva um lançamento (novo ou antigo) para a fatura certa e cria as outras parcelas.
function porNoCartao(id, cid, compra, vezes = 1, quitada = false) {
  const l = db.prepare('SELECT * FROM lancamentos WHERE id = ?').get(id); const c = cartao(cid);
  if (l.tipo !== 'despesa') throw falha('No cartão só entram saídas.');
  if (l.par_id) throw falha('Retirada não vai para o cartão.');
  if (!ehData(compra)) throw falha('Informe a data da compra.');
  const primeira = vencimentoFatura(c, compra); const base = Math.floor(l.valor / vezes);
  if (base < 1) throw falha('Valor pequeno demais para tantas parcelas.');
  const { id: _, criado_em: __, ...campos } = l; const vencs = [];
  for (let i = 0; i < vezes; i++) {
    const v = mesesDepois(primeira, i, c.vencimento); vencs.push(v);
    const p = { ...campos, cartao_id: cid, compra, forma: 'Cartão de crédito', status: l.status === 'cancelado' ? 'cancelado' : 'pendente', pago_em: '', fatura_cartao: null, fatura_venc: '', quita: 0,
      valor: i ? base : l.valor - base * (vezes - 1), descricao: vezes > 1 ? `${l.descricao} (${i + 1}/${vezes})` : l.descricao, vencimento: v, grupo: vezes > 1 ? id : null, parcela: vezes > 1 ? i + 1 : 0 };
    if (i) inserir('lancamentos', p); else gravar(id, p);
  }
  for (const v of vencs) if (quitada) presumirPaga(cid, v); else acertarFatura(cid, v);
}
function gravar(id, d) { const k = Object.keys(d); if (k.length) db.prepare(`UPDATE lancamentos SET ${k.map((x) => x + ' = ?').join(', ')} WHERE id = ?`).run(...k.map((x) => d[x]), id); }

// Edita um lançamento. Dá para pôr no cartão, trocar de cartão, tirar dele ou dizer que é pagamento de fatura.
function mudar(id, d, corpo) {
  const l = lanc(id); if (!l) throw falha('Lançamento não encontrado.', 404);
  if (d.valor !== undefined && !(d.valor > 0)) throw falha('Informe um valor maior que zero.');
  if (d.descricao === '') throw falha('Escreva a descrição.');
  for (const k of ['vencimento', 'compra']) if (d[k] !== undefined && (d[k] || k === 'vencimento') && !ehData(d[k])) throw falha('Informe a data.');
  const quer = 'cartao_id' in d ? d.cartao_id || null : l.cartao_id; const compraNova = d.compra; delete d.cartao_id; delete d.compra;
  const fat = 'fatura_cartao' in corpo ? lerFatura(corpo) : l.fatura_cartao ? { c: l.fatura_cartao, v: l.fatura_venc } : null;
  const grupo = l.grupo ? db.prepare('SELECT * FROM lancamentos WHERE grupo = ?').all(l.grupo) : [];
  return transacao(() => {
    // 1. retirada: não troca de lado, e o outro lado acompanha
    if (l.par_id) {
      if (quer || fat) throw falha('Retirada não vai para o cartão.');
      delete d.tipo; delete d.esfera; if (d.status === 'cancelado') throw falha('Para desfazer a retirada, exclua.');
      if (d.status) d.pago_em = d.status === 'pago' ? d.pago_em || l.pago_em || hoje() : '';
      gravar(id, d); const n = lanc(id);
      gravar(l.par_id, { valor: n.valor, vencimento: n.vencimento, status: n.status, pago_em: n.pago_em, descricao: n.descricao });
      return n;
    }
    // 2. pagamento de fatura
    if (fat) {
      if (quer && quer !== l.cartao_id) throw falha('Escolha um dos dois: compra no cartão ou pagamento da fatura.');
      if (l.cartao_id && grupo.length > 1) throw falha('Compra parcelada não pode virar pagamento.');
      if ((d.tipo || l.tipo) !== 'despesa') throw falha('Pagamento de fatura é uma saída.');
      const dia = d.vencimento || l.compra || l.vencimento; if (dia > hoje()) throw falha('Lance o pagamento da fatura no dia em que pagar.');
      if (d.forma === undefined && l.cartao_id) d.forma = '';
      gravar(id, { ...d, vencimento: dia, categoria: CAT_FATURA, status: 'pago', pago_em: dia, cartao_id: null, compra: '', fatura_cartao: fat.c, fatura_venc: fat.v, quita: 0 });
      for (const [c, v] of [[l.cartao_id, l.vencimento], [l.fatura_cartao, l.fatura_venc], [fat.c, fat.v]]) acertarFatura(c, v);
      return lanc(id);
    }
    const eraFatura = l.fatura_cartao ? { fatura_cartao: null, fatura_venc: '', quita: 0, ...(d.categoria === undefined || d.categoria === CAT_FATURA ? { categoria: '' } : {}) } : {};
    // 3. compra no cartão
    if (quer) {
      if ((d.tipo || l.tipo) !== 'despesa') throw falha('No cartão só entram saídas.');
      const compra = compraNova || (l.cartao_id ? l.compra : d.vencimento || l.vencimento); delete d.vencimento; delete d.pago_em; delete d.forma;
      const st = d.status === 'cancelado' || (d.status === undefined && l.status === 'cancelado') ? 'cancelado' : 'pendente';
      if (!l.cartao_id) {
        const vezes = Math.min(Math.max(Math.round(Number(corpo.parcelas) || 1), 1), 60);
        if (vezes > 1 && grupo.length > 1) throw falha('Esse lançamento já é uma parcela.');
        mantendoSaldo([compra], () => {
          gravar(id, { ...d, ...eraFatura, status: st }); porNoCartao(id, quer, compra, vezes, corpo.quitada);
          if (vezes === 1 && l.grupo) gravar(id, { grupo: null, parcela: 0 });
          acertarFatura(l.fatura_cartao, l.fatura_venc);
        });
        return lanc(id);
      }
      gravar(id, { ...d, status: st }); const mexidas = new Set([`${l.cartao_id}|${l.vencimento}`]);
      if (quer !== l.cartao_id || compra !== l.compra) {
        const c = cartao(quer); const primeira = vencimentoFatura(c, compra); // as outras parcelas vão junto
        for (const x of grupo.length ? grupo : [l]) { const v = mesesDepois(primeira, Math.max(0, x.parcela - 1), c.vencimento); mexidas.add(`${x.cartao_id}|${x.vencimento}`); mexidas.add(`${quer}|${v}`); gravar(x.id, { cartao_id: quer, compra, vencimento: v }); }
      }
      for (const m of mexidas) { const [c, v] = m.split('|'); if (corpo.quitada) presumirPaga(Number(c), v); else acertarFatura(Number(c), v); }
      return lanc(id);
    }
    // 4. saiu do cartão, ou lançamento comum
    if (l.cartao_id) {
      if (grupo.length > 1) throw falha('Compra parcelada não sai do cartão. Exclua todas as parcelas e lance de novo.');
      Object.assign(d, { cartao_id: null, compra: '', vencimento: d.vencimento || l.compra || l.vencimento, forma: d.forma === undefined ? '' : d.forma, status: d.status || 'pago' });
    }
    if (d.status === 'pago' && !d.pago_em && (!l.pago_em || l.cartao_id)) d.pago_em = l.cartao_id && d.vencimento <= hoje() ? d.vencimento : hoje();
    if (d.status && d.status !== 'pago') d.pago_em = '';
    const fazer = () => { gravar(id, { ...d, ...eraFatura }); acertarFatura(l.cartao_id, l.vencimento); acertarFatura(l.fatura_cartao, l.fatura_venc); };
    if (l.cartao_id) mantendoSaldo([d.vencimento], fazer); else fazer();
    return lanc(id);
  });
}
function apagar(id, todas = false) {
  const l = lanc(id); if (!l) return;
  const lista = todas && l.grupo ? db.prepare('SELECT * FROM lancamentos WHERE grupo = ?').all(l.grupo) : [l];
  transacao(() => { for (const x of lista) { if (x.par_id) db.prepare('DELETE FROM lancamentos WHERE id = ?').run(x.par_id); db.prepare('DELETE FROM lancamentos WHERE id = ?').run(x.id); }
    for (const x of lista) { acertarFatura(x.cartao_id, x.vencimento); acertarFatura(x.fatura_cartao, x.fatura_venc); } });
}

// ---------------------------------------------------------------- compras antigas no crédito que ficaram sem cartão
const SQL_ANTIGAS = "tipo = 'despesa' AND cartao_id IS NULL AND fatura_cartao IS NULL AND par_id IS NULL";
const contarAntigas = () => db.prepare(`SELECT COUNT(*) n FROM lancamentos WHERE ${SQL_ANTIGAS} AND forma = 'Cartão de crédito' AND status <> 'cancelado'`).get().n;
function antigas() {
  const cs = db.prepare('SELECT * FROM cartoes WHERE ativo = 1 ORDER BY nome').all(); const campos = 'id, descricao, categoria, valor, vencimento, esfera, status';
  const compras = db.prepare(`SELECT ${campos} FROM lancamentos WHERE ${SQL_ANTIGAS} AND forma = 'Cartão de crédito' AND status <> 'cancelado' ORDER BY vencimento, id`).all();
  const pagamentos = db.prepare(`SELECT ${campos} FROM lancamentos WHERE ${SQL_ANTIGAS} AND forma <> 'Cartão de crédito' AND status = 'pago' AND lower(descricao) LIKE '%fatura%' ORDER BY vencimento, id`).all();
  return { cartoes: cs.map((c) => ({ id: c.id, nome: c.nome })), compras: compras.map((l) => ({ ...l, faturas: Object.fromEntries(cs.map((c) => [c.id, vencimentoFatura(c, l.vencimento)])) })),
    pagamentos: pagamentos.map((l) => ({ ...l, faturas: Object.fromEntries(cs.map((c) => [c.id, primeiraFaturaDesde(c, l.vencimento)])) })) };
}
function arrumarAntigas(corpo) {
  const c = cartao(corpo.cartao_id); const ids = (v) => new Set((Array.isArray(v) ? v : []).map(Number)); const qc = ids(corpo.compras); const qp = ids(corpo.pagamentos); const a = antigas();
  const compras = a.compras.filter((l) => qc.has(l.id)); const pagos = a.pagamentos.filter((l) => qp.has(l.id));
  if (!compras.length && !pagos.length) throw falha('Marque pelo menos um lançamento.');
  return transacao(() => mantendoSaldo([...compras, ...pagos].map((l) => l.vencimento), () => {
    const vencs = new Set();
    for (const l of pagos) { const v = primeiraFaturaDesde(c, l.vencimento); vencs.add(v); gravar(l.id, { fatura_cartao: c.id, fatura_venc: v, categoria: CAT_FATURA, quita: 0 }); }
    for (const l of compras) { porNoCartao(l.id, c.id, l.vencimento); vencs.add(vencimentoFatura(c, l.vencimento)); }
    for (const v of vencs) presumirPaga(c.id, v);
    return { compras: compras.length, pagamentos: pagos.length };
  }));
}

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
const FERIADOS = new Set(['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']);
function sextaSanta(ano) { // dois dias antes da Páscoa (calendário gregoriano)
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return new Date(Date.UTC(ano, Math.floor(n / 31) - 1, (n % 31) + 1 - 2)).toISOString().slice(0, 10);
}
// Enésimo dia útil, como na regra do salário: sábado conta, domingo e feriado nacional não. Se cair no sábado, vale o dia útil anterior.
function diaUtil(mes, n) {
  const [a, m] = mes.split('-').map(Number); const santa = sextaSanta(a); let conta = 0; let semana = '';
  for (let d = 1; ; d++) {
    const x = new Date(Date.UTC(a, m - 1, d)); const iso = x.toISOString().slice(0, 10);
    if (x.getUTCDay() === 0 || FERIADOS.has(iso.slice(5)) || iso === santa) continue;
    conta += 1; if (x.getUTCDay() !== 6) semana = iso;
    if (conta >= n) return semana || iso;
  }
}
const diaDaFixa = (f, mes) => (f.regra === 'util' ? diaUtil(mes, f.dia) : diaNoMes(mes, f.dia));
const daFixa = (f, mes, c) => {
  const cobranca = diaDaFixa(f, mes);
  return { tipo: f.tipo, descricao: f.descricao, categoria: f.categoria, valor: f.valor, forma: f.cartao_id ? 'Cartão de crédito' : f.forma, cartao_id: f.cartao_id, cliente_id: f.cliente_id,
    esfera: f.esfera, fixa_id: f.id, compra: f.cartao_id ? cobranca : '', vencimento: c ? vencimentoFatura(c, cobranca) : cobranca, status: 'pendente' };
};
function gerar(f, mes) {
  inserir('fixas_meses', { fixa_id: f.id, mes });
  const d = daFixa(f, mes, f.cartao_id ? cartao(f.cartao_id) : null); const id = inserir('lancamentos', d);
  acertarFatura(d.cartao_id, d.vencimento);
  return id;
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
    valor: Math.round(Number(c.valor)), dia: Math.round(Number(c.dia)), regra: c.regra === 'util' ? 'util' : '', forma: String(c.forma || '').slice(0, 60), cartao_id: Number(c.cartao_id) || null, cliente_id: Number(c.cliente_id) || null,
    inicio: String(c.inicio || mesAtual()), fim: String(c.fim || ''),
  };
  if (!ESFERAS.includes(f.esfera)) throw falha('Escolha pessoal ou trabalho.');
  if (!['receita', 'despesa'].includes(f.tipo)) throw falha('Tipo inválido.');
  if (!f.descricao) throw falha('Escreva a descrição.');
  if (!(f.valor > 0)) throw falha('Informe um valor maior que zero.');
  if (!(f.dia >= 1 && f.dia <= 31)) throw falha('O dia vai de 1 a 31.');
  if (f.regra && f.dia > 15) throw falha('O dia útil vai do 1º ao 15º.');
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
    const refer = antes.cartao_id ? diaDaFixa(antes, m) : null;
    const l = db.prepare(`SELECT id, cartao_id, vencimento FROM lancamentos WHERE fixa_id = ? AND status = 'pendente' AND ${refer ? 'compra = ?' : 'substr(vencimento,1,7) = ?'} ORDER BY id DESC LIMIT 1`).get(id, refer || m);
    if (l) { const d = daFixa(nova, m, c); delete d.status; gravar(l.id, d); acertarFatura(l.cartao_id, l.vencimento); acertarFatura(d.cartao_id, d.vencimento); }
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
  if (db.prepare('SELECT 1 FROM lancamentos WHERE cartao_id = ? OR fatura_cartao = ? LIMIT 1').get(id, id) || db.prepare('SELECT 1 FROM fixas WHERE cartao_id = ? AND ativa = 1').get(id)) db.prepare('UPDATE cartoes SET ativo = 0 WHERE id = ?').run(id);
  else db.prepare('DELETE FROM cartoes WHERE id = ?').run(id);
}
function cartoes() {
  return db.prepare('SELECT * FROM cartoes WHERE ativo = 1 ORDER BY nome').all().map((c) => {
    const faturas = abertas(c.id).map((f) => ({ vencimento: f.vencimento, valor: f.falta, total: f.total, n: f.itens }));
    // compra com data futura (mensalidade que ainda vai ser cobrada) não ocupa o limite
    const depois = db.prepare("SELECT vencimento v, SUM(valor) t FROM lancamentos WHERE cartao_id = ? AND compra > ? AND status = 'pendente' GROUP BY 1").all(c.id, hoje());
    return { ...c, usado: faturas.reduce((s, f) => s + Math.max(0, f.valor - (depois.find((x) => x.v === f.vencimento) || { t: 0 }).t), 0), faturas, aberta: vencimentoFatura(c, hoje()) };
  });
}
const abertas = (cid) => db.prepare("SELECT DISTINCT cartao_id c, vencimento v FROM lancamentos WHERE status = 'pendente' AND cartao_id IS NOT NULL AND (? IS NULL OR cartao_id = ?) ORDER BY vencimento").all(cid || null, cid || null)
  .map((x) => situacao(x.c, x.v)).filter((f) => f.falta > 0);
// Sem valor, paga tudo o que falta. Com valor, é um pagamento parcial ou adiantado.
function pagarFatura({ cartao_id, vencimento, pago: pagar = true, valor, data, esfera }) {
  const c = cartao(cartao_id); const v = String(vencimento || ''); if (!ehData(v)) throw falha('Fatura inválida.');
  return transacao(() => {
    if (!pagar) {
      if (!db.prepare('DELETE FROM lancamentos WHERE fatura_cartao = ? AND fatura_venc = ? AND quita > 0').run(c.id, v).changes) throw falha('Para reabrir, exclua o pagamento dentro da fatura.');
      acertarFatura(c.id, v); return { valor: 0 };
    }
    const f = situacao(c.id, v); if (!f.falta) throw falha(f.itens ? 'Essa fatura já está paga.' : 'Essa fatura não tem compras.');
    const dia = data ? String(data) : hoje(); if (!ehData(dia) || dia > hoje()) throw falha('A data do pagamento vai até hoje.');
    const parte = valor !== undefined; const x = parte ? Math.round(Number(valor)) : f.falta; if (!(x > 0)) throw falha('Informe um valor maior que zero.');
    if (x > f.falta) throw falha(`Só falta R$ ${(f.falta / 100).toFixed(2).replace('.', ',')} nessa fatura.`);
    inserirPagamento(c.id, v, ESFERAS.includes(esfera) ? { trabalho: 0, pessoal: 0, [esfera]: x } : dividir(x, f.porEsfera, f.pagosPor), dia, parte ? 0 : 1);
    acertarFatura(c.id, v); return { valor: x };
  });
}

// ---------------------------------------------------------------- saldos e resumo do mês
const pago = (e) => db.prepare(`SELECT COALESCE(SUM(CASE WHEN tipo='receita' THEN valor ELSE -valor END),0) v FROM lancamentos WHERE status='pago' AND cartao_id IS NULL AND esfera = ?`).get(e).v;
const iniciais = () => ({ trabalho: 0, pessoal: 0, ...getConfig('fin_saldos', {}) });
function saldos() { const i = iniciais(); const s = { trabalho: i.trabalho + pago('trabalho'), pessoal: i.pessoal + pago('pessoal') }; return { ...s, tudo: s.trabalho + s.pessoal }; }
function acertarSaldo({ esfera, valor }) {
  if (!ESFERAS.includes(esfera)) throw falha('Escolha pessoal ou trabalho.');
  valor = Math.round(Number(valor)); if (!Number.isFinite(valor)) throw falha('Valor inválido.');
  setConfig('fin_saldos', { ...iniciais(), [esfera]: valor - pago(esfera), em: { ...(iniciais().em || {}), [esfera]: hoje() } });
}

// Um mês visto pelo dinheiro: o que entra, o que sai do bolso e as faturas que vencem nele.
function doMes(x, esfera) {
  const tudo = esfera === 'tudo'; const daEsfera = (l) => tudo || l.esfera === esfera;
  const prev = previstos(x);
  const lista = [...db.prepare('SELECT t.*, c.nome AS cliente_nome FROM lancamentos t LEFT JOIN clientes c ON c.id = t.cliente_id WHERE substr(t.vencimento,1,7) = ?').all(x), ...prev]
    .filter(daEsfera).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || (a.compra || '').localeCompare(b.compra || '') || (a.id || 1e9) - (b.id || 1e9));
  // olhando tudo junto, a retirada só troca de bolso: não conta como ganho nem gasto
  const conta = (l) => l.status !== 'cancelado' && !(tudo && l.par_id);
  const faturas = [...new Set(lista.filter((l) => l.cartao_id).map((l) => `${l.cartao_id}|${l.vencimento}`))].map((k) => {
    const [c, v] = k.split('|'); const f = situacao(Number(c), v, prev.filter((l) => l.cartao_id === Number(c) && l.vencimento === v));
    const total = tudo ? f.total : f.porEsfera[esfera]; const falta = tudo ? f.falta : f.faltaPor[esfera];
    return { cartao_id: f.cartao_id, nome: cartao(c).nome, vencimento: v, reais: f.itens, total, falta, pago: total - falta, dividida: f.porEsfera.trabalho > 0 && f.porEsfera.pessoal > 0, pagamentos: f.pagamentos.filter(daEsfera) };
  });
  const soma = (f) => lista.filter((l) => conta(l) && !l.cartao_id && f(l)).reduce((s, l) => s + l.valor, 0);
  return { lista, faturas, conta, entra: soma((l) => l.tipo === 'receita'), entrou: soma((l) => l.tipo === 'receita' && l.status === 'pago'),
    saiu: soma((l) => l.tipo === 'despesa' && l.status === 'pago'), sai: soma((l) => l.tipo === 'despesa') + faturas.reduce((s, f) => s + f.falta, 0) };
}
function mes(m, esfera) {
  garantir();
  const { lista, faturas, conta, ...totais } = doMes(m, esfera);
  const cat = new Map(); lista.filter((l) => conta(l) && l.tipo === 'despesa' && !l.fatura_cartao).forEach((l) => { const k = l.categoria || 'Sem categoria'; cat.set(k, (cat.get(k) || 0) + l.valor); });
  const futuro = [1, 2, 3, 4, 5, 6].map((n) => { const x = somarMes(m, n); const { entra, sai } = doMes(x, esfera); return { mes: x, entra, sai }; });
  return {
    mes: m, esfera, hoje: hoje(), lista, faturas, ...totais,
    categorias: [...cat].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor), futuro, saldos: saldos(), cartoes: cartoes(), antigas: contarAntigas(),
    usadas: db.prepare("SELECT esfera, tipo, categoria, COUNT(*) n FROM lancamentos WHERE categoria <> '' AND fatura_cartao IS NULL GROUP BY 1,2,3 ORDER BY n DESC LIMIT 60").all(),
  };
}
// Números da tela inicial, com as mesmas regras do Financeiro.
function inicio(m) {
  const r = mes(m, 'tudo'); const caixa = 'cartao_id IS NULL AND par_id IS NULL';
  const soma = (t, st, x) => db.prepare(`SELECT COALESCE(SUM(valor),0) v FROM lancamentos WHERE ${caixa} AND tipo = ? AND status = ?${x ? ' AND substr(vencimento,1,7) = ?' : ''}`).get(...[t, st, x].filter(Boolean)).v;
  const fat = abertas();
  const pend = db.prepare(`SELECT t.id, t.tipo, t.descricao, t.valor, t.vencimento, c.nome cliente_nome FROM lancamentos t LEFT JOIN clientes c ON c.id = t.cliente_id
    WHERE t.status = 'pendente' AND t.cartao_id IS NULL AND (t.par_id IS NULL OR t.tipo = 'despesa') ORDER BY t.vencimento, t.id LIMIT 12`).all();
  return {
    receitasMes: r.entrou, despesasMes: r.saiu, previstoReceitaMes: r.entra, previstoDespesaMes: r.sai, saldos: r.saldos, saldo: r.saldos.tudo,
    aReceber: soma('receita', 'pendente'), aPagar: soma('despesa', 'pendente') + fat.reduce((s, f) => s + f.falta, 0),
    serie: Array.from({ length: 12 }, (_, i) => { const x = somarMes(m, i - 11); return { mes: x, receitas: soma('receita', 'pago', x), despesas: soma('despesa', 'pago', x) }; }),
    categorias: r.categorias.slice(0, 6).map((c) => ({ categoria: c.nome, v: c.valor })),
    proximos: [...pend, ...fat.map((f) => ({ fatura: true, tipo: 'despesa', cartao_id: f.cartao_id, descricao: `Fatura ${cartao(f.cartao_id).nome}`, valor: f.falta, vencimento: f.vencimento }))].sort((a, b) => a.vencimento.localeCompare(b.vencimento)).slice(0, 8),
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
  if (oque === 'antigas') { if (m === 'GET') return ok(antigas()); if (m === 'POST') return ok(arrumarAntigas(await lerCorpo(req))); }
  if (m === 'POST' && oque === 'saldo') { acertarSaldo(await lerCorpo(req)); return ok(saldos()); }
  throw falha('Rota não encontrada.', 404);
}

// Faturas marcadas como pagas antes de existir o registro do pagamento: cria o pagamento que faltava.
transacao(() => { for (const f of db.prepare(`SELECT cartao_id c, vencimento v, MAX(pago_em) dia FROM lancamentos t WHERE status = 'pago' AND cartao_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM lancamentos p WHERE p.fatura_cartao = t.cartao_id AND p.fatura_venc = t.vencimento) GROUP BY 1, 2`).all()) {
  const s = situacao(f.c, f.v); inserirPagamento(f.c, f.v, s.faltaPor, f.dia || f.v, 1); acertarFatura(f.c, f.v); } });

const copia = () => ({ cartoes: db.prepare('SELECT * FROM cartoes').all(), fixas: db.prepare('SELECT * FROM fixas').all(), fixas_meses: db.prepare('SELECT * FROM fixas_meses').all(), fin_saldos: iniciais() });

module.exports = { rotas, criar, mudar, apagar, inicio, garantir, copia, diaUtil, vencimentoFatura, ESFERAS };
