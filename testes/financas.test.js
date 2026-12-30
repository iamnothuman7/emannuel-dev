'use strict';
// Regras do financeiro, em banco vazio e temporário. Rodar: npm test
process.env.TZ = 'America/Fortaleza';
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const { test, beforeEach } = require('node:test'); const assert = require('node:assert/strict');
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'em-teste-')); process.env.EM_DATA_DIR = pasta;
// relógio parado em 30/12/2026
const AGORA = new Date('2026-12-30T12:00:00-03:00').getTime(); const D = Date; global.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(AGORA); } static now() { return AGORA; } };
const { db } = require('../lib/db'); const F = require('../lib/financas');
process.on('exit', () => { try { db.close(); fs.rmSync(pasta, { recursive: true, force: true }); } catch { /* pasta temporária */ } });

const rota = async (m, caminho, corpo) => { const [p, q] = caminho.split('?'); let r; await F.rotas({ method: m }, {}, new URL('http://x/?' + (q || '')), p.split('/'), { json: (_, __, d) => { r = d; }, lerCorpo: async () => corpo || {} }); return r; };
const mes = (m, e = 'tudo') => rota('GET', `mes?mes=${m}&esfera=${e}`);
const novo = (d, c = {}) => F.criar({ tipo: 'despesa', esfera: 'pessoal', descricao: 'Compra', valor: 10000, vencimento: '2026-12-10', status: 'pago', pago_em: d.vencimento || '2026-12-10', forma: 'PIX', ...d }, c);
const antiga = (d) => novo({ forma: 'Cartão de crédito', ...d });
const todos = () => db.prepare('SELECT * FROM lancamentos ORDER BY id').all(); const um = (id) => db.prepare('SELECT * FROM lancamentos WHERE id = ?').get(id);
beforeEach(async () => { db.exec("DELETE FROM lancamentos; DELETE FROM fixas; DELETE FROM cartoes; DELETE FROM config; DELETE FROM sqlite_sequence"); await rota('POST', 'cartoes', { nome: 'Azul', fechamento: 2, vencimento: 9, limite: 50000 }); });

