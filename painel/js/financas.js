'use strict';
/* Finanças: mês, contas fixas e cartões, com pessoal e trabalho separados. */
const Financas = (() => {
  const { api, esc, moeda, centavos, valorCampo, hojeISO, data, icone, aviso, dialogo, confirmar } = U;
  const $ = (s, r = document) => r.querySelector(s); const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const CAT = {
    pessoal: { despesa: ['Moradia', 'Mercado', 'Comer fora', 'Contas da casa', 'Transporte', 'Saúde', 'Assinaturas', 'Lazer', 'Roupas', 'Educação', 'Família', 'Presentes', 'Dívidas', 'Outros gastos'], receita: ['Venda', 'Presente', 'Reembolso', 'Rendimento', 'Outras entradas'] },
    trabalho: { receita: ['Sites', 'Sistemas', 'Manutenção mensal', 'Comunicação', 'Agentes de IA', 'Consultoria', 'Outras receitas'], despesa: ['Servidores e hospedagem', 'Domínios', 'Softwares e assinaturas', 'Equipamentos', 'Impostos e taxas', 'Marketing', 'Educação', 'Transporte', 'Alimentação', 'Outras despesas'] },
  };
  const FORMAS = ['PIX', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Transferência'];
  const NOMES = { pessoal: 'Pessoal', trabalho: 'Trabalho', tudo: 'Tudo' };
  const SUGESTOES = ['Aluguel', 'Internet', 'Energia', 'Água', 'Celular', 'Academia', 'Streaming'];
  let app; let est = { mes: hojeISO().slice(0, 7), esfera: 'tudo', filtro: 'todos', abertas: new Set() }; let usadas = []; let cartoes = [];
  try { const g = localStorage.getItem('fin-esfera'); if (NOMES[g]) est.esfera = g; } catch { /* navegador sem armazenamento */ }

  const campo = (rotulo, html, extra = '') => `<label class="campo ${extra}"><span>${rotulo}</span>${html}</label>`;
  const op = (lista, atual, vazio) => `${vazio === undefined ? '' : `<option value="">${vazio}</option>`}${lista.map(([v, r]) => `<option value="${esc(v)}" ${String(v) === String(atual ?? '') ? 'selected' : ''}>${esc(r)}</option>`).join('')}`;
  const segmento = (nome, itens, atual, rotulo) => `<div class="segmento ${itens.length > 2 ? 'segmento--3' : ''}" role="radiogroup" aria-label="${rotulo}">${itens.map(([v, r]) => `<label><input type="radio" name="${nome}" value="${v}" ${v === atual ? 'checked' : ''}><span>${r}</span></label>`).join('')}</div>`;
  // mesma conta do servidor: compra no dia do fechamento já entra na próxima fatura
  const noDia = (ym, dia) => { const [a, m] = ym.split('-').map(Number); return `${ym}-${String(Math.min(dia, new Date(Date.UTC(a, m, 0)).getUTCDate())).padStart(2, '0')}`; };
  const faturaDe = (c, dia) => { let m = dia.slice(0, 7); if (dia >= noDia(m, c.fechamento)) m = U.somarMes(m, 1); return noDia(c.vencimento > c.fechamento ? m : U.somarMes(m, 1), c.vencimento); };
  const proximaFatura = (c, dia) => { const v = noDia(dia.slice(0, 7), c.vencimento); return v >= dia ? v : noDia(U.somarMes(dia.slice(0, 7), 1), c.vencimento); };
  const opFormas = (v) => `${op(FORMAS.map((f) => [f, f === 'Cartão de crédito' && cartoes.length ? 'Crédito, sem escolher o cartão' : f]), v.cartao_id ? '' : v.forma, 'Não informar')}${cartoes.length ? `<optgroup label="Meus cartões">${op(cartoes.map((c) => [`cartao:${c.id}`, c.nome]), v.cartao_id ? `cartao:${v.cartao_id}` : '')}</optgroup>` : ''}`;
  const lerForma = (c) => { const k = String(c.forma || '').match(/^cartao:(\d+)$/); c.cartao_id = k ? Number(k[1]) : null; if (k) c.forma = 'Cartão de crédito'; };
  const listaCategorias = (esfera, tipo) => { const u = usadas.filter((x) => x.esfera === esfera && x.tipo === tipo && x.categoria !== 'Retirada').map((x) => x.categoria); return [...new Set([...u, ...CAT[esfera][tipo]])]; };
  const erroSe = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { if (!(e instanceof app.Cancelado)) aviso(e.message, 'erro'); return false; } };

  // ---------------------------------------------------------------- lançar e editar
  async function excluir(l) {
    if (l.grupo) {
      const fd = await dialogo({ titulo: 'Excluir lançamento', confirmar: 'Excluir', perigo: true, corpo: `<p class="dialogo__texto">“${esc(l.descricao)}” (${moeda(l.valor)}) faz parte de uma compra parcelada ou repetida.</p>${segmento('todas', [['0', 'Só esta'], ['1', 'Todas as parcelas']], '0', 'O que excluir')}` });
      if (!fd) return false;
      await api(`lancamentos/${l.id}?todas=${fd.get('todas')}`, { method: 'DELETE' }); aviso(fd.get('todas') === '1' ? 'Parcelas excluídas.' : 'Parcela excluída.'); return true;
    }
    const txt = l.par_id ? 'Some do Trabalho e do Pessoal.' : l.fatura_cartao ? 'A fatura volta a dever esse valor.' : l.fixa_id ? 'Só este mês. A conta fixa continua nos próximos.' : 'Isso não pode ser desfeito.';
    if (!(await confirmar('Excluir lançamento', `Excluir “${l.descricao}” (${moeda(l.valor)})? ${txt}`))) return false;
    await api('lancamentos/' + l.id, { method: 'DELETE' }); aviso('Lançamento excluído.'); return true;
  }
  async function form(l = null, padrao = {}) {
    const novo = !l; let apagar = false;
    if (!padrao.reaberto) cartoes = await api('financas/cartoes');
    const v = { tipo: 'despesa', esfera: est.esfera === 'tudo' ? 'pessoal' : est.esfera, vencimento: hojeISO(), ...(l || {}), ...(l && l.compra ? { vencimento: l.compra } : {}), ...padrao };
    const par = Boolean(l && l.par_id); const eraCartao = Boolean(l && l.cartao_id); const podeFatura = !par && cartoes.length > 0 && !(l && l.grupo && eraCartao);
    const fd = await dialogo({
      titulo: novo ? 'Lançar' : l.fatura_cartao ? 'Editar pagamento de fatura' : 'Editar lançamento', confirmar: novo ? 'Lançar' : 'Salvar',
      corpo: `
        ${novo ? segmento('tipo', [['despesa', 'Saída'], ['receita', 'Entrada'], ['retirada', 'Retirada']], v.tipo, 'Tipo') : par ? '' : segmento('tipo', [['despesa', 'Saída'], ['receita', 'Entrada']], v.tipo, 'Tipo')}
        <p class="dica" data-so="retirada" hidden>O que você tira do trabalho para a sua vida pessoal. Aparece como saída no Trabalho e entrada no Pessoal.</p>
        ${campo(`<span data-rotulo-valor>Valor (R$)</span>`, `<input class="fin-valor" name="valor" inputmode="decimal" autocomplete="off" required value="${v.valor ? valorCampo(v.valor) : ''}" placeholder="0,00">`)}
        <div class="fin-bloco" data-so="comum">
          ${par ? '' : segmento('esfera', [['pessoal', 'Pessoal'], ['trabalho', 'Trabalho']], v.esfera, 'De quem é')}
          ${par ? '' : campo('Descrição', `<input name="descricao" maxlength="200" autocomplete="off" value="${esc(v.descricao || '')}">`)}
          ${par ? '' : `<div data-so="gasto">${campo('Categoria', `<input name="categoria" maxlength="80" autocomplete="off" value="${esc(v.fatura_cartao ? '' : v.categoria || '')}">`)}<div class="fin-cats" role="group" aria-label="Categorias"></div></div>`}
        </div>
        <div class="linha-campos">
          ${campo('<span data-rotulo-data>Data</span>', `<input type="date" name="vencimento" required value="${esc(v.vencimento)}">`)}
          ${par ? '' : `<div data-so="comum">${campo('Forma de pagamento', `<select name="forma">${opFormas(v)}</select>`)}</div>`}
        </div>
        <p class="dica fin-aviso" data-so="semcartao" hidden>Escolha qual cartão na lista acima. Aí a compra entra na fatura certa.</p>
        <div class="fin-bloco" data-so="cartao" hidden>
          <p class="fin-destino"></p>
          ${eraCartao ? '' : campo('Em quantas vezes?', `<input type="number" inputmode="numeric" name="vezes" min="1" max="60" value="${esc(v.vezes || 1)}">`, 'campo--curto')}
          <label class="fin-pago" data-so="vencida"><input type="checkbox" name="quitada" ${v.quitada === false || eraCartao ? '' : 'checked'}><span>Essa fatura já foi paga</span></label>
          ${novo ? '' : `<label class="fin-pago"><input type="checkbox" name="estorno" ${v.status === 'cancelado' ? 'checked' : ''}><span>Compra cancelada ou estornada</span></label>`}
        </div>
        ${podeFatura ? `<div class="fin-bloco" data-so="podefatura"><label class="fin-pago"><input type="checkbox" name="ehfatura" ${v.fatura_cartao ? 'checked' : ''}><span>É pagamento de fatura de cartão</span></label>
          <div data-so="fatura" hidden>${campo('Qual fatura?', '<select name="fatura"></select>')}<p class="dica">Vale para pagamento total, parcial ou adiantado. As compras já contam como gasto, então este valor só abate da fatura.</p></div></div>` : ''}
        ${novo ? `<label class="fin-pago" data-so="avista"><input type="checkbox" name="pago" ${v.pago === false ? '' : 'checked'}><span></span></label>`
        : `<div data-so="avista">${campo('Situação', `<select name="status">${op([['pendente', 'Pendente'], ['pago', 'Pago'], ...(par ? [] : [['cancelado', 'Cancelado']])], eraCartao ? 'pago' : v.status)}</select>`)}</div>`}
        ${par ? '' : `<details class="fin-mais" data-so="comum" ${v.cliente_id || v.projeto_id || v.observacoes ? 'open' : ''}><summary>Mais opções</summary><div>
          ${novo ? `<div data-so="avista">${campo('Repetir por quantos meses?', `<input type="number" inputmode="numeric" name="parcelas" min="1" max="60" value="${esc(v.parcelas || 1)}">`, 'campo--curto')}<p class="dica">Repete o mesmo valor. Para algo sem data para acabar, use Contas fixas.</p></div>` : ''}
          <div class="linha-campos">${campo('Cliente', `<select name="cliente_id">${op(app.estado.clientes.map((c) => [c.id, c.nome]), v.cliente_id, 'Nenhum')}</select>`)}${campo('Projeto', `<select name="projeto_id">${op(app.estado.projetos.map((c) => [c.id, c.nome]), v.projeto_id, 'Nenhum')}</select>`)}</div>
          ${campo('Observações', `<textarea name="observacoes" rows="2" maxlength="5000">${esc(v.observacoes || '')}</textarea>`)}</div></details>`}
        ${novo ? '' : `<button type="button" class="btn--perigo-texto fin-apagar">${icone('trash')}Excluir lançamento</button>`}`,
      aoAbrir: (d) => {
        const val = (n) => ($(`[name=${n}]:checked`, d) || $(`select[name=${n}], input[name=${n}]:not([type=radio]):not([type=checkbox])`, d) || {}).value;
        const cx = $('[name=pago]', d); let mexeu = v.pago !== undefined; if (cx) cx.addEventListener('change', () => { mexeu = true; });
        const caixaFat = $('[name=ehfatura]', d); const selFat = $('[name=fatura]', d); let escolhida = v.fatura_cartao ? `${v.fatura_cartao}|${v.fatura_venc}` : '';
        if (selFat) selFat.addEventListener('change', () => { escolhida = selFat.value; });
        const pinta = () => {
          const tipo = val('tipo') || v.tipo; const ret = tipo === 'retirada'; const dia = val('vencimento') || hojeISO();
          const forma = $('[name=forma]', d); const ehFat = Boolean(caixaFat && caixaFat.checked && tipo === 'despesa');
          $$('optgroup', d).forEach((o) => { o.hidden = o.disabled = tipo !== 'despesa' || ehFat; });
          if (forma && (tipo !== 'despesa' || ehFat) && /^cartao:/.test(forma.value)) forma.value = '';
          const c = tipo === 'despesa' && forma && /^cartao:/.test(forma.value) ? cartoes.find((x) => `cartao:${x.id}` === forma.value) : null;
          const venc = c ? faturaDe(c, dia) : ''; const vencida = Boolean(c && venc < hojeISO());
          const mostra = { retirada: ret, comum: !ret, gasto: !ehFat, cartao: Boolean(c), vencida, avista: !c && !ehFat, podefatura: tipo === 'despesa' && !c, fatura: ehFat, semcartao: Boolean(forma && forma.value === 'Cartão de crédito' && cartoes.length && !ehFat && tipo === 'despesa') };
          $$('[data-so]', d).forEach((e) => { e.hidden = !mostra[e.dataset.so]; });
          const desc = $('[name=descricao]', d); if (desc) desc.required = !ret;
          $('[data-rotulo-data]', d).textContent = c ? 'Data da compra' : ehFat ? 'Pago em' : 'Data';
          const vezes = Number((($('[name=vezes]', d)) || {}).value) || 1;
          $('[data-rotulo-valor]', d).textContent = c && vezes > 1 ? 'Valor total da compra (R$)' : 'Valor (R$)';
          if (c) $('.fin-destino', d).innerHTML = vezes > 1 ? `A primeira parcela entra na fatura de <b>${data(venc)}</b> e as outras nas seguintes.` : `Entra na fatura de <b>${data(venc)}</b>${vencida ? ', que já venceu' : ''}.`;
          if (selFat && ehFat) {
            const ops = cartoes.flatMap((k) => [-1, 0, 1, 2].map((n) => noDia(U.somarMes(proximaFatura(k, dia).slice(0, 7), n), k.vencimento)).map((x) => [`${k.id}|${x}`, `${k.nome}, vence em ${data(x)}`]));
            if (escolhida && !ops.some(([k]) => k === escolhida)) { const [k, x] = escolhida.split('|'); ops.unshift([escolhida, `${(cartoes.find((y) => String(y.id) === k) || { nome: 'Cartão removido' }).nome}, vence em ${data(x)}`]); }
            selFat.innerHTML = op(ops, escolhida || `${cartoes[0].id}|${proximaFatura(cartoes[0], dia)}`);
          }
          if (cx) { if (!mexeu) cx.checked = dia <= hojeISO(); $('[name=pago] + span', d).textContent = tipo === 'receita' ? 'Já recebi' : ret ? 'Já transferi' : 'Já paguei'; }
          const cats = $('.fin-cats', d);
          if (cats && !ret) { const at = val('categoria'); cats.innerHTML = listaCategorias(val('esfera') || v.esfera, tipo).slice(0, 14).map((k) => `<button type="button" data-cat="${esc(k)}" aria-pressed="${k === at}">${esc(k)}</button>`).join(''); }
        };
        d.querySelector('.dialogo__corpo').onchange = pinta;
        const cats = $('.fin-cats', d); if (cats) cats.onclick = (e) => { const b = e.target.closest('[data-cat]'); if (b) { $('[name=categoria]', d).value = b.dataset.cat; pinta(); } };
        const ap = $('.fin-apagar', d); if (ap) ap.onclick = () => { apagar = true; d.close('cancelar'); };
        pinta();
      },
    });
    if (apagar) return excluir(l);
    if (!fd) return false;
    const c = Object.fromEntries(fd); c.valor = centavos(c.valor); for (const k of ['pago', 'quitada', 'estorno', 'ehfatura']) c[k] = fd.has(k);
    const corpo = { ...c }; if (!par) lerForma(corpo);
    if (!par && corpo.tipo !== 'despesa') { corpo.cartao_id = null; corpo.ehfatura = false; }
    if (corpo.cartao_id) corpo.ehfatura = false;
    if (!par && c.tipo !== 'retirada') { const [k, x] = corpo.ehfatura ? c.fatura.split('|') : [null, '']; corpo.fatura_cartao = k ? Number(k) : null; corpo.fatura_venc = x; }
    const deNovo = (m) => { aviso(m, 'erro'); return form(l, { ...corpo, status: c.estorno && corpo.cartao_id ? 'cancelado' : c.status || v.status, vencimento: c.vencimento, reaberto: true }); };
    if (!(c.valor > 0)) return deNovo('Informe um valor maior que zero.');
    try {
      if (c.tipo === 'retirada') { await api('financas/retirada', { method: 'POST', body: { valor: c.valor, data: c.vencimento, pago: c.pago } }); aviso('Retirada lançada nos dois lados.'); return true; }
      const envio = { ...corpo }; const noCartao = Boolean(envio.cartao_id); const venc = noCartao ? faturaDe(cartoes.find((x) => x.id === envio.cartao_id), c.vencimento) : '';
      envio.quitada = noCartao && c.quitada && venc < hojeISO();
      if (noCartao) { envio.compra = c.vencimento; envio.parcelas = c.vezes || 1; envio.status = !novo && c.estorno ? 'cancelado' : 'pendente'; if (!novo) delete envio.vencimento; }
      else if (novo) { envio.status = c.pago ? 'pago' : 'pendente'; if (c.pago) envio.pago_em = c.vencimento > hojeISO() ? hojeISO() : c.vencimento; }
      if (envio.ehfatura) { delete envio.parcelas; if (!envio.descricao) envio.descricao = 'Pagamento de fatura'; }
      await api('lancamentos' + (novo ? '' : '/' + l.id), { method: novo ? 'POST' : 'PUT', body: envio });
      aviso(noCartao ? `Na fatura de ${data(venc)}.` : envio.ehfatura ? 'Pagamento abatido da fatura.' : novo ? 'Lançado.' : 'Lançamento atualizado.'); return true;
    } catch (e) { return deNovo(e.message); }
  }

  // Pagar um pedaço da fatura, antes ou depois do vencimento.
  async function pagarParte(f, padrao = {}) {
    const fd = await dialogo({ titulo: `Pagar parte da fatura`, confirmar: 'Registrar pagamento', corpo: `<p class="dialogo__texto">Fatura ${esc(f.nome)} de ${data(f.vencimento)}. Faltam ${moeda(f.falta)}.</p>
      ${campo('Quanto pagou? (R$)', `<input class="fin-valor" name="valor" inputmode="decimal" autocomplete="off" required value="${padrao.valor ? valorCampo(padrao.valor) : ''}" placeholder="0,00">`)}
      ${campo('Pago em', `<input type="date" name="data" required max="${hojeISO()}" value="${esc(padrao.data || hojeISO())}">`)}
      ${f.dividida ? `${segmento('esfera', [['', 'Dividir'], ['pessoal', 'Pessoal'], ['trabalho', 'Trabalho']], est.esfera === 'tudo' ? '' : est.esfera, 'De onde saiu')}<p class="dica">Dividir reparte pelo que cada lado gastou nesta fatura.</p>` : ''}` });
    if (!fd) return false; const c = { valor: centavos(fd.get('valor')), data: fd.get('data') };
    try { await api('financas/fatura', { method: 'POST', body: { cartao_id: f.cartao_id, vencimento: f.vencimento, ...c, esfera: fd.get('esfera') || undefined } }); aviso('Pagamento abatido da fatura.'); return true; } catch (e) { aviso(e.message, 'erro'); return pagarParte(f, c); }
  }

  // Compras no crédito lançadas antes de existir o cartão: vão todas de uma vez para as faturas certas.
  async function arrumar() {
    const a = await api('financas/antigas'); if (!a.cartoes.length) { aviso('Cadastre o cartão primeiro.', 'erro'); return false; }
    const itens = (nome, l) => l.map((x) => `<li><label class="fin-pago"><input type="checkbox" name="${nome}" value="${x.id}" checked><span><strong>${esc(x.descricao)}</strong><small>${data(x.vencimento)}, fatura de <i data-fat="${nome}|${x.id}"></i></small></span><b>${moeda(x.valor)}</b></label></li>`).join('');
    const fd = await dialogo({ titulo: 'Arrumar compras antigas', confirmar: 'Colocar nas faturas', largo: true, corpo: `
      ${campo('Cartão', `<select name="cartao_id">${op(a.cartoes.map((c) => [c.id, c.nome]), a.cartoes[0].id)}</select>`)}
      <p class="dica">Desmarque o que for de outro cartão. Fatura que já venceu fica como paga.</p>
      ${a.compras.length ? `<h3 class="sub">Compras no crédito (${a.compras.length})</h3><ul class="fin-lista">${itens('compra', a.compras)}</ul>` : ''}
      ${a.pagamentos.length ? `<h3 class="sub">Pagamentos de fatura (${a.pagamentos.length})</h3><p class="dica">Hoje eles contam como gasto junto com as compras. Marcados, passam a só abater da fatura.</p><ul class="fin-lista">${itens('pagamento', a.pagamentos)}</ul>` : ''}`,
      aoAbrir: (d) => { const s = $('[name=cartao_id]', d); const pinta = () => $$('[data-fat]', d).forEach((e) => { const [n, id] = e.dataset.fat.split('|'); e.textContent = data((n === 'compra' ? a.compras : a.pagamentos).find((x) => x.id === Number(id)).faturas[s.value]); }); d.querySelector('.dialogo__corpo').onchange = pinta; pinta(); } });
    if (!fd) return false;
    const r = await api('financas/antigas', { method: 'POST', body: { cartao_id: Number(fd.get('cartao_id')), compras: fd.getAll('compra').map(Number), pagamentos: fd.getAll('pagamento').map(Number) } });
    aviso(`${r.compras} ${r.compras === 1 ? 'compra' : 'compras'} e ${r.pagamentos} ${r.pagamentos === 1 ? 'pagamento' : 'pagamentos'} nas faturas.`); return true;
  }
  const faixaAntigas = (n) => (n && cartoes.length ? `<button type="button" class="alerta fin-antigas" data-antigas>${icone('alert')}<span><strong>${n} ${n === 1 ? 'compra' : 'compras'} no crédito sem cartão.</strong> Coloque nas faturas certas de uma vez.</span>${icone('chevron-right')}</button>` : '');

  async function formFixa(f = null, padrao = {}) {
    const v = { tipo: 'despesa', esfera: est.esfera === 'tudo' ? 'pessoal' : est.esfera, dia: Number(hojeISO().slice(8)), inicio: hojeISO().slice(0, 7), ...(f || {}), ...padrao };
    const fd = await dialogo({
      titulo: f ? 'Editar conta fixa' : 'Nova conta fixa',
      corpo: `${segmento('tipo', [['despesa', 'Saída'], ['receita', 'Entrada']], v.tipo, 'Tipo')}
        ${campo('Valor por mês (R$)', `<input class="fin-valor" name="valor" inputmode="decimal" autocomplete="off" required value="${v.valor ? valorCampo(v.valor) : ''}" placeholder="0,00">`)}
        ${segmento('esfera', [['pessoal', 'Pessoal'], ['trabalho', 'Trabalho']], v.esfera, 'De quem é')}
        ${campo('Descrição', `<input name="descricao" required maxlength="200" autocomplete="off" value="${esc(v.descricao || '')}">`)}
        <div>${campo('Categoria', `<input name="categoria" maxlength="80" autocomplete="off" value="${esc(v.categoria || '')}">`)}<div class="fin-cats" role="group" aria-label="Categorias"></div></div>
        ${segmento('regra', [['', 'Dia fixo'], ['util', 'Dia útil']], v.regra || '', 'Como conta o dia')}
        <div class="linha-campos">${campo('<span data-rotulo-dia>Todo dia</span>', `<input type="number" inputmode="numeric" name="dia" min="1" max="31" required value="${esc(v.dia)}">`)}${campo('Forma de pagamento', `<select name="forma">${opFormas(v)}</select>`)}</div>
        <p class="dica" data-util hidden>Ex.: 5 para o quinto dia útil. Conta sábado e pula domingo e feriado nacional. Se cair no sábado, vale a sexta.</p>
        <div class="linha-campos">${f ? '' : campo('Começa em', `<input type="month" name="inicio" required value="${esc(v.inicio)}">`)}${campo('Termina em (se tiver fim)', `<input type="month" name="fim" value="${esc(v.fim || '')}">`)}</div>
        ${campo('Cliente', `<select name="cliente_id">${op(app.estado.clientes.map((c) => [c.id, c.nome]), v.cliente_id, 'Nenhum')}</select>`)}
        ${f ? '<p class="dica">A mudança vale para este mês, se ainda não foi pago, e para os próximos. Os meses pagos não mudam.</p>' : ''}`,
      aoAbrir: (d) => {
        // se o dia já passou, a conta começa no mês que vem (dá para mudar)
        const ini = $('[name=inicio]', d); let mexeu = Boolean(padrao.inicio); const passou = () => { if (ini && !mexeu) { const h = hojeISO(); ini.value = Number($('[name=dia]', d).value) + ($('[name=regra]:checked', d).value ? 2 : 0) < Number(h.slice(8)) ? U.somarMes(h.slice(0, 7), 1) : h.slice(0, 7); } }; if (ini) ini.addEventListener('input', () => { mexeu = true; }); $('[name=dia]', d).addEventListener('input', passou);
        const pinta = () => { const util = $('[name=regra]:checked', d).value === 'util'; $('[data-util]', d).hidden = !util; $('[data-rotulo-dia]', d).textContent = util ? 'Qual dia útil?' : 'Todo dia'; $('[name=dia]', d).max = util ? 15 : 31; if (ini) passou();
          const t = $('[name=tipo]:checked', d).value; $$('optgroup', d).forEach((o) => { o.hidden = o.disabled = t !== 'despesa'; }); if (t !== 'despesa' && /^cartao:/.test($('[name=forma]', d).value)) $('[name=forma]', d).value = '';
          $('.fin-cats', d).innerHTML = listaCategorias($('[name=esfera]:checked', d).value, t).slice(0, 14).map((c) => `<button type="button" data-cat="${esc(c)}" aria-pressed="${c === $('[name=categoria]', d).value}">${esc(c)}</button>`).join(''); };
        d.querySelector('.dialogo__corpo').onchange = pinta; $('.fin-cats', d).onclick = (e) => { const b = e.target.closest('[data-cat]'); if (b) { $('[name=categoria]', d).value = b.dataset.cat; pinta(); } }; pinta();
      },
    });
    if (!fd) return false;
    const c = Object.fromEntries(fd); c.valor = centavos(c.valor); lerForma(c);
    try { await api('financas/fixas' + (f ? '/' + f.id : ''), { method: f ? 'PUT' : 'POST', body: c }); aviso(f ? 'Conta fixa atualizada.' : 'Conta fixa criada.'); return true; } catch (e) { aviso(e.message, 'erro'); return formFixa(f, c); }
  }

  async function formCartao(c = null, padrao = {}) {
    const v = { ...(c || {}), ...padrao };
    const fd = await dialogo({ titulo: c ? 'Editar cartão' : 'Novo cartão', corpo: `${campo('Apelido', `<input name="nome" required maxlength="40" autocomplete="off" value="${esc(v.nome || '')}" placeholder="Ex.: Nubank">`)}<p class="dica">Só um apelido. Não coloque o número do cartão.</p>
      <div class="linha-campos">${campo('Dia em que a fatura fecha', `<input type="number" inputmode="numeric" name="fechamento" min="1" max="31" required value="${esc(v.fechamento || '')}">`)}${campo('Dia em que a fatura vence', `<input type="number" inputmode="numeric" name="vencimento" min="1" max="31" required value="${esc(v.vencimento || '')}">`)}</div>
      ${campo('Limite (opcional)', `<input name="limite" inputmode="decimal" autocomplete="off" value="${v.limite ? valorCampo(v.limite) : ''}" placeholder="0,00">`)}${c ? '<p class="dica">Mudar os dias vale para as próximas compras. As já lançadas não mudam de fatura.</p>' : ''}` });
    if (!fd) return false;
    const x = Object.fromEntries(fd); x.limite = centavos(x.limite);
    try { await api('financas/cartoes' + (c ? '/' + c.id : ''), { method: c ? 'PUT' : 'POST', body: x }); aviso('Cartão salvo.'); return true; } catch (e) { aviso(e.message, 'erro'); return formCartao(c, x); }
  }

  // ---------------------------------------------------------------- partes comuns das telas
  const botaoLancar = `<button class="btn btn--primario" data-acao="lancar">${icone('plus')}<span>Lançar</span></button>`;
  const abas = (atual) => `<div class="fin-barra"><nav class="mk-abas" aria-label="Partes do financeiro">${[['', 'Mês'], ['fixas', 'Contas fixas'], ['cartoes', 'Cartões']].map(([r, n]) => `<a href="#/financeiro${r ? '/' + r : ''}" ${r === atual ? 'aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
    ${atual === 'cartoes' ? '' : `<div class="fin-esferas" role="group" aria-label="Mostrar">${['tudo', 'pessoal', 'trabalho'].map((e) => `<button type="button" data-esfera="${e}" aria-pressed="${e === est.esfera}">${NOMES[e]}</button>`).join('')}</div>`}</div>`;
  function montar(html, aoClicar, extra = '') {
    app.topo('Financeiro', 'Pessoal e trabalho', extra + botaoLancar);
    const area = app.novaArea(); area.innerHTML = html;
    area.addEventListener('click', erroSe(async (ev) => {
      const e = ev.target.closest('[data-esfera]');
      if (e) { est.esfera = e.dataset.esfera; try { localStorage.setItem('fin-esfera', est.esfera); } catch { /* segue sem lembrar */ } return app.redesenhar(); }
      if (ev.target.closest('[data-antigas]')) { if (await arrumar()) app.redesenhar(); return; }
      if (ev.target.closest('[data-acao=lancar]')) { if (await form()) app.redesenhar(); return; }
      return aoClicar(ev);
    }));
    return area;
  }
  const lembrarTopo = (mais = () => {}) => { $('#topo-acoes').onclick = erroSe(async (ev) => { const b = ev.target.closest('[data-acao]'); if (!b) return; if (b.dataset.acao === 'lancar') { if (await form()) app.redesenhar(); } else mais(b.dataset.acao); }); };

  // ---------------------------------------------------------------- mês
  async function telaMes(vivo) {
    const r = await api(`financas/mes?mes=${est.mes}&esfera=${est.esfera}`); vivo(); usadas = r.usadas; cartoes = r.cartoes;
    const filtros = { todos: () => true, receita: (l) => l.tipo === 'receita', despesa: (l) => l.tipo === 'despesa', pendente: (l) => l.status === 'pendente' };
    const visiveis = r.lista.filter(filtros[est.filtro]).filter((l) => !(est.esfera === 'tudo' && l.par_id && l.tipo === 'receita'));
    const tag = (l) => (est.esfera === 'tudo' ? l.par_id ? '<span class="fin-tag">Do trabalho para o pessoal</span>' : `<span class="fin-tag fin-tag--${l.esfera}">${NOMES[l.esfera]}</span>` : '');
    const chave = (l) => (l.previsto ? `p${l.fixa_id}|${l.mes}` : l.id);
    const linha = (l, dentro) => { const venc = l.status === 'pendente' && l.vencimento < r.hoje; return `<li class="linha ${l.status === 'cancelado' ? 'linha--cancelada' : ''} ${venc ? 'atrasado' : ''} ${l.previsto ? 'fin-previsto' : ''}">
      ${dentro ? '' : l.fatura_cartao ? `<span class="linha__check feito fin-abate" aria-hidden="true">${icone('check')}</span>` : `<button class="linha__check ${l.status === 'pago' ? 'feito' : ''}" data-alternar="${chave(l)}" aria-label="${l.status === 'pago' ? 'Marcar como pendente' : 'Marcar como pago'}: ${esc(l.descricao)}">${icone('check')}</button>`}
      <button type="button" class="linha__info" data-editar="${chave(l)}" aria-label="Abrir ${esc(l.descricao)}"><strong>${esc(l.descricao)}</strong><small>${[l.compra ? `Compra em ${data(l.compra)}` : data(l.vencimento), esc(l.categoria), esc(l.cliente_nome || ''), l.fixa_id ? 'Conta fixa' : '', l.fatura_cartao ? `da fatura de ${data(l.fatura_venc)}` : '', dentro && l.status === 'cancelado' ? 'cancelada' : ''].filter(Boolean).join(', ')}${venc && !dentro ? ', <em>vencido</em>' : ''}</small>${tag(l)}</button>
      <b class="linha__valor ${l.tipo === 'receita' ? 'pos' : ''}">${est.esfera === 'tudo' && l.par_id ? '' : l.tipo === 'despesa' ? '− ' : '+ '}${moeda(l.valor)}</b>
      <div class="linha__acoes">${l.tipo === 'receita' && l.status === 'pago' && l.esfera === 'trabalho' && !l.par_id ? `<button class="btn-icone" data-recibo="${l.id}" aria-label="Gerar recibo de ${esc(l.descricao)}">${icone('receipt')}</button>` : ''}
        <button class="btn-icone fin-largo" data-editar="${chave(l)}" aria-label="Editar ${esc(l.descricao)}">${icone('pencil')}</button>${l.previsto ? '' : `<button class="btn-icone btn-icone--perigo fin-largo" data-excluir="${l.id}" aria-label="Excluir ${esc(l.descricao)}">${icone('trash')}</button>`}</div></li>`; };
    // compras no cartão aparecem juntas, dentro da fatura
    const blocos = []; const fat = new Map();
    for (const l of visiveis) { if (!l.cartao_id) { blocos.push(linha(l)); continue; } const k = `${l.cartao_id}|${l.vencimento}`; if (!fat.has(k)) { fat.set(k, []); blocos.push(k); } fat.get(k).push(l); }
    const fatura = (k) => { const l = fat.get(k); const [cid, venc] = k.split('|'); const f = r.faturas.find((x) => x.cartao_id === Number(cid) && x.vencimento === venc); const pago = f.total > 0 && f.falta === 0;
      return `<li class="fin-fatura ${!pago && f.falta && venc < r.hoje ? 'atrasado' : ''}"><button class="linha__check ${pago ? 'feito' : ''}" data-fatura="${k}" data-paga="${pago}" ${f.reais ? '' : 'disabled'} aria-label="${pago ? 'Reabrir' : 'Marcar como paga'} a fatura ${esc(f.nome)}">${icone('check')}</button>
        <details data-k="${k}" ${est.abertas.has(k) ? 'open' : ''}><summary><span><strong>Fatura ${esc(f.nome)}</strong><small>Vence em ${data(venc)}, ${l.length} ${l.length === 1 ? 'compra' : 'compras'}</small>${f.pago && !pago ? `<small>Já pagou ${moeda(f.pago)} de ${moeda(f.total)}</small>` : ''}</span><b>${pago ? moeda(f.total) : `− ${moeda(f.falta)}`}</b>${icone('chevron-right')}</summary><ul>${l.map((x) => linha(x, true)).join('')}</ul>
        ${f.pagamentos.length ? `<h4 class="sub">Pagamentos</h4><ul>${f.pagamentos.map((x) => `<li class="linha"><button type="button" class="linha__info" data-pagamento="${x.id}" aria-label="Abrir pagamento de ${moeda(x.valor)}"><strong>${esc(x.descricao)}</strong><small>${data(x.vencimento)}${x.quita === 2 ? ', presumido no vencimento' : ''}</small></button><b class="linha__valor pos">${moeda(x.valor)}</b></li>`).join('')}</ul>` : ''}
        ${f.falta && f.reais ? `<button type="button" class="btn btn--fantasma btn--mini fin-parte" data-parte="${k}">Pagar uma parte</button>` : ''}</details></li>`; };
    const maior = Math.max(1, ...r.categorias.map((c) => c.valor)); const sobra = r.entra - r.sai; const s = r.saldos;
    const area = montar(`${abas('')}
      ${faixaAntigas(r.antigas)}
      <div class="mes-nav"><button class="btn-icone" data-mes="-1" aria-label="Mês anterior">${icone('chevron-left')}</button><p>${U.mesExtenso(est.mes)}</p><button class="btn-icone" data-mes="1" aria-label="Próximo mês">${icone('chevron-right')}</button>${est.mes !== r.hoje.slice(0, 7) ? '<button class="btn btn--fantasma btn--mini" data-mes="0">Hoje</button>' : ''}</div>
      <section class="kpis kpis--fin">
        <article class="kpi kpi--destaque"><p class="kpi__rotulo">${sobra < 0 ? 'Vai faltar no mês' : 'Deve sobrar no mês'}</p><p class="kpi__valor">${moeda(Math.abs(sobra))}</p><p class="kpi__nota">Até agora: ${moeda(r.entrou - r.saiu)}</p></article>
        <article class="kpi"><p class="kpi__rotulo">${icone('arrow-up-right', 'verde')}Entrou</p><p class="kpi__valor">${moeda(r.entrou)}</p><p class="kpi__nota">${r.entra > r.entrou ? `Falta receber ${moeda(r.entra - r.entrou)}` : 'Nada a receber'}</p></article>
        <article class="kpi"><p class="kpi__rotulo">${icone('arrow-down-right', 'vermelho')}Saiu</p><p class="kpi__valor">${moeda(r.saiu)}</p><p class="kpi__nota">${r.sai > r.saiu ? `Falta pagar ${moeda(r.sai - r.saiu)}` : 'Nada a pagar'}</p></article>
      </section>
      <div class="fin-saldo"><p><span>Saldo de hoje${est.esfera === 'tudo' ? '' : `, ${NOMES[est.esfera].toLowerCase()}`}</span><b>${moeda(s[est.esfera])}</b>${est.esfera === 'tudo' ? `<small>Pessoal ${moeda(s.pessoal)}, trabalho ${moeda(s.trabalho)}</small>` : ''}</p>${est.esfera === 'tudo' ? '' : '<button type="button" class="btn btn--fantasma btn--mini" data-saldo>Acertar</button>'}</div>
      <div class="filtros" role="group" aria-label="Filtrar lançamentos">${[['todos', 'Todos'], ['despesa', 'Saídas'], ['receita', 'Entradas'], ['pendente', 'Pendentes']].map(([k, n]) => `<button type="button" aria-pressed="${est.filtro === k}" data-filtro="${k}">${n}</button>`).join('')}</div>
      ${blocos.length ? `<ul class="linhas">${blocos.map((b) => (fat.has(b) ? fatura(b) : b)).join('')}</ul>` : `<div class="vazio">${icone('wallet')}<p>${r.lista.length ? 'Nada com esse filtro.' : 'Nada lançado neste mês.'}</p>${r.lista.length ? '' : `<button class="btn btn--primario" data-acao="lancar">${icone('plus')}Lançar</button>`}</div>`}
      <section class="grade-2 fin-fim">
        <article class="painel-card"><header class="painel-card__topo"><h3>Para onde vai</h3></header>${r.categorias.length ? `<ul class="categorias">${r.categorias.map((c) => `<li><span>${esc(c.nome)}</span><div class="barra"><span style="width:${(c.valor / maior) * 100}%"></span></div><b>${moeda(c.valor)}</b></li>`).join('')}</ul>` : '<p class="vazio-curto">Sem saídas neste mês.</p>'}</article>
        <article class="painel-card"><header class="painel-card__topo"><h3>Já comprometido</h3></header><table class="fin-tabela"><thead><tr><th scope="col">Mês</th><th scope="col">Entra</th><th scope="col">Sai</th></tr></thead><tbody>${r.futuro.map((f) => `<tr><th scope="row"><button type="button" class="link" data-ir="${f.mes}">${U.mesExtenso(f.mes).replace(' de ', ' ')}</button></th><td>${moeda(f.entra)}</td><td>${moeda(f.sai)}</td></tr>`).join('')}</tbody></table><p class="dica">Contas fixas, parcelas e recebimentos já lançados.</p></article>
      </section>`, async (ev) => {
      const t = ev.target.closest('button'); if (!t) return; const k = t.dataset;
      const achar = (c) => r.lista.find((l) => String(chave(l)) === c);
      if (k.mes !== undefined) { est.mes = k.mes === '0' ? hojeISO().slice(0, 7) : U.somarMes(est.mes, Number(k.mes)); return app.redesenhar(); }
      if (k.ir) { est.mes = k.ir; await app.redesenhar(); window.scrollTo(0, 0); return; }
      if (k.filtro) { est.filtro = k.filtro; return app.redesenhar(); }
      if (k.saldo !== undefined) return acertar(s);
      if (k.alternar) {
        let l = achar(k.alternar); if (l.previsto) l = await api(`financas/fixas/${l.fixa_id}/gerar`, { method: 'POST', body: { mes: l.mes } });
        await api('lancamentos/' + l.id, { method: 'PUT', body: { status: l.status === 'pago' ? 'pendente' : 'pago' } }); return app.redesenhar();
      }
      if (k.fatura) {
        const [cartao_id, vencimento] = k.fatura.split('|'); const pago = k.paga !== 'true';
        if (!pago && !(await confirmar('Reabrir fatura', 'O último pagamento sai e a fatura volta a ficar pendente.', 'Reabrir'))) return;
        const x = await api('financas/fatura', { method: 'POST', body: { cartao_id: Number(cartao_id), vencimento, pago } }); aviso(pago ? `Fatura paga: ${moeda(x.valor)}.` : 'Fatura reaberta.'); return app.redesenhar();
      }
      if (k.parte) { const [cid, v] = k.parte.split('|'); if (await pagarParte(r.faturas.find((x) => x.cartao_id === Number(cid) && x.vencimento === v))) app.redesenhar(); return; }
      if (k.pagamento) { if (await form(r.faturas.flatMap((x) => x.pagamentos).find((x) => x.id === Number(k.pagamento)))) app.redesenhar(); return; }
      if (k.editar) {
        const l = achar(k.editar);
        if (l.previsto) { const f = (await api('financas/fixas')).fixas.find((x) => x.id === l.fixa_id); if (await formFixa(f)) app.redesenhar(); return; }
        if (await form(l)) app.redesenhar(); return;
      }
      if (k.excluir) {
        if (await excluir(achar(k.excluir))) app.redesenhar(); return;
      }
      if (k.recibo) app.recibo(achar(k.recibo));
    }, `<button class="btn btn--fantasma" data-acao="csv">${icone('download')}<span>Baixar CSV</span></button>`);
    $$('details[data-k]', area).forEach((d) => d.addEventListener('toggle', () => { if (d.open) est.abertas.add(d.dataset.k); else est.abertas.delete(d.dataset.k); }));
    lembrarTopo((a) => { if (a === 'csv') csv(r.lista); });
  }
  function csv(lista) {
    // aspas e um apóstrofo antes de = + - @ para a planilha não ler texto como fórmula
    const cel = (c) => { const t = String(c ?? ''); return `"${(/^[=+@-]/.test(t) ? "'" + t : t).replace(/"/g, '""')}"`; };
    const cab = ['Tipo', 'De quem', 'Descrição', 'Categoria', 'Valor', 'Vencimento', 'Situação', 'Pago em', 'Forma', 'Cliente', 'Compra em'];
    const l = lista.map((x) => [x.fatura_cartao ? 'Pagamento de fatura' : x.cartao_id ? 'Compra no cartão' : x.tipo === 'receita' ? 'Entrada' : 'Saída', NOMES[x.esfera], x.descricao, x.categoria, valorCampo(x.valor), data(x.vencimento), x.previsto ? 'previsto' : x.status, x.pago_em ? data(x.pago_em) : '', x.forma, x.cliente_nome || '', x.compra ? data(x.compra) : '']);
    U.baixar(`financeiro-${est.esfera}-${est.mes}.csv`, '\uFEFF' + [cab, ...l].map((x) => x.map(cel).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  }
  async function acertar(s) {
    const fd = await dialogo({ titulo: `Acertar saldo ${est.esfera === 'pessoal' ? 'pessoal' : 'do trabalho'}`, corpo: `<p class="dialogo__texto">Pelos lançamentos, você tem ${moeda(s[est.esfera])}. Quanto tem de verdade hoje, somando contas e dinheiro?</p>${campo('Saldo real (R$)', `<input class="fin-valor" name="valor" inputmode="text" autocomplete="off" required placeholder="0,00">`)}<p class="dica">A diferença não entra como ganho nem gasto.</p>` });
    if (!fd) return;
    if (!/\d/.test(fd.get('valor'))) return aviso('Informe o saldo.', 'erro');
    await api('financas/saldo', { method: 'POST', body: { esfera: est.esfera, valor: centavos(fd.get('valor')) } }); aviso('Saldo acertado.'); app.redesenhar();
  }

  // ---------------------------------------------------------------- contas fixas
  async function telaFixas(vivo) {
    const r = await api('financas/fixas'); vivo(); cartoes = r.cartoes;
    const l = r.fixas.filter((f) => est.esfera === 'tudo' || f.esfera === est.esfera); const at = l.filter((f) => f.ativa); const fora = l.filter((f) => !f.ativa);
    const soma = (t) => at.filter((f) => f.tipo === t && (!f.fim || f.fim >= hojeISO().slice(0, 7))).reduce((s, f) => s + f.valor, 0);
    const linha = (f) => `<li class="linha ${f.ativa ? '' : 'fin-previsto'}"><span class="fin-dia"><small>${f.regra ? 'dia útil' : 'dia'}</small>${f.dia}${f.regra ? 'º' : ''}</span>
      <div class="linha__info"><strong>${esc(f.descricao)}</strong><small>${[esc(f.categoria), esc(f.cartao_id ? (cartoes.find((c) => c.id === f.cartao_id) || { nome: 'Cartão' }).nome : f.forma), esc(f.cliente_nome || ''), f.fim ? `até ${U.mesExtenso(f.fim)}` : ''].filter(Boolean).join(', ')}</small>${est.esfera === 'tudo' ? `<span class="fin-tag fin-tag--${f.esfera}">${NOMES[f.esfera]}</span>` : ''}</div>
      <b class="linha__valor ${f.tipo === 'receita' ? 'pos' : ''}">${f.tipo === 'despesa' ? '− ' : '+ '}${moeda(f.valor)}</b>
      <div class="linha__acoes">${f.ativa ? `<button class="btn-icone" data-editar="${f.id}" aria-label="Editar ${esc(f.descricao)}">${icone('pencil')}</button><button class="btn btn--fantasma btn--mini" data-parar="${f.id}">Encerrar</button>` : `<button class="btn btn--fantasma btn--mini" data-voltar="${f.id}">Reativar</button>`}</div></li>`;
    montar(`${abas('fixas')}
      <p class="fin-frase">${at.length ? `Todo mês saem <b>${moeda(soma('despesa'))}</b> e entram <b>${moeda(soma('receita'))}</b> por aqui.` : 'Cadastre uma vez o que se repete todo mês. Cada conta aparece sozinha no mês certo.'}</p>
      <button class="btn btn--claro fin-nova" data-nova>${icone('plus')}Nova conta fixa</button>
      ${at.length ? `<ul class="linhas">${at.map(linha).join('')}</ul>` : `<div class="fin-sugestoes" role="group" aria-label="Sugestões">${SUGESTOES.map((s) => `<button type="button" data-nova="${s}">${s}</button>`).join('')}</div>`}
      ${fora.length ? `<details class="fin-mais"><summary>Encerradas (${fora.length})</summary><ul class="linhas">${fora.map(linha).join('')}</ul></details>` : ''}`, async (ev) => {
      const t = ev.target.closest('button'); if (!t) return; const k = t.dataset; const f = r.fixas.find((x) => String(x.id) === (k.editar || k.parar || k.voltar));
      if (k.nova !== undefined) { const c = { Aluguel: 'Moradia', Academia: 'Saúde', Streaming: 'Assinaturas' }[k.nova] || (k.nova ? 'Contas da casa' : ''); if (await formFixa(null, k.nova ? { descricao: k.nova, categoria: c, esfera: 'pessoal' } : {})) app.redesenhar(); return; }
      if (k.editar) { if (await formFixa(f)) app.redesenhar(); return; }
      if (k.parar && await confirmar('Encerrar conta fixa', `“${f.descricao}” deixa de aparecer nos próximos meses. O que já foi lançado continua.`, 'Encerrar')) { await api('financas/fixas/' + f.id, { method: 'PUT', body: { ativa: false } }); aviso('Conta encerrada.'); app.redesenhar(); }
      if (k.voltar) { await api('financas/fixas/' + f.id, { method: 'PUT', body: { ativa: true } }); aviso('Conta reativada.'); app.redesenhar(); }
    });
    lembrarTopo();
  }

  // ---------------------------------------------------------------- cartões
  async function telaCartoes(vivo) {
    const [l, a] = await Promise.all([api('financas/cartoes'), api('financas/antigas')]); vivo(); cartoes = l;
    montar(`${abas('cartoes')}
      ${faixaAntigas(a.compras.length)}
      ${l.length ? '' : '<p class="fin-frase">Cadastre seus cartões com o dia em que a fatura fecha e o dia em que vence. Depois é só lançar a compra que ela cai na fatura certa.</p>'}
      <button class="btn btn--claro fin-nova" data-novo>${icone('plus')}Novo cartão</button>
      <div class="fin-cartoes">${l.map((c) => { const p = c.limite ? Math.min(100, (c.usado / c.limite) * 100) : 0; return `<article class="painel-card"><header class="painel-card__topo"><h3>${esc(c.nome)}</h3><div class="linha__acoes"><button class="btn-icone" data-editar="${c.id}" aria-label="Editar ${esc(c.nome)}">${icone('pencil')}</button><button class="btn-icone btn-icone--perigo" data-excluir="${c.id}" aria-label="Remover ${esc(c.nome)}">${icone('trash')}</button></div></header>
        <p class="fin-cartao__v">${moeda(c.usado)}</p><p class="kpi__nota">${c.limite ? `usados de ${moeda(c.limite)}, sobram ${moeda(Math.max(0, c.limite - c.usado))}` : 'em faturas a pagar'}</p>${c.limite ? `<div class="barra"><span style="width:${p}%"></span></div>` : ''}
        <p class="kpi__nota">Fecha no dia ${c.fechamento}, vence no dia ${c.vencimento}. Comprando hoje, paga em ${data(c.aberta)}.</p>
        ${c.faturas.length ? `<table class="fin-tabela"><thead><tr><th scope="col">Fatura</th><th scope="col">Compras</th><th scope="col">Falta pagar</th></tr></thead><tbody>${c.faturas.slice(0, 12).map((f) => `<tr><th scope="row"><button type="button" class="link" data-ir="${f.vencimento.slice(0, 7)}">${data(f.vencimento)}</button></th><td>${f.n}</td><td>${moeda(f.valor)}</td></tr>`).join('')}</tbody></table>` : ''}</article>`; }).join('')}</div>`, async (ev) => {
      const t = ev.target.closest('button'); if (!t) return; const k = t.dataset; const c = l.find((x) => String(x.id) === (k.editar || k.excluir));
      if (k.novo !== undefined) { if (await formCartao()) app.redesenhar(); return; }
      if (k.editar) { if (await formCartao(c)) app.redesenhar(); return; }
      if (k.ir) { est.mes = k.ir; location.hash = '#/financeiro'; return; }
      if (k.excluir && await confirmar('Remover cartão', `“${c.nome}” sai da lista. As compras já lançadas continuam no mês delas.`, 'Remover')) { await api('financas/cartoes/' + c.id, { method: 'DELETE' }); aviso('Cartão removido.'); app.redesenhar(); }
    });
    lembrarTopo();
  }

  // atalho do ícone no celular: abre o mês já com o formulário
  async function lancarDireto(vivo) { history.replaceState(null, '', '#/financeiro'); await telaMes(vivo); erroSe(async () => { if (await form()) app.redesenhar(); })(); }

  const tela = (parte, vivo) => ({ lancar: lancarDireto, fixas: telaFixas, cartoes: telaCartoes }[parte] || telaMes)(vivo);
  return { iniciar: (a) => { app = a; }, tela, form };
})();
