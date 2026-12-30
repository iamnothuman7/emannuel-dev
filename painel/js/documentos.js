'use strict';
/* Documentos no timbrado: proposta, contrato e recibo. Saída em A4 via impressão do navegador (Salvar como PDF). */
const Doc = (() => {
  const { esc, moeda, data, dataExtenso, extenso, marcacao } = U;
  const vazio = '__________________';

  const logoPapel = `
    <svg class="timbre-logo" viewBox="0 0 182 121" aria-hidden="true"><polygon fill="#02872a" points="0,0 96,0 77,19 19,19 19,38 56,38 56,56 19,56 19,85 88,85 88,103 0,103"/><polygon fill="#02872a" points="151,57 151,79 124,106 113,95"/><polygon fill="#07130b" points="65,38 75,38 102,64 162,1 181,1 181,101 162,120 161,32 106,87 80,63 78,64 78,78 65,78"/></svg>`;

  function qualificacaoEmpresa(e) {
    const doc = e.documento ? `${e.tipoDocumento === 'CNPJ' ? 'pessoa jurídica inscrita no CNPJ' : 'inscrito no CPF'} sob o nº ${e.documento}` : `inscrito no ${e.tipoDocumento || 'CPF'} sob o nº ${vazio}`;
    const end = [e.endereco, e.cidade && e.uf ? `${e.cidade}/${e.uf}` : e.cidade, e.cep && `CEP ${e.cep}`].filter(Boolean).join(', ');
    return `${e.nome}, ${doc}, com endereço em ${end || vazio}, e-mail ${e.email || vazio}`;
  }

  function qualificacaoCliente(c) {
    if (!c) return vazio;
    const end = [c.endereco, c.cidade && c.uf ? `${c.cidade}/${c.uf}` : c.cidade, c.cep && `CEP ${c.cep}`].filter(Boolean).join(', ') || vazio;
    if (c.tipo === 'PF') {
      return `${c.nome}, inscrito(a) no CPF sob o nº ${c.documento || vazio}, residente e domiciliado(a) em ${end}`;
    }
    return `${c.nome}, pessoa jurídica de direito privado, inscrita no CNPJ sob o nº ${c.documento || vazio}, com sede em ${end}${c.representante ? `, neste ato representada por ${c.representante}` : ''}`;
  }

  function contatos(e) {
    return [e.telefone, e.email, e.instagram, e.site].filter(Boolean).map(esc).join('<i>·</i>');
  }

  function moldura({ tipo, numero, dataDoc, empresa: e, corpo, classe = '' }) {
    return `
    <article class="folha ${classe}">
      <header class="timbre-topo">
        <div class="timbre-id">
          ${logoPapel}
          <div>
            <p class="timbre-nome">${esc(e.nome)}</p>
            <p class="timbre-titulo">${esc(e.titulo)}</p>
          </div>
        </div>
        <div class="timbre-doc">
          <p class="timbre-tipo">${esc(tipo)}</p>
          <p class="timbre-num">${esc(numero || '')}${dataDoc ? ` <span>${data(dataDoc)}</span>` : ''}</p>
        </div>
        <div class="timbre-linha" aria-hidden="true"><span></span></div>
      </header>
      <div class="timbre-faixa" aria-hidden="true">${esc(e.lema || '')}</div>
      <div class="timbre-marca" aria-hidden="true">${logoPapel}</div>
      <table class="folha__moldura" role="presentation">
        <thead><tr><td><div class="folha__espaco-topo"></div></td></tr></thead>
        <tbody><tr><td><div class="folha__corpo">${corpo}</div></td></tr></tbody>
        <tfoot><tr><td><div class="folha__espaco-base"></div></td></tr></tfoot>
      </table>
      <footer class="timbre-base">
        <p class="timbre-contatos">${contatos(e)}</p>
        <p class="timbre-local">${esc([e.cidade, e.uf].filter(Boolean).join(' · '))}</p>
      </footer>
    </article>`;
  }

  // ------------------------------------------------------------ proposta
  function proposta(p, cliente, e) {
    const d = typeof p.dados === 'string' ? JSON.parse(p.dados || '{}') : (p.dados || {});
    const itens = d.itens || [];
    const subtotal = itens.reduce((s, i) => s + (Number(i.valor) || 0) * (Number(i.qtd) || 1), 0);
    const desconto = Number(d.desconto) || 0;
    const total = Math.max(subtotal - desconto, 0);
    const validade = d.validade ? U.somarDias(p.data, d.validade) : '';

    const linhas = itens.map((i, n) => `
      <tr>
        <td class="col-n">${String(n + 1).padStart(2, '0')}</td>
        <td><strong>${esc(i.descricao)}</strong>${i.detalhe ? `<small>${esc(i.detalhe)}</small>` : ''}</td>
        <td class="col-q">${esc(i.qtd || 1)}</td>
        <td class="col-v">${moeda(i.valor)}</td>
        <td class="col-v">${moeda((Number(i.valor) || 0) * (Number(i.qtd) || 1))}</td>
      </tr>`).join('');

    const secao = (titulo, texto) => texto && String(texto).trim()
      ? `<section class="doc-secao"><h2>${esc(titulo)}</h2><div class="doc-texto">${marcacao(texto)}</div></section>` : '';

    const corpo = `
      <section class="prop-capa">
        <p class="prop-rotulo">Proposta para</p>
        <h1 class="prop-cliente">${esc(cliente ? cliente.nome : 'Cliente')}</h1>
        <p class="prop-projeto">${esc(p.titulo)}</p>
        <dl class="prop-meta">
          <div><dt>Número</dt><dd>${esc(p.numero)}</dd></div>
          <div><dt>Emissão</dt><dd>${data(p.data)}</dd></div>
          <div><dt>Válida até</dt><dd>${validade ? data(validade) : '—'}</dd></div>
          <div><dt>Investimento</dt><dd>${moeda(total)}</dd></div>
        </dl>
      </section>
      ${secao('Contexto', d.apresentacao)}
      ${secao('Escopo', d.escopo)}
      ${itens.length ? `
      <section class="doc-secao">
        <h2>Investimento</h2>
        <table class="doc-itens">
          <thead><tr><th class="col-n">#</th><th>Item</th><th class="col-q">Qtd.</th><th class="col-v">Unitário</th><th class="col-v">Total</th></tr></thead>
          <tbody>${linhas}</tbody>
        </table>
        <div class="doc-total">
          ${desconto ? `<p><span>Subtotal</span><span>${moeda(subtotal)}</span></p><p><span>Desconto</span><span>− ${moeda(desconto)}</span></p>` : ''}
          <p class="doc-total__final"><span>Total</span><strong>${moeda(total)}</strong></p>
          <p class="doc-total__extenso">${esc(extenso(total))}</p>
        </div>
      </section>` : ''}
      ${secao('Prazo', d.prazo)}
      ${secao('Condições de pagamento', d.pagamento)}
      ${secao('Observações', d.observacoes)}
      ${secao('Próximos passos', d.proximos)}
      <section class="doc-aceite">
        <div class="assinatura"><span class="assinatura__linha"></span><strong>${esc(e.assinatura || e.nome)}</strong><small>${esc(e.titulo)}</small></div>
        <div class="assinatura"><span class="assinatura__linha"></span><strong>${esc(cliente ? cliente.nome : 'Cliente')}</strong><small>De acordo — data: ____/____/______</small></div>
      </section>`;
    return moldura({ tipo: 'Proposta comercial', numero: p.numero, dataDoc: p.data, empresa: e, corpo, classe: 'folha--proposta' });
  }

  // ------------------------------------------------------------ contrato
  function variaveisContrato({ cliente, empresa: e, objeto, escopo, valor, pagamento, prazo, inicio, dataDoc }) {
    return {
      contratada: e.nome,
      contratada_qualificacao: qualificacaoEmpresa(e),
      contratante: cliente ? cliente.nome : vazio,
      contratante_qualificacao: qualificacaoCliente(cliente),
      objeto: objeto || vazio,
      escopo: escopo || '- ' + vazio,
      valor: moeda(valor),
      valor_extenso: extenso(valor),
      pagamento: pagamento || vazio,
      prazo: prazo || vazio,
      inicio: inicio ? 'de ' + dataExtenso(inicio) : 'da data de assinatura',
      foro: e.foro || vazio,
      cidade: e.cidade || vazio,
      data_extenso: dataExtenso(dataDoc || U.hojeISO()),
      pix: e.pix || vazio,
    };
  }

  function preencher(texto, vars) {
    return String(texto).replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k) => (k in vars ? vars[k] : m));
  }

  function contrato(c, cliente, e) {
    const corpo = `
      <section class="ct-capa">
        <p class="prop-rotulo">Instrumento particular</p>
        <h1 class="ct-titulo">${esc(c.titulo)}</h1>
        <p class="ct-num">${esc(c.numero)} · ${moeda(c.valor)}</p>
      </section>
      <div class="doc-texto doc-texto--contrato">${marcacao(c.conteudo)}</div>
      <section class="doc-assinaturas">
        <div class="assinatura"><span class="assinatura__linha"></span><strong>${esc(cliente ? cliente.nome : 'CONTRATANTE')}</strong><small>CONTRATANTE${cliente && cliente.documento ? ` · ${esc(cliente.documento)}` : ''}</small></div>
        <div class="assinatura"><span class="assinatura__linha"></span><strong>${esc(e.assinatura || e.nome)}</strong><small>CONTRATADA${e.documento ? ` · ${esc(e.documento)}` : ''}</small></div>
        <div class="assinatura assinatura--testemunha"><span class="assinatura__linha"></span><strong>Testemunha 1</strong><small>Nome / CPF</small></div>
        <div class="assinatura assinatura--testemunha"><span class="assinatura__linha"></span><strong>Testemunha 2</strong><small>Nome / CPF</small></div>
      </section>`;
    return moldura({ tipo: 'Contrato', numero: c.numero, dataDoc: c.data, empresa: e, corpo, classe: 'folha--contrato' });
  }

  // ------------------------------------------------------------ recibo
  function recibo(l, cliente, e) {
    const dataPg = l.pago_em || l.vencimento;
    const numero = `REC-${String(l.id).padStart(5, '0')}`;
    const pagador = cliente ? `${cliente.nome}${cliente.documento ? `, ${cliente.tipo === 'PF' ? 'CPF' : 'CNPJ'} ${cliente.documento}` : ''}` : vazio;
    const corpo = `
      <section class="rec">
        <p class="prop-rotulo">Recibo de pagamento</p>
        <p class="rec-valor">${moeda(l.valor)}</p>
        <p class="rec-extenso">${esc(extenso(l.valor))}</p>
        <div class="rec-texto">
          <p>Recebi de <strong>${esc(pagador)}</strong> a importância de <strong>${moeda(l.valor)}</strong> (${esc(extenso(l.valor))}), referente a <strong>${esc(l.descricao)}</strong>${l.forma ? `, pago via ${esc(l.forma)}` : ''}.</p>
          <p>Para clareza, firmo o presente recibo, dando plena e geral quitação do valor acima.</p>
        </div>
        <p class="rec-data">${esc(e.cidade || '')}${e.cidade ? ', ' : ''}${dataExtenso(dataPg)}.</p>
        <div class="doc-assinaturas doc-assinaturas--uma">
          <div class="assinatura"><span class="assinatura__linha"></span><strong>${esc(e.assinatura || e.nome)}</strong><small>${esc(e.tipoDocumento || 'CPF')} ${esc(e.documento || '')}</small></div>
        </div>
      </section>`;
    return { html: moldura({ tipo: 'Recibo', numero, dataDoc: dataPg, empresa: e, corpo, classe: 'folha--recibo' }), numero };
  }

  // ------------------------------------------------------------ paginação
  // Cada página A4 é montada aqui com o próprio cabeçalho e rodapé. Não depende de
  // position: fixed nem de thead repetido na impressão, o que falha no Safari e no celular.
  const NAO_DIVIDIR = '.prop-capa, .ct-capa, .doc-total, .doc-aceite, .doc-assinaturas, .assinatura, .prop-meta, .rec-texto, .rec-data, tr';
  const ehTitulo = (el) => /^H[1-6]$/.test(el.tagName);
  const filhosDe = (el) => (el.tagName === 'TABLE' ? [...(el.tBodies[0] ? el.tBodies[0].rows : [])] : [...el.children]);
  const divisivel = (el) => ['SECTION', 'DIV', 'UL', 'OL', 'TABLE'].includes(el.tagName) && !el.matches(NAO_DIVIDIR) && filhosDe(el).length > 1;

  function casca(orig) {
    const s = orig.cloneNode(false);
    if (orig.tagName === 'TABLE') {
      if (orig.tHead) s.append(orig.tHead.cloneNode(true));
      s.append(document.createElement('tbody'));
    }
    return s;
  }
  const dentro = (s) => (s.tagName === 'TABLE' ? s.tBodies[0] : s);

  async function paginar(origem, palco) {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    // numeração explícita para listas que podem quebrar entre páginas
    origem.querySelectorAll('ol').forEach((ol) => { let n = ol.start || 1; [...ol.children].forEach((li) => { li.value = n++; }); });
    const paginas = [];
    let area; let alvo; let usados = 0;
    const caminho = [];

    const novaPagina = () => {
      const pag = document.createElement('article');
      pag.className = origem.className + ' pagina';
      ['.timbre-topo', '.timbre-faixa', '.timbre-marca'].forEach((sel) => { const el = origem.querySelector(sel); if (el) pag.append(el.cloneNode(true)); });
      area = document.createElement('div'); area.className = 'folha__area';
      const corpo = document.createElement('div'); corpo.className = 'folha__corpo';
      area.append(corpo); pag.append(area);
      pag.append(origem.querySelector('.timbre-base').cloneNode(true));
      palco.append(pag); paginas.push(pag);
      usados = 0;
      alvo = corpo;
      for (const orig of caminho) { const s = casca(orig); alvo.append(s); alvo = dentro(s); }
    };
    const cabe = () => area.scrollHeight <= area.clientHeight + 1;
    const podar = () => { // remove cascas que ficaram vazias no fim da página
      let el = alvo;
      while (el && !el.classList.contains('folha__corpo') && !el.children.length) {
        const pai = el.tagName === 'TBODY' ? el.parentElement.parentElement : el.parentElement;
        (el.tagName === 'TBODY' ? el.parentElement : el).remove();
        el = pai;
      }
    };
    const quebrar = () => { podar(); novaPagina(); };
    const tentar = (no) => { alvo.append(no); if (cabe()) { usados++; return true; } no.remove(); return false; };

    function colocar(orig) {
      if (tentar(orig.cloneNode(true))) return;
      if (divisivel(orig)) {
        const s = casca(orig); alvo.append(s); alvo = dentro(s); caminho.push(orig);
        const filhos = filhosDe(orig);
        filhos.forEach((f, i) => {
          const prox = filhos[i + 1];
          if (ehTitulo(f) && prox) { // título não fica sozinho no pé da página
            const t = f.cloneNode(true); const amostra = divisivel(prox) ? casca(prox) : prox.cloneNode(true);
            if (divisivel(prox)) dentro(amostra).append(filhosDe(prox)[0].cloneNode(true));
            alvo.append(t, amostra);
            const ok = cabe(); t.remove(); amostra.remove();
            if (!ok && usados) quebrar();
          }
          colocar(f);
        });
        caminho.pop();
        const s2 = alvo.tagName === 'TBODY' ? alvo.parentElement : alvo;
        alvo = s2.parentElement;
        if (!s2.children.length || (s2.tagName === 'TABLE' && !s2.tBodies[0].rows.length)) s2.remove();
        return;
      }
      if (usados) { quebrar(); if (tentar(orig.cloneNode(true))) return; }
      alvo.append(orig.cloneNode(true)); usados++; // maior que uma página: segue mesmo assim
    }

    novaPagina();
    [...origem.querySelector('.folha__corpo').children].forEach(colocar);
    podar();
    paginas.forEach((pg, i) => {
      const n = document.createElement('p');
      n.className = 'timbre-pagina';
      n.textContent = `${i + 1} / ${paginas.length}`;
      pg.querySelector('.timbre-base').append(n);
    });
    return paginas;
  }

  // ------------------------------------------------------------ prévia / PDF
  let tituloOriginal = document.title;
  const docEl = () => document.getElementById('documento');
  function ajustarZoom() {
    const previa = document.getElementById('previa');
    if (previa.hidden) return;
    const pg = docEl().querySelector('.folha');
    if (!pg) return;
    docEl().style.zoom = '';
    const largura = pg.offsetWidth;
    const livre = document.documentElement.clientWidth - 24;
    docEl().style.zoom = largura > livre ? String(livre / largura) : '';
  }
  async function abrir(html, nomeArquivo) {
    const previa = document.getElementById('previa');
    const destino = docEl();
    destino.style.zoom = '';
    destino.innerHTML = '';
    tituloOriginal = document.title;
    document.title = nomeArquivo; // nome sugerido para o PDF
    previa.hidden = false;
    document.body.classList.add('imprimindo-previa');
    previa.scrollTop = 0;
    const medida = document.createElement('div');
    medida.className = 'medida';
    medida.innerHTML = html;
    document.body.append(medida);
    try {
      const paginas = await paginar(medida.querySelector('.folha'), destino);
      document.getElementById('previa-paginas').textContent = paginas.length === 1 ? '1 página' : `${paginas.length} páginas`;
    } finally { medida.remove(); }
    ajustarZoom();
    document.getElementById('previa-imprimir').focus({ preventScroll: true });
  }
  function fechar() {
    if (document.getElementById('previa').hidden) return;
    document.getElementById('previa').hidden = true;
    document.body.classList.remove('imprimindo-previa');
    document.title = tituloOriginal;
  }
  document.getElementById('previa-fechar').addEventListener('click', fechar);
  document.getElementById('previa-imprimir').addEventListener('click', () => window.print());
  window.addEventListener('resize', ajustarZoom);
  window.addEventListener('beforeprint', () => { docEl().style.zoom = ''; });
  window.addEventListener('afterprint', ajustarZoom);
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !document.getElementById('previa').hidden && !document.getElementById('dialogo').open) fechar();
  });

  return { proposta, contrato, recibo, abrir, fechar, variaveisContrato, preencher, qualificacaoCliente, moldura, paginar };
})();