test('data da fatura respeita o fechamento e a virada do ano', () => {
  const c = { fechamento: 2, vencimento: 9 };
  assert.equal(F.vencimentoFatura(c, '2026-12-01'), '2026-12-09'); assert.equal(F.vencimentoFatura(c, '2026-12-02'), '2027-01-09'); assert.equal(F.vencimentoFatura(c, '2026-12-27'), '2027-01-09');
  assert.equal(F.vencimentoFatura({ fechamento: 28, vencimento: 5 }, '2026-12-28'), '2027-02-05'); assert.equal(F.vencimentoFatura({ fechamento: 31, vencimento: 10 }, '2027-02-28'), '2027-04-10');
});
test('conta antiga vai para o cartão e o gasto deixa de sair duas vezes', async () => {
  const a = antiga({ valor: 10000 }); novo({ valor: 4000, descricao: 'Pagamento parcial fatura', vencimento: '2026-12-16' });
  assert.equal((await mes('2026-12')).saldos.tudo, -14000);
  F.mudar(a.id, { cartao_id: 1, compra: '2026-12-10' }, {}); const l = um(a.id);
  assert.deepEqual([l.vencimento, l.status, l.compra, l.forma], ['2027-01-09', 'pendente', '2026-12-10', 'Cartão de crédito']);
  F.mudar(a.id + 1, { categoria: '' }, { fatura_cartao: 1, fatura_venc: '2027-01-09' });
  const d = await mes('2026-12'); const j = await mes('2027-01');
  assert.equal(d.saldos.tudo, -4000); assert.equal(d.saiu, 4000); assert.equal(d.sai, 4000); assert.equal(j.sai, 6000); assert.equal(j.saiu, 0);
  assert.deepEqual([j.faturas[0].total, j.faturas[0].pago, j.faturas[0].falta], [10000, 4000, 6000]); assert.equal(j.cartoes[0].usado, 6000);
  await rota('POST', 'fatura', { cartao_id: 1, vencimento: '2027-01-09' });
  assert.equal(um(a.id).status, 'pago'); assert.equal((await mes('2026-12')).saldos.tudo, -10000); assert.equal((await mes('2027-01')).sai, 0); assert.equal((await rota('GET', 'cartoes'))[0].usado, 0);
  await rota('POST', 'fatura', { cartao_id: 1, vencimento: '2027-01-09', pago: false }); assert.equal(um(a.id).status, 'pendente'); assert.equal((await mes('2026-12')).saldos.tudo, -4000);
});
test('conta antiga parcelada cria as outras parcelas, e exclui todas juntas', () => {
  const a = antiga({ valor: 10000, descricao: 'Tênis' }); F.mudar(a.id, { cartao_id: 1, compra: '2026-12-10' }, { parcelas: '3' }); const t = todos();
  assert.deepEqual(t.map((x) => x.valor), [3334, 3333, 3333]); assert.deepEqual(t.map((x) => x.vencimento), ['2027-01-09', '2027-02-09', '2027-03-09']); assert.equal(t[2].descricao, 'Tênis (3/3)');
  F.mudar(t[1].id, { cartao_id: 1, compra: '2026-12-01' }, {}); assert.deepEqual(todos().map((x) => x.vencimento), ['2026-12-09', '2027-01-09', '2027-02-09']);
  assert.throws(() => F.mudar(t[1].id, { cartao_id: null, forma: 'PIX' }, {}), /parcelada/); F.apagar(t[1].id, true); assert.equal(todos().length, 0);
});
test('fatura que já venceu: dá para dizer que já foi paga, e o saldo não muda', async () => {
  const a = antiga({ valor: 5000, vencimento: '2026-11-08' }); F.mudar(a.id, { cartao_id: 1, compra: '2026-11-08' }, { quitada: true });
  assert.equal(um(a.id).status, 'pago'); assert.equal((await mes('2026-12')).saldos.tudo, -5000);
  // o pagamento de verdade aparece depois: o presumido some
  const p = novo({ valor: 40000, vencimento: '2026-12-03' }); F.mudar(p.id, {}, { fatura_cartao: 1, fatura_venc: '2026-12-09' });
  assert.equal(todos().length, 2); assert.equal((await mes('2026-12')).saldos.tudo, -40000); assert.equal(um(a.id).status, 'pago');
});
test('tira do cartão, troca de cartão e trata estorno', async () => {
  await rota('POST', 'cartoes', { nome: 'Outro', fechamento: 20, vencimento: 28 }); const a = antiga({});
  F.mudar(a.id, { cartao_id: 1 }, {}); F.mudar(a.id, { cartao_id: 2 }, {}); assert.equal(um(a.id).vencimento, '2026-12-28'); assert.equal((await rota('GET', 'cartoes'))[0].usado, 0);
  F.mudar(a.id, { status: 'cancelado' }, {}); assert.equal((await mes('2026-12')).sai, 0); F.mudar(a.id, { status: 'pendente' }, {}); assert.equal((await mes('2026-12')).sai, 10000);
  F.mudar(a.id, { cartao_id: null, forma: 'PIX', vencimento: '2026-12-10', status: 'pago' }, {}); const l = um(a.id); assert.deepEqual([l.cartao_id, l.compra, l.vencimento, l.status, l.pago_em], [null, '', '2026-12-10', 'pago', '2026-12-10']);
});
test('fatura com pessoal e trabalho divide o pagamento, e os lados fecham com o total', async () => {
  novo({ valor: 3333, esfera: 'trabalho', cartao_id: 1, compra: '2026-12-10' }); novo({ valor: 6668, cartao_id: 1, compra: '2026-12-11' });
  await rota('POST', 'fatura', { cartao_id: 1, vencimento: '2027-01-09', valor: 1001, data: '2026-12-20' });
  for (const m of ['2026-12', '2027-01']) { const [t, p, w] = [await mes(m), await mes(m, 'pessoal'), await mes(m, 'trabalho')]; assert.equal(p.sai + w.sai, t.sai); assert.equal(p.saiu + w.saiu, t.saiu); }
  await assert.rejects(rota('POST', 'fatura', { cartao_id: 1, vencimento: '2027-01-09', valor: 9999 }), /Só falta/);
  await rota('POST', 'fatura', { cartao_id: 1, vencimento: '2027-01-09' }); const s = (await mes('2027-01')).saldos; assert.deepEqual([s.trabalho, s.pessoal, s.tudo], [-3333, -6668, -10001]);
  await assert.rejects(rota('POST', 'fatura', { cartao_id: 1, vencimento: '2027-01-09' }), /já está paga/);
  // compra nova reabre só a diferença
  novo({ valor: 500, cartao_id: 1, compra: '2026-12-29' }); assert.equal((await mes('2027-01')).sai, 500);
});
test('arrumar antigas de uma vez, sem mexer no saldo já acertado', async () => {
  const ids = [antiga({ valor: 4000, vencimento: '2026-11-08' }), antiga({ valor: 7000, vencimento: '2026-12-20' })].map((x) => x.id);
  novo({ valor: 45000, vencimento: '2026-12-03', descricao: 'Pagamento Fatura Total' }); novo({ valor: 3000, vencimento: '2026-12-25', descricao: 'Pagamento Parcial Fatura' }); novo({ valor: 1000, descricao: 'Mercado' });
  const a = await rota('GET', 'antigas'); assert.deepEqual([a.compras.length, a.pagamentos.length], [2, 2]); assert.deepEqual(a.pagamentos.map((p) => p.faturas[1]), ['2026-12-09', '2027-01-09']);
  await rota('POST', 'saldo', { esfera: 'pessoal', valor: 12345 });
  await rota('POST', 'antigas', { cartao_id: 1, compras: ids, pagamentos: a.pagamentos.map((p) => p.id) }); const m = await mes('2027-01');
  assert.equal(m.saldos.pessoal, 12345); assert.equal(m.antigas, 0); assert.equal(m.faturas[0].falta, 4000); assert.equal(um(ids[0]).status, 'pago'); assert.equal(todos().length, 5);
});
test('conta fixa no cartão, retirada e parcelas comuns', async () => {
  await rota('POST', 'fixas', { esfera: 'pessoal', tipo: 'despesa', descricao: 'Streaming', valor: 3000, dia: 15, cartao_id: 1, inicio: '2026-12' });
  assert.equal((await mes('2027-01')).faturas[0].falta, 3000); assert.equal((await mes('2027-02')).sai, 3000);
  await rota('PUT', 'fixas/1', { esfera: 'pessoal', tipo: 'despesa', descricao: 'Streaming', valor: 3500, dia: 1, cartao_id: 1 }); assert.equal((await mes('2026-12')).sai, 3500);
  const r = await rota('POST', 'retirada', { valor: 1000, data: '2026-12-30' }); let m = await mes('2026-12'); assert.equal(m.saldos.tudo, 0); assert.deepEqual([m.saldos.trabalho, m.saldos.pessoal], [-1000, 1000]);
  F.mudar(r.id, { valor: 2000, vencimento: '2026-12-30' }, {}); m = await mes('2026-12'); assert.equal(m.saldos.pessoal, 2000); assert.throws(() => F.mudar(r.id, { cartao_id: 1 }, {})); F.apagar(r.id); assert.equal((await mes('2026-12')).saldos.trabalho, 0);
  novo({ valor: 100, vencimento: '2026-12-31', status: 'pendente', pago_em: '' }, { parcelas: 3 }); assert.deepEqual(todos().slice(-3).map((x) => x.vencimento), ['2026-12-31', '2027-01-31', '2027-02-28']);
});
test('quinto dia útil pula domingo e feriado, e conta sábado', async () => {
  const e = { '2026-12': '2026-12-04', '2027-01': '2027-01-07', '2027-02': '2027-02-05', '2027-03': '2027-03-05', '2027-04': '2027-04-06', '2027-05': '2027-05-07', '2027-08': '2027-08-06', '2027-09': '2027-09-06', '2027-11': '2027-11-05' };
  for (const [m, d] of Object.entries(e)) assert.equal(F.diaUtil(m, 5), d);
  assert.equal(F.diaUtil('2026-04', 2), '2026-04-02'); // Sexta-feira Santa em 03/04/2026
  await rota('POST', 'fixas', { esfera: 'pessoal', tipo: 'receita', descricao: 'Salário', valor: 1000, dia: 5, regra: 'util', inicio: '2027-02' });
  assert.equal((await mes('2027-04')).lista[0].vencimento, '2027-04-06'); assert.equal((await mes('2027-01')).lista.length, 0);
  await rota('PUT', 'fixas/1', { esfera: 'pessoal', tipo: 'receita', descricao: 'Salário', valor: 1000, dia: 10 }); assert.equal((await mes('2027-04')).lista[0].vencimento, '2027-04-10');
  await assert.rejects(rota('PUT', 'fixas/1', { esfera: 'pessoal', tipo: 'receita', descricao: 'Salário', valor: 1000, dia: 20, regra: 'util' }), /15/);
});
test('limite usado conta parcela futura, mas não mensalidade que ainda não foi cobrada', async () => {
  novo({ valor: 9000, cartao_id: 1, compra: '2026-12-10' }, { parcelas: 3 }); novo({ valor: 6000, cartao_id: 1, compra: '2027-01-14' }); const [c] = await rota('GET', 'cartoes');
  assert.equal(c.usado, 9000); assert.deepEqual(c.faturas.map((f) => f.valor), [3000, 9000, 3000]);
});
test('entradas inválidas são recusadas', () => {
  const a = antiga({}); for (const [d, c] of [[{ valor: 0 }, {}], [{ vencimento: '2026-02-30' }, {}], [{ cartao_id: 99 }, {}], [{ cartao_id: 1, tipo: 'receita' }, {}], [{}, { fatura_cartao: 1, fatura_venc: '2027-01-10' }], [{ vencimento: '2027-01-05' }, { fatura_cartao: 1, fatura_venc: '2027-01-09' }]]) assert.throws(() => F.mudar(a.id, { ...d }, c));
  assert.equal(um(a.id).cartao_id, null); assert.equal(um(a.id).status, 'pago');
});
