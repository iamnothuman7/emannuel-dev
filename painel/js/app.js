'use strict';
/* Central Emannuel — painel interno (SPA sem frameworks). */
(() => {
  const { api, esc, moeda, moedaCurta, centavos, valorCampo, hojeISO, data, icone, aviso, dialogo, confirmar } = U;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  let conteudo = $('#conteudo');
  let seq = 0; // cada navegação invalida renderizações antigas ainda em andamento
  class Cancelado extends Error {}

  const NAV = [
    { rota: 'inicio', nome: 'Início', icone: 'home' },
    { rota: 'financeiro', nome: 'Financeiro', icone: 'wallet' },
    { rota: 'marketing', nome: 'Marketing', icone: 'megaphone' },
    { rota: 'propostas', nome: 'Propostas', icone: 'file-text' },
    { rota: 'contratos', nome: 'Contratos', icone: 'signature' },
    { rota: 'projetos', nome: 'Projetos', icone: 'kanban' },
    { rota: 'clientes', nome: 'Clientes', icone: 'users' },
    { rota: 'configuracoes', nome: 'Configurações', icone: 'settings' },
  ];

  const ROTULOS = {
    projetos: { ideia: 'Ideia', proposta: 'Em proposta', producao: 'Em produção', revisao: 'Em revisão', entregue: 'Entregue', pausado: 'Pausado' },
    propostas: { rascunho: 'Rascunho', enviada: 'Enviada', aprovada: 'Aprovada', recusada: 'Recusada', expirada: 'Expirada' },
    contratos: { rascunho: 'Rascunho', enviado: 'Enviado', assinado: 'Assinado', encerrado: 'Encerrado', cancelado: 'Cancelado' },
    lancamentos: { pendente: 'Pendente', pago: 'Pago', cancelado: 'Cancelado' },
  };
  const CATEGORIAS = {
    receita: ['Sites', 'Sistemas', 'Manutenção mensal', 'Comunicação', 'Agentes de IA', 'Consultoria', 'Outras receitas'],
    despesa: ['Servidores e hospedagem', 'Domínios', 'Softwares e assinaturas', 'Equipamentos', 'Impostos e taxas', 'Marketing', 'Educação', 'Transporte', 'Alimentação', 'Pessoal', 'Outras despesas'],
  };
  const FORMAS = ['PIX', 'Transferência', 'Boleto', 'Cartão de crédito', 'Cartão de débito', 'Dinheiro'];
  const PACOTES = [
    { descricao: 'Site institucional', detalhe: 'Design exclusivo, responsivo, até 6 seções, SEO básico e publicação' },
    { descricao: 'Landing page de conversão', detalhe: 'Página única focada em captação, integração com WhatsApp e métricas' },
    { descricao: 'Sistema web sob medida', detalhe: 'Painel administrativo, cadastro, relatórios e controle de acesso' },
    { descricao: 'Agente de IA / automação', detalhe: 'Atendimento automatizado e integração com os canais do cliente' },
    { descricao: 'Manutenção e suporte mensal', detalhe: 'Atualizações, backups, monitoramento e ajustes' },
    { descricao: 'Comunicação digital', detalhe: 'Planejamento de conteúdo, artes e gestão de perfis' },
  ];

  const estado = { empresa: null, modelos: null, clientes: [], projetos: [], mesFin: hojeISO().slice(0, 7), filtroFin: 'todos' };

  // ================================================================ sessão
  async function iniciar() {
    $('#nav').innerHTML = NAV.map((n) => `<a href="#/${n.rota}" data-rota="${n.rota}">${icone(n.icone)}<span>${n.nome}</span></a>`).join('');
    $('#abas').innerHTML = NAV.slice(0, 4).map((n) => `<a href="#/${n.rota}" data-rota="${n.rota}">${icone(n.icone)}<span>${n.nome}</span></a>`).join('')
      + `<button type="button" id="abas-mais" aria-controls="lateral">${icone('menu')}<span>Mais</span></button>`;
    $('#abas-mais').addEventListener('click', () => menu(true));
    let st;
    try { st = await api('estado', { semRedirecionar: true }); } catch { st = { logado: false, acessoDefinido: true }; }
    if (st.logado) entrarNoApp(); else mostrarLogin(st.acessoDefinido);
  }

  const lerConvite = () => (location.hash.match(/convite=([\w-]{20,})/) || [])[1] || '';

  function mostrarLogin(definido = true) {
    $('#app').hidden = true;
    $('#tela-login').hidden = false;
    const convite = lerConvite();
    const f = $('#form-login');
    f.dataset.convite = convite;
    $('#campo-confirmar').hidden = !convite;
    f.confirmar.required = !!convite;
    f.senha.autocomplete = convite ? 'new-password' : 'current-password';
    f.senha.minLength = convite ? 10 : 1;
    $('button[type=submit]', f).textContent = convite ? 'Criar acesso' : 'Entrar';
    if (convite) {
      $('#login-msg').textContent = 'Crie sua senha (mínimo de 10 caracteres). Este link funciona uma única vez.';
    } else if (!definido) {
      $('#login-msg').innerHTML = 'Primeiro acesso: defina a senha no terminal com <code>npm run acesso</code> e recarregue a página.';
    }
    setTimeout(() => $('#form-login input[name=senha]').focus(), 50);
  }

  $('#form-login').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = ev.submitter || $('#form-login button');
    btn.disabled = true; $('#login-erro').textContent = '';
    try {
      const f = ev.target; const convite = f.dataset.convite;
      if (convite) {
        if (f.senha.value !== f.confirmar.value) throw new Error('As senhas não conferem.');
        await api('convite', { method: 'POST', body: { codigo: convite, usuario: f.usuario.value, senha: f.senha.value }, semRedirecionar: true });
        f.dataset.convite = ''; f.confirmar.value = '';
        history.replaceState(null, '', location.pathname + '#/inicio');
        aviso('Acesso criado. Bem-vindo à Central.');
      } else {
        await api('entrar', { method: 'POST', body: { usuario: f.usuario.value, senha: f.senha.value }, semRedirecionar: true });
      }
      f.senha.value = '';
      entrarNoApp();
    } catch (e) { $('#login-erro').textContent = e.message; }
    btn.disabled = false;
  });

  window.addEventListener('sessao-expirada', () => { aviso('Sua sessão terminou. Entre novamente.', 'erro'); mostrarLogin(true); });

  $('#btn-sair').addEventListener('click', async () => {
    try { await api('sair', { method: 'POST' }); } catch { /* ignora */ }
    mostrarLogin(true);
  });

  async function entrarNoApp() {
    $('#tela-login').hidden = true;
    $('#app').hidden = false;
    await carregarBase();
    if (!location.hash || location.hash === '#/') location.hash = '#/inicio'; else rotear();
  }

  async function carregarBase() {
    const [empresa, modelos, clientes, projetos] = await Promise.all([api('empresa'), api('modelos'), api('clientes'), api('projetos')]);
    estado.empresa = empresa;
    estado.modelos = { ...MODELOS_PADRAO, ...(modelos || {}) };
    estado.clientes = clientes;
    estado.projetos = projetos;
  }
  const recarregarClientes = async () => { estado.clientes = await api('clientes'); };
  const recarregarProjetos = async () => { estado.projetos = await api('projetos'); };

  // ================================================================ menu lateral (celular)
  function menu(abrir) {
    const lat = $('#lateral');
    lat.classList.toggle('lateral--aberta', abrir);
    $('#veu').hidden = !abrir;
    $('#btn-menu').setAttribute('aria-expanded', String(abrir));
  }
  $('#btn-menu').addEventListener('click', () => menu(!$('#lateral').classList.contains('lateral--aberta')));
  $('#veu').addEventListener('click', () => menu(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu(false); });

  // ================================================================ roteador
  function topo(titulo, sobre = '', acoes = '') {
    $('#topo-titulo').textContent = titulo;
    $('#topo-sobre').textContent = sobre;
    $('#topo-acoes').innerHTML = acoes;
    document.title = `${titulo} · Central Emannuel`;
  }

  async function rotear() {
    if ($('#app').hidden) return;
    Doc.fechar();
    menu(false);
    const [caminho, consulta] = location.hash.replace(/^#\/?/, '').split('?');
    const partes = caminho.split('/').filter(Boolean);
    const q = new URLSearchParams(consulta || '');
    const base = partes[0] || 'inicio';
    seq += 1;
    $$('#nav a, #abas a').forEach((a) => a.classList.toggle('ativo', a.dataset.rota === base));
    $('#abas-mais').classList.toggle('ativo', !NAV.slice(0, 4).some((n) => n.rota === base));
    document.body.classList.toggle('com-barra', false);
    conteudo.innerHTML = '<div class="carregando" aria-label="Carregando"><span></span></div>';
    try {
      switch (base) {
        case 'inicio': await telaInicio(); break;
        case 'financeiro': await telaFinanceiro(); break;
        case 'propostas': partes[1] ? await telaProposta(partes[1], q) : await telaPropostas(); break;
        case 'contratos': partes[1] ? await telaContrato(partes[1], q) : await telaContratos(); break;
        case 'marketing': await Marketing.tela({ topo, novaArea: limparOuvintes, vez: seq }, partes.slice(1)); break;
        case 'projetos': await telaProjetos(); break;
        case 'clientes': await telaClientes(); break;
        case 'configuracoes': await telaConfig(); break;
        default: location.hash = '#/inicio'; return;
      }
    } catch (e) {
      if (e instanceof Cancelado) return;
      conteudo.innerHTML = `<div class="vazio">${icone('alert')}<p>${esc(e.message)}</p></div>`;
    }
    conteudo.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', rotear);

  // ================================================================ componentes
  const chip = (grupo, status) => `<span class="chip chip--${esc(status)}">${esc(ROTULOS[grupo][status] || status)}</span>`;
  const opcoes = (lista, atual, vazioRotulo) =>
    (vazioRotulo !== undefined ? `<option value="">${esc(vazioRotulo)}</option>` : '') +
    lista.map(([v, r]) => `<option value="${esc(v)}" ${String(v) === String(atual ?? '') ? 'selected' : ''}>${esc(r)}</option>`).join('');
  const opcoesClientes = (atual) => opcoes(estado.clientes.map((c) => [c.id, c.nome]), atual, 'Sem cliente');
  const opcoesProjetos = (atual) => opcoes(estado.projetos.map((p) => [p.id, p.nome]), atual, 'Sem projeto');
  const campo = (rotulo, html, extra = '') => `<label class="campo ${extra}"><span>${rotulo}</span>${html}</label>`;
  const clientePorId = (id) => estado.clientes.find((c) => c.id === Number(id)) || null;

  function saudacao() {
    const h = new Date().getHours();
    return h < 5 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  }

  // ================================================================ INÍCIO
  async function telaInicio() {
    const vez = seq;
    const r = await api('resumo');
    const agora = new Date();
    const noturno = agora.getHours() >= 18 || agora.getHours() < 6;
    if (vez !== seq) throw new Cancelado();
    topo('Início', U.dataExtenso(hojeISO()), `
      <a class="btn btn--primario" href="#/propostas/nova">${icone('plus')}<span>Proposta</span></a>`);
    const resultado = r.receitasMes - r.despesasMes;
    const taxa = r.propostas.aprovadas + r.propostas.recusadas
      ? Math.round((r.propostas.aprovadas / (r.propostas.aprovadas + r.propostas.recusadas)) * 100) : null;
    const max = Math.max(1, ...r.serie.map((s) => Math.max(s.receitas, s.despesas)));
    const ativos = r.projetosStatus.filter((s) => ['producao', 'revisao'].includes(s.status)).reduce((a, s) => a + s.n, 0);

    const area = limparOuvintes(vez);
    area.innerHTML = `
      <section class="ola">
        <p class="ola__hora">${icone(noturno ? 'moon' : 'sun')}<span id="relogio">${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span></p>
        <h2 class="ola__titulo">${saudacao()}, <span>${esc((estado.empresa.nome || 'Emannuel').split(' ')[0])}.</span></h2>
        <p class="ola__lema">${esc(estado.empresa.lema || '')}</p>
      </section>

      ${r.vencidos.n ? `<a class="alerta" href="#/financeiro">${icone('alert')}<span><strong>${r.vencidos.n} ${r.vencidos.n === 1 ? 'recebimento vencido' : 'recebimentos vencidos'}</strong> somando ${moeda(r.vencidos.v)}. Cobrar agora.</span>${icone('chevron-right')}</a>` : ''}

      <section class="kpis">
        <article class="kpi kpi--destaque">
          <p class="kpi__rotulo">Saldo em caixa</p>
          <p class="kpi__valor">${moeda(r.saldo)}</p>
          <p class="kpi__nota">Tudo que entrou menos tudo que saiu</p>
        </article>
        <article class="kpi">
          <p class="kpi__rotulo">${icone('arrow-up-right', 'verde')}Entradas em ${U.MESES[Number(r.mes.slice(5)) - 1]}</p>
          <p class="kpi__valor">${moeda(r.receitasMes)}</p>
          <div class="barra"><span style="width:${r.previstoReceitaMes ? Math.min(100, (r.receitasMes / r.previstoReceitaMes) * 100) : 0}%"></span></div>
          <p class="kpi__nota">Previsto ${moeda(r.previstoReceitaMes)}</p>
        </article>
        <article class="kpi">
          <p class="kpi__rotulo">${icone('arrow-down-right', 'vermelho')}Saídas no mês</p>
          <p class="kpi__valor">${moeda(r.despesasMes)}</p>
          <p class="kpi__nota">Resultado: <strong class="${resultado >= 0 ? 'pos' : 'neg'}">${moeda(resultado)}</strong></p>
        </article>
        <article class="kpi">
          <p class="kpi__rotulo">A receber</p>
          <p class="kpi__valor">${moeda(r.aReceber)}</p>
          <p class="kpi__nota">A pagar ${moeda(r.aPagar)}</p>
        </article>
      </section>

      <section class="grade-2">
        <article class="painel-card">
          <header class="painel-card__topo"><h3>Últimos 12 meses</h3><p class="legenda"><i class="l-rec"></i>Entradas <i class="l-desp"></i>Saídas</p></header>
          <div class="grafico" role="img" aria-label="Entradas e saídas pagas nos últimos 12 meses">
            ${r.serie.map((s) => `
              <div class="grafico__col" title="${U.mesExtenso(s.mes)} — entradas ${moeda(s.receitas)}, saídas ${moeda(s.despesas)}">
                <div class="grafico__barras">
                  <span class="b-rec" style="height:${(s.receitas / max) * 100}%"></span>
                  <span class="b-desp" style="height:${(s.despesas / max) * 100}%"></span>
                </div>
                <small>${U.MESES[Number(s.mes.slice(5)) - 1].slice(0, 3)}</small>
              </div>`).join('')}
          </div>
        </article>

        <article class="painel-card">
          <header class="painel-card__topo"><h3>Pipeline</h3><a href="#/propostas" class="link">Ver propostas</a></header>
          <div class="pipeline">
            <div><p class="pipeline__n">${r.propostas.enviadas}</p><p>Propostas aguardando resposta</p><strong>${moedaCurta(r.propostas.valorEnviadas)}</strong></div>
            <div><p class="pipeline__n">${taxa === null ? '—' : taxa + '%'}</p><p>Taxa de aprovação</p><strong>${r.propostas.aprovadas} aprovadas</strong></div>
            <div><p class="pipeline__n">${r.contratosAtivos.n}</p><p>Contratos assinados</p><strong>${moedaCurta(r.contratosAtivos.v)}</strong></div>
            <div><p class="pipeline__n">${ativos}</p><p>Projetos em andamento</p><strong>${r.clientes} clientes</strong></div>
          </div>
        </article>
      </section>

      <section class="grade-2">
        <article class="painel-card">
          <header class="painel-card__topo"><h3>Próximos vencimentos</h3><a href="#/financeiro" class="link">Financeiro</a></header>
          ${r.proximos.length ? `<ul class="lista-simples">${r.proximos.map((l) => `
            <li class="${l.vencimento < r.hoje ? 'atrasado' : ''}">
              <span class="ponto ponto--${l.tipo}"></span>
              <div><strong>${esc(l.descricao)}</strong><small>${data(l.vencimento)}${l.cliente_nome ? ' · ' + esc(l.cliente_nome) : ''}</small></div>
              <b class="${l.tipo === 'receita' ? 'pos' : 'neg'}">${l.tipo === 'despesa' ? '− ' : ''}${moeda(l.valor)}</b>
              <button class="btn-icone btn-icone--ok" data-pagar="${l.id}" aria-label="Marcar ${esc(l.descricao)} como pago">${icone('check')}</button>
            </li>`).join('')}</ul>` : '<p class="vazio-curto">Nada pendente. Respire.</p>'}
        </article>
        <article class="painel-card">
          <header class="painel-card__topo"><h3>Atalhos</h3></header>
          <div class="atalhos">
            <a href="#/propostas/nova">${icone('file-text')}<span>Nova proposta</span></a>
            <a href="#/contratos/novo">${icone('signature')}<span>Novo contrato</span></a>
            <button type="button" data-acao="novo-lanc">${icone('wallet')}<span>Lançamento</span></button>
            <button type="button" data-acao="novo-cliente">${icone('users')}<span>Cliente</span></button>
          </div>
          ${r.categorias.length ? `<h4 class="sub">Para onde foi o dinheiro este mês</h4>
          <ul class="categorias">${r.categorias.map((c) => `<li><span>${esc(c.categoria)}</span><div class="barra"><span style="width:${(c.v / r.categorias[0].v) * 100}%"></span></div><b>${moedaCurta(c.v)}</b></li>`).join('')}</ul>` : ''}
        </article>
      </section>`;

    ligar(area, async (ev) => {
      const pg = ev.target.closest('[data-pagar]');
      const ac = ev.target.closest('[data-acao]');
      if (pg) { await api('lancamentos/' + pg.dataset.pagar, { method: 'PUT', body: { status: 'pago' } }); aviso('Marcado como pago.'); telaInicio(); }
      if (ac && ac.dataset.acao === 'novo-lanc') { if (await formLancamento()) telaInicio(); }
      if (ac && ac.dataset.acao === 'novo-cliente') { await formCliente(); }
    });
  }

  // Cada tela recebe um contêiner novo, sem ouvintes da tela anterior.
  function limparOuvintes(vez) {
    if (vez !== undefined && vez !== seq) throw new Cancelado();
    const novo = conteudo.cloneNode(false);
    conteudo.replaceWith(novo);
    conteudo = novo;
    return novo;
  }

  // ================================================================ FINANCEIRO
  async function telaFinanceiro() {
    const vez = seq;
    const mes = estado.mesFin;
    const lista = await api('lancamentos?mes=' + mes);
    if (vez !== seq) throw new Cancelado();
    topo('Financeiro', U.mesExtenso(mes), `
      <button class="btn btn--fantasma" data-acao="csv">${icone('download')}<span class="so-largo">CSV</span></button>
      <button class="btn btn--primario" data-acao="novo">${icone('plus')}<span>Lançamento</span></button>`);

    const ativos = lista.filter((l) => l.status !== 'cancelado');
    const soma = (f) => ativos.filter(f).reduce((s, l) => s + l.valor, 0);
    const entradas = soma((l) => l.tipo === 'receita' && l.status === 'pago');
    const saidas = soma((l) => l.tipo === 'despesa' && l.status === 'pago');
    const prevE = soma((l) => l.tipo === 'receita');
    const prevS = soma((l) => l.tipo === 'despesa');
    const hoje = hojeISO();

    const filtros = { todos: () => true, receita: (l) => l.tipo === 'receita', despesa: (l) => l.tipo === 'despesa', pendente: (l) => l.status === 'pendente' };
    const visiveis = lista.filter(filtros[estado.filtroFin]).sort((a, b) => a.vencimento.localeCompare(b.vencimento));

    const area = limparOuvintes(vez);
    area.innerHTML = `
      <div class="mes-nav">
        <button class="btn-icone" data-mes="-1" aria-label="Mês anterior">${icone('chevron-left')}</button>
        <p>${U.mesExtenso(mes)}</p>
        <button class="btn-icone" data-mes="1" aria-label="Próximo mês">${icone('chevron-right')}</button>
        ${mes !== hoje.slice(0, 7) ? '<button class="btn btn--fantasma btn--mini" data-mes="0">Hoje</button>' : ''}
      </div>
      <section class="kpis kpis--fin">
        <article class="kpi"><p class="kpi__rotulo">${icone('arrow-up-right', 'verde')}Entrou</p><p class="kpi__valor">${moeda(entradas)}</p><p class="kpi__nota">de ${moeda(prevE)} previstos</p></article>
        <article class="kpi"><p class="kpi__rotulo">${icone('arrow-down-right', 'vermelho')}Saiu</p><p class="kpi__valor">${moeda(saidas)}</p><p class="kpi__nota">de ${moeda(prevS)} previstos</p></article>
        <article class="kpi kpi--destaque"><p class="kpi__rotulo">Resultado do mês</p><p class="kpi__valor">${moeda(entradas - saidas)}</p><p class="kpi__nota">Previsto ${moeda(prevE - prevS)}</p></article>
      </section>
      <div class="filtros" role="tablist" aria-label="Filtrar lançamentos">
        ${[['todos', 'Todos'], ['receita', 'Entradas'], ['despesa', 'Saídas'], ['pendente', 'Pendentes']].map(([k, r]) =>
          `<button role="tab" aria-selected="${estado.filtroFin === k}" data-filtro="${k}">${r}</button>`).join('')}
      </div>
      ${visiveis.length ? `<ul class="linhas">${visiveis.map((l) => `
        <li class="linha ${l.status === 'cancelado' ? 'linha--cancelada' : ''} ${l.status === 'pendente' && l.vencimento < hoje ? 'atrasado' : ''}">
          <button class="linha__check ${l.status === 'pago' ? 'feito' : ''}" data-alternar="${l.id}" aria-label="${l.status === 'pago' ? 'Marcar como pendente' : 'Marcar como pago'}: ${esc(l.descricao)}">${icone('check')}</button>
          <div class="linha__info" data-editar="${l.id}">
            <strong>${esc(l.descricao)}</strong>
            <small>${data(l.vencimento)}${l.categoria ? ' · ' + esc(l.categoria) : ''}${l.cliente_nome ? ' · ' + esc(l.cliente_nome) : ''}${l.status === 'pendente' && l.vencimento < hoje ? ' · <em>vencido</em>' : ''}</small>
          </div>
          <b class="linha__valor ${l.tipo === 'receita' ? 'pos' : 'neg'}">${l.tipo === 'despesa' ? '− ' : '+ '}${moeda(l.valor)}</b>
          <div class="linha__acoes">
            ${l.tipo === 'receita' && l.status === 'pago' ? `<button class="btn-icone" data-recibo="${l.id}" aria-label="Gerar recibo">${icone('receipt')}</button>` : ''}
            <button class="btn-icone" data-editar="${l.id}" aria-label="Editar">${icone('pencil')}</button>
            <button class="btn-icone btn-icone--perigo" data-excluir="${l.id}" aria-label="Excluir">${icone('trash')}</button>
          </div>
        </li>`).join('')}</ul>` : `<div class="vazio">${icone('wallet')}<p>Nenhum lançamento aqui.</p><button class="btn btn--primario" data-acao="novo">${icone('plus')}Adicionar</button></div>`}`;

    const porId = (id) => lista.find((l) => l.id === Number(id));
    ligar(area, async (ev) => {
      const t = ev.target.closest('button, [data-editar]');
      if (!t) return;
      if (t.dataset.mes !== undefined) {
        estado.mesFin = t.dataset.mes === '0' ? hojeISO().slice(0, 7) : U.somarMes(estado.mesFin, Number(t.dataset.mes));
        return telaFinanceiro();
      }
      if (t.dataset.filtro) { estado.filtroFin = t.dataset.filtro; return telaFinanceiro(); }
      if (t.dataset.acao === 'novo') { if (await formLancamento()) telaFinanceiro(); return; }
      if (t.dataset.alternar) {
        const l = porId(t.dataset.alternar);
        await api('lancamentos/' + l.id, { method: 'PUT', body: { status: l.status === 'pago' ? 'pendente' : 'pago' } });
        return telaFinanceiro();
      }
      if (t.dataset.editar) { if (await formLancamento(porId(t.dataset.editar))) telaFinanceiro(); return; }
      if (t.dataset.excluir) {
        const l = porId(t.dataset.excluir);
        if (await confirmar('Excluir lançamento', `Excluir “${l.descricao}” (${moeda(l.valor)})? Isso não pode ser desfeito.`)) {
          await api('lancamentos/' + l.id, { method: 'DELETE' }); aviso('Lançamento excluído.'); telaFinanceiro();
        }
        return;
      }
      if (t.dataset.recibo) {
        const l = porId(t.dataset.recibo);
        const { html, numero } = Doc.recibo(l, clientePorId(l.cliente_id), estado.empresa);
        Doc.abrir(html, `${numero} - ${l.cliente_nome || 'Recibo'}`);
      }
    });
    $('#topo-acoes').onclick = async (ev) => {
      const b = ev.target.closest('[data-acao]'); if (!b) return;
      if (b.dataset.acao === 'novo') { if (await formLancamento()) telaFinanceiro(); }
      if (b.dataset.acao === 'csv') {
        const cab = ['Tipo', 'Descrição', 'Categoria', 'Valor', 'Vencimento', 'Status', 'Pago em', 'Forma', 'Cliente'];
        const linhas = lista.map((l) => [l.tipo, l.descricao, l.categoria, valorCampo(l.valor), data(l.vencimento), l.status, l.pago_em ? data(l.pago_em) : '', l.forma, l.cliente_nome || '']);
        const csv = '﻿' + [cab, ...linhas].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
        U.baixar(`financeiro-${mes}.csv`, csv, 'text/csv;charset=utf-8');
      }
    };
  }

  function ligar(area, fn) { area.addEventListener('click', (ev) => { fn(ev).catch((e) => { if (!(e instanceof Cancelado)) aviso(e.message, 'erro'); }); }); }

  async function formLancamento(l = null, padrao = {}) {
    const v = { tipo: 'receita', status: 'pendente', vencimento: hojeISO(), ...padrao, ...(l || {}) };
    const novo = !l;
    const fd = await dialogo({
      titulo: novo ? 'Novo lançamento' : 'Editar lançamento',
      corpo: `
        <div class="segmento" role="radiogroup" aria-label="Tipo">
          <label><input type="radio" name="tipo" value="receita" ${v.tipo === 'receita' ? 'checked' : ''}><span>${icone('arrow-up-right')}Entrada</span></label>
          <label><input type="radio" name="tipo" value="despesa" ${v.tipo === 'despesa' ? 'checked' : ''}><span>${icone('arrow-down-right')}Saída</span></label>
        </div>
        ${campo('Descrição', `<input name="descricao" required maxlength="200" value="${esc(v.descricao || '')}" placeholder="Ex.: Site da Pousada Serra">`)}
        <div class="linha-campos">
          ${campo('Valor (R$)', `<input name="valor" inputmode="decimal" required value="${v.valor ? valorCampo(v.valor) : ''}" placeholder="0,00" data-moeda>`)}
          ${campo('Vencimento', `<input type="date" name="vencimento" required value="${esc(v.vencimento)}">`)}
        </div>
        <div class="linha-campos">
          ${campo('Situação', `<select name="status">${opcoes(Object.entries(ROTULOS.lancamentos), v.status)}</select>`)}
          ${campo('Forma', `<select name="forma">${opcoes(FORMAS.map((f) => [f, f]), v.forma, '—')}</select>`)}
        </div>
        ${campo('Categoria', `<input name="categoria" list="lista-categorias" value="${esc(v.categoria || '')}" maxlength="80"><datalist id="lista-categorias"></datalist>`)}
        <div class="linha-campos">
          ${campo('Cliente', `<select name="cliente_id">${opcoesClientes(v.cliente_id)}</select>`)}
          ${campo('Projeto', `<select name="projeto_id">${opcoesProjetos(v.projeto_id)}</select>`)}
        </div>
        ${novo ? campo('Repetir por quantos meses?', `<input type="number" name="parcelas" min="1" max="60" value="1">`, 'campo--curto') : ''}
        ${campo('Observações', `<textarea name="observacoes" rows="2" maxlength="5000">${esc(v.observacoes || '')}</textarea>`)}`,
      aoAbrir: (dlg) => {
        const atualizarCategorias = () => {
          const tipo = $('input[name=tipo]:checked', dlg).value;
          $('#lista-categorias', dlg).innerHTML = CATEGORIAS[tipo].map((c) => `<option value="${esc(c)}">`).join('');
        };
        $$('input[name=tipo]', dlg).forEach((r) => r.addEventListener('change', atualizarCategorias));
        atualizarCategorias();
      },
    });
    if (!fd) return false;
    const corpo = Object.fromEntries(fd);
    corpo.valor = centavos(corpo.valor);
    if (corpo.valor <= 0) { aviso('Informe um valor maior que zero.', 'erro'); return formLancamento(l, { ...corpo }); }
    try {
      if (novo) await api('lancamentos', { method: 'POST', body: corpo });
      else await api('lancamentos/' + l.id, { method: 'PUT', body: corpo });
      aviso(novo ? (Number(corpo.parcelas) > 1 ? `${corpo.parcelas} lançamentos criados.` : 'Lançamento criado.') : 'Lançamento atualizado.');
      return true;
    } catch (e) { aviso(e.message, 'erro'); return false; }
  }

  // ================================================================ CLIENTES
  async function telaClientes() {
    const vez = seq;
    await recarregarClientes();
    if (vez !== seq) throw new Cancelado();
    topo('Clientes', `${estado.clientes.length} ${estado.clientes.length === 1 ? 'cliente' : 'clientes'}`, `<button class="btn btn--primario" data-acao="novo">${icone('plus')}<span>Cliente</span></button>`);
    const area = limparOuvintes(vez);
    const desenhar = (filtro = '') => {
      const f = filtro.toLowerCase();
      const lista = estado.clientes.filter((c) => !f || [c.nome, c.documento, c.email, c.cidade, c.representante].join(' ').toLowerCase().includes(f));
      $('#lista-clientes', area).innerHTML = lista.length ? lista.map((c) => `
        <li class="cartao-cliente">
          <div class="avatar" aria-hidden="true">${esc(c.nome.trim().slice(0, 1).toUpperCase())}</div>
          <div class="cartao-cliente__info">
            <strong>${esc(c.nome)}</strong>
            <small>${[c.tipo, c.documento, [c.cidade, c.uf].filter(Boolean).join('/')].filter(Boolean).map(esc).join(' · ')}</small>
            <small>${[c.telefone, c.email].filter(Boolean).map(esc).join(' · ')}</small>
          </div>
          <div class="linha__acoes">
            ${c.telefone ? `<a class="btn-icone" href="https://wa.me/55${esc(c.telefone.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''))}" target="_blank" rel="noopener" aria-label="WhatsApp de ${esc(c.nome)}">${icone('message')}</a>` : ''}
            <button class="btn-icone" data-editar="${c.id}" aria-label="Editar ${esc(c.nome)}">${icone('pencil')}</button>
            <button class="btn-icone btn-icone--perigo" data-excluir="${c.id}" aria-label="Excluir ${esc(c.nome)}">${icone('trash')}</button>
          </div>
        </li>`).join('') : `<li class="vazio">${icone('users')}<p>${filtro ? 'Nenhum cliente encontrado.' : 'Cadastre seu primeiro cliente.'}</p></li>`;
    };
    area.innerHTML = `
      <label class="busca">${icone('search')}<input type="search" placeholder="Buscar por nome, documento, cidade…" aria-label="Buscar clientes" id="busca-cli"></label>
      <ul class="cartoes" id="lista-clientes"></ul>`;
    desenhar();
    $('#busca-cli', area).addEventListener('input', (e) => desenhar(e.target.value));
    ligar(area, async (ev) => {
      const t = ev.target.closest('button'); if (!t) return;
      const c = clientePorId(t.dataset.editar || t.dataset.excluir);
      if (t.dataset.editar) { if (await formCliente(c)) { desenhar($('#busca-cli', area).value); } }
      if (t.dataset.excluir && await confirmar('Excluir cliente', `Excluir ${c.nome}? Lançamentos, propostas e contratos continuam salvos, sem vínculo.`)) {
        await api('clientes/' + c.id, { method: 'DELETE' }); await recarregarClientes(); aviso('Cliente excluído.'); desenhar($('#busca-cli', area).value);
      }
    });
    $('#topo-acoes').onclick = async (ev) => { if (ev.target.closest('[data-acao=novo]') && await formCliente()) desenhar(); };
  }

  async function formCliente(c = null) {
    const v = { tipo: 'PJ', uf: 'CE', ...(c || {}) };
    const fd = await dialogo({
      titulo: c ? 'Editar cliente' : 'Novo cliente', largo: true,
      corpo: `
        <div class="segmento" role="radiogroup" aria-label="Tipo de cliente">
          <label><input type="radio" name="tipo" value="PJ" ${v.tipo === 'PJ' ? 'checked' : ''}><span>Empresa</span></label>
          <label><input type="radio" name="tipo" value="PF" ${v.tipo === 'PF' ? 'checked' : ''}><span>Pessoa física</span></label>
        </div>
        ${campo('Nome / razão social', `<input name="nome" required maxlength="200" value="${esc(v.nome || '')}">`)}
        <div class="linha-campos">
          ${campo('CPF / CNPJ', `<input name="documento" inputmode="numeric" maxlength="18" value="${esc(v.documento || '')}" data-doc>`)}
          ${campo('Representante legal', `<input name="representante" maxlength="200" value="${esc(v.representante || '')}" placeholder="Para empresas">`)}
        </div>
        <div class="linha-campos">
          ${campo('Telefone / WhatsApp', `<input name="telefone" type="tel" inputmode="tel" maxlength="16" value="${esc(v.telefone || '')}" data-tel>`)}
          ${campo('E-mail', `<input name="email" type="email" maxlength="200" value="${esc(v.email || '')}">`)}
        </div>
        ${campo('Endereço', `<input name="endereco" maxlength="300" value="${esc(v.endereco || '')}" placeholder="Rua, número, bairro">`)}
        <div class="linha-campos linha-campos--3">
          ${campo('Cidade', `<input name="cidade" maxlength="100" value="${esc(v.cidade || '')}">`)}
          ${campo('UF', `<input name="uf" maxlength="2" value="${esc(v.uf || '')}" autocapitalize="characters">`)}
          ${campo('CEP', `<input name="cep" inputmode="numeric" maxlength="9" value="${esc(v.cep || '')}">`)}
        </div>
        ${campo('Observações', `<textarea name="observacoes" rows="2" maxlength="5000">${esc(v.observacoes || '')}</textarea>`)}`,
    });
    if (!fd) return false;
    const corpo = Object.fromEntries(fd);
    corpo.uf = (corpo.uf || '').toUpperCase();
    try {
      const salvo = c ? await api('clientes/' + c.id, { method: 'PUT', body: corpo }) : await api('clientes', { method: 'POST', body: corpo });
      await recarregarClientes();
      aviso(c ? 'Cliente atualizado.' : 'Cliente cadastrado.');
      return salvo;
    } catch (e) { aviso(e.message, 'erro'); return false; }
  }

  // máscaras automáticas em campos marcados
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-doc]')) t.value = U.mascaraDocumento(t.value);
    if (t.matches('[data-tel]')) t.value = U.mascaraTelefone(t.value);
    if (t.matches('[data-moeda]')) t.value = t.value.replace(/[^\d.,]/g, '');
  });

  // ================================================================ PROJETOS
  async function telaProjetos() {
    const vez = seq;
    await Promise.all([recarregarProjetos(), recarregarClientes()]);
    if (vez !== seq) throw new Cancelado();
    topo('Projetos', 'Do primeiro rabisco à entrega', `<button class="btn btn--primario" data-acao="novo">${icone('plus')}<span>Projeto</span></button>`);
    const area = limparOuvintes(vez);
    const colunas = Object.entries(ROTULOS.projetos);
    area.innerHTML = `<div class="quadro">${colunas.map(([k, nome]) => {
      const itens = estado.projetos.filter((p) => p.status === k);
      return `<section class="quadro__col quadro__col--${k}" aria-label="${nome}">
        <header><h3>${nome}</h3><span>${itens.length}</span></header>
        ${itens.map((p) => `
          <article class="projeto">
            <button class="projeto__abrir" data-editar="${p.id}"><strong>${esc(p.nome)}</strong>
            <small>${esc(p.cliente_nome || 'Sem cliente')}</small></button>
            <div class="projeto__meta"><b>${moeda(p.valor)}</b>${p.prazo ? `<span class="${p.prazo < hojeISO() && !['entregue', 'pausado'].includes(p.status) ? 'neg' : ''}">até ${data(p.prazo)}</span>` : ''}</div>
            <label class="projeto__mover"><span class="sr">Mover ${esc(p.nome)} para</span>
              <select data-mover="${p.id}">${opcoes(colunas, p.status)}</select></label>
          </article>`).join('') || '<p class="quadro__vazio">—</p>'}
      </section>`;
    }).join('')}</div>`;
    area.addEventListener('change', async (ev) => {
      const s = ev.target.closest('[data-mover]'); if (!s) return;
      try { await api('projetos/' + s.dataset.mover, { method: 'PUT', body: { status: s.value } }); aviso('Projeto movido.'); telaProjetos(); }
      catch (e) { aviso(e.message, 'erro'); }
    });
    ligar(area, async (ev) => {
      const t = ev.target.closest('[data-editar]'); if (!t) return;
      const p = estado.projetos.find((x) => x.id === Number(t.dataset.editar));
      const r = await formProjeto(p);
      if (r) telaProjetos();
    });
    $('#topo-acoes').onclick = async (ev) => { if (ev.target.closest('[data-acao=novo]') && await formProjeto()) telaProjetos(); };
  }

  async function formProjeto(p = null) {
    const v = { status: 'ideia', ...(p || {}) };
    const fd = await dialogo({
      titulo: p ? 'Editar projeto' : 'Novo projeto',
      confirmar: 'Salvar',
      corpo: `
        ${campo('Nome do projeto', `<input name="nome" required maxlength="200" value="${esc(v.nome || '')}">`)}
        <div class="linha-campos">
          ${campo('Cliente', `<select name="cliente_id">${opcoesClientes(v.cliente_id)}</select>`)}
          ${campo('Etapa', `<select name="status">${opcoes(Object.entries(ROTULOS.projetos), v.status)}</select>`)}
        </div>
        <div class="linha-campos linha-campos--3">
          ${campo('Valor (R$)', `<input name="valor" inputmode="decimal" value="${v.valor ? valorCampo(v.valor) : ''}" data-moeda placeholder="0,00">`)}
          ${campo('Início', `<input type="date" name="inicio" value="${esc(v.inicio || '')}">`)}
          ${campo('Prazo', `<input type="date" name="prazo" value="${esc(v.prazo || '')}">`)}
        </div>
        ${campo('Descrição / anotações', `<textarea name="descricao" rows="4" maxlength="10000">${esc(v.descricao || '')}</textarea>`)}
        ${p ? `<button type="button" class="btn btn--perigo-texto" id="excluir-projeto">${icone('trash')}Excluir projeto</button>` : ''}`,
      aoAbrir: (dlg) => {
        const b = $('#excluir-projeto', dlg);
        if (b) b.addEventListener('click', async () => {
          dlg.close('cancelar');
          if (await confirmar('Excluir projeto', `Excluir “${p.nome}”?`)) { await api('projetos/' + p.id, { method: 'DELETE' }); aviso('Projeto excluído.'); telaProjetos(); }
        });
      },
    });
    if (!fd) return false;
    const corpo = Object.fromEntries(fd);
    corpo.valor = centavos(corpo.valor);
    try {
      p ? await api('projetos/' + p.id, { method: 'PUT', body: corpo }) : await api('projetos', { method: 'POST', body: corpo });
      await recarregarProjetos();
      aviso(p ? 'Projeto atualizado.' : 'Projeto criado.');
      return true;
    } catch (e) { aviso(e.message, 'erro'); return false; }
  }

  // ================================================================ PROPOSTAS
  async function telaPropostas() {
    const vez = seq;
    const lista = await api('propostas');
    if (vez !== seq) throw new Cancelado();
    topo('Propostas', 'Visão. Execução. Resultado.', `<a class="btn btn--primario" href="#/propostas/nova">${icone('plus')}<span>Proposta</span></a>`);
    const area = limparOuvintes(vez);
    area.innerHTML = lista.length ? `<ul class="docs">${lista.map((p) => `
      <li><a class="doc-linha" href="#/propostas/${p.id}">
        <span class="doc-linha__num">${esc(p.numero)}</span>
        <span class="doc-linha__titulo"><strong>${esc(p.titulo)}</strong><small>${esc(p.cliente_nome || 'Sem cliente')} · ${data(p.data)}</small></span>
        <b class="doc-linha__valor">${moeda(p.total)}</b>
        ${chip('propostas', p.status)}
      </a></li>`).join('')}</ul>`
      : `<div class="vazio vazio--grande">${icone('file-text')}<h2>Sua primeira proposta começa aqui.</h2><p>Monte itens, escopo e condições. O PDF sai no seu timbrado.</p><a class="btn btn--primario" href="#/propostas/nova">${icone('plus')}Criar proposta</a></div>`;
  }

  function textoApresentacao(cliente) {
    return `Olá${cliente ? ', ' + cliente.nome.split(' ')[0] : ''}! Obrigado pela confiança e pela conversa.

Esta proposta reúne o que entendi do seu momento e o caminho que sugiro para chegar ao resultado: tecnologia que funciona, com identidade própria e foco no que importa para o seu negócio.`;
  }

  async function telaProposta(id, q) {
    const vez = seq;
    await recarregarClientes();
    let p;
    if (id === 'nova') {
      p = {
        id: null, numero: 'Nova', titulo: '', status: 'rascunho', data: hojeISO(), cliente_id: q.get('cliente') ? Number(q.get('cliente')) : null,
        dados: { apresentacao: '', escopo: '', itens: [{ descricao: '', detalhe: '', qtd: 1, valor: 0 }], desconto: 0, prazo: '', pagamento: '50% na aprovação da proposta e 50% na entrega.', validade: estado.empresa.validadePadrao || 15, observacoes: '', proximos: '1. Aprovação desta proposta\n2. Assinatura do contrato e pagamento da entrada\n3. Reunião de diagnóstico e início do projeto' },
      };
    } else {
      p = await api('propostas/' + Number(id));
      p.dados = JSON.parse(p.dados || '{}');
      p.dados.itens = p.dados.itens || [];
    }
    const d = p.dados;
    if (vez !== seq) throw new Cancelado();
    topo(p.id ? p.numero : 'Nova proposta', p.id ? (p.cliente_nome || 'Sem cliente') : 'Rascunho', `
      <a class="btn btn--fantasma" href="#/propostas">${icone('arrow-left')}<span class="so-largo">Propostas</span></a>`);

    const area = limparOuvintes(vez);
    area.innerHTML = `
      <form class="editor" id="form-prop" novalidate>
        <div class="editor__principal">
          <section class="bloco">
            <h3 class="bloco__titulo">Para quem</h3>
            <div class="linha-campos">
              ${campo('Cliente', `<div class="com-botao"><select name="cliente_id">${opcoesClientes(p.cliente_id)}</select><button type="button" class="btn-icone" id="novo-cli" aria-label="Cadastrar cliente">${icone('plus')}</button></div>`)}
              ${campo('Data', `<input type="date" name="data" value="${esc(p.data)}" required>`)}
            </div>
            ${campo('Título do projeto', `<input name="titulo" required maxlength="200" value="${esc(p.titulo)}" placeholder="Ex.: Novo site e sistema de reservas">`)}
          </section>

          <section class="bloco">
            <h3 class="bloco__titulo">Contexto e escopo</h3>
            ${campo('Contexto / apresentação', `<textarea name="apresentacao" rows="5" placeholder="Por que este projeto, qual problema resolve…">${esc(d.apresentacao)}</textarea>`)}
            <p class="dica">Dica: comece linhas com “- ” para listas e use **texto** para negrito.</p>
            ${campo('Escopo', `<textarea name="escopo" rows="7" placeholder="- Página inicial com…&#10;- Painel administrativo…">${esc(d.escopo)}</textarea>`)}
          </section>

          <section class="bloco">
            <h3 class="bloco__titulo">Itens e investimento</h3>
            <div class="pacotes" aria-label="Adicionar item pronto">
              ${PACOTES.map((k, i) => `<button type="button" class="pacote" data-pacote="${i}">${icone('plus')}${esc(k.descricao)}</button>`).join('')}
            </div>
            <div id="itens" class="itens"></div>
            <button type="button" class="btn btn--fantasma" id="add-item">${icone('plus')}Item em branco</button>
          </section>

          <section class="bloco">
            <h3 class="bloco__titulo">Condições</h3>
            <div class="linha-campos">
              ${campo('Prazo de execução', `<input name="prazo" maxlength="300" value="${esc(d.prazo)}" placeholder="Ex.: 30 dias úteis">`)}
              ${campo('Validade (dias)', `<input type="number" name="validade" min="1" max="365" value="${esc(d.validade)}">`)}
            </div>
            ${campo('Condições de pagamento', `<textarea name="pagamento" rows="2">${esc(d.pagamento)}</textarea>`)}
            ${campo('Observações', `<textarea name="observacoes" rows="3" placeholder="O que não está incluso, garantias, requisitos…">${esc(d.observacoes)}</textarea>`)}
            ${campo('Próximos passos', `<textarea name="proximos" rows="3">${esc(d.proximos)}</textarea>`)}
          </section>
        </div>

        <aside class="editor__lateral">
          <div class="resumo">
            <p class="resumo__rotulo">Investimento total</p>
            <p class="resumo__total" id="total">R$ 0,00</p>
            <p class="resumo__extenso" id="total-extenso"></p>
            <div class="resumo__linha"><span>Subtotal</span><span id="subtotal">R$ 0,00</span></div>
            ${campo('Desconto (R$)', `<input name="desconto" inputmode="decimal" data-moeda value="${d.desconto ? valorCampo(d.desconto) : ''}" placeholder="0,00">`)}
            ${campo('Situação', `<select name="status">${opcoes(Object.entries(ROTULOS.propostas), p.status)}</select>`)}
            <div class="resumo__acoes">
              <button type="submit" class="btn btn--primario btn--largo">${icone('check')}Salvar</button>
              <button type="button" class="btn btn--claro btn--largo" data-acao="pdf">${icone('printer')}Ver no timbrado / PDF</button>
              ${p.id ? `
              <button type="button" class="btn btn--fantasma btn--largo" data-acao="whats">${icone('send')}Enviar pelo WhatsApp</button>
              <button type="button" class="btn btn--fantasma btn--largo" data-acao="contrato">${icone('signature')}Gerar contrato</button>
              <button type="button" class="btn btn--fantasma btn--largo" data-acao="financeiro">${icone('wallet')}Lançar no financeiro</button>
              <button type="button" class="btn btn--fantasma btn--largo" data-acao="duplicar">${icone('copy')}Duplicar</button>
              <button type="button" class="btn btn--perigo-texto" data-acao="excluir">${icone('trash')}Excluir proposta</button>` : ''}
            </div>
          </div>
        </aside>
      </form>
      <div class="editor__barra">
        <p><small>Total</small><b id="barra-total">R$ 0,00</b></p>
        <button type="button" class="btn btn--claro" data-acao="pdf" aria-label="Ver no timbrado e gerar PDF">${icone('printer')}<span>PDF</span></button>
        <button type="submit" form="form-prop" class="btn btn--primario">${icone('check')}<span>Salvar</span></button>
      </div>`;
    document.body.classList.add('com-barra');

    const form = $('#form-prop', area);
    const itensEl = $('#itens', area);
    let itens = d.itens.length ? d.itens.map((i) => ({ ...i })) : [];

    function desenharItens() {
      itensEl.innerHTML = itens.map((i, n) => `
        <div class="item" data-i="${n}">
          <span class="item__n">${String(n + 1).padStart(2, '0')}</span>
          <div class="item__campos">
            ${campo('Item', `<input data-k="descricao" value="${esc(i.descricao)}" maxlength="200" placeholder="Descrição">`)}
            ${campo('Detalhe', `<input data-k="detalhe" value="${esc(i.detalhe || '')}" maxlength="400" placeholder="Opcional">`)}
            <div class="linha-campos linha-campos--item">
              ${campo('Qtd.', `<input data-k="qtd" type="number" min="1" step="1" value="${esc(i.qtd || 1)}">`)}
              ${campo('Valor unitário', `<input data-k="valor" inputmode="decimal" data-moeda value="${i.valor ? valorCampo(i.valor) : ''}" placeholder="0,00">`)}
            </div>
          </div>
          <button type="button" class="btn-icone btn-icone--perigo" data-remover="${n}" aria-label="Remover item ${n + 1}">${icone('trash')}</button>
        </div>`).join('') || '<p class="vazio-curto">Nenhum item. Use os atalhos acima.</p>';
      calcular();
    }
    function calcular() {
      const sub = itens.reduce((s, i) => s + (Number(i.valor) || 0) * (Number(i.qtd) || 1), 0);
      const desc = centavos(form.desconto.value);
      const tot = Math.max(sub - desc, 0);
      $('#subtotal', area).textContent = moeda(sub);
      $('#total', area).textContent = moeda(tot);
      $('#barra-total', area).textContent = moeda(tot);
      $('#total-extenso', area).textContent = U.extenso(tot);
      return { sub, desc, tot };
    }
    itensEl.addEventListener('input', (e) => {
      const el = e.target; const n = Number(el.closest('.item').dataset.i); const k = el.dataset.k;
      if (!k) return;
      itens[n][k] = k === 'valor' ? centavos(el.value) : k === 'qtd' ? Math.max(1, Number(el.value) || 1) : el.value;
      calcular();
    });
    form.desconto.addEventListener('input', calcular);
    desenharItens();

    const coletar = () => {
      const f = Object.fromEntries(new FormData(form));
      const { tot, desc } = calcular();
      return {
        cliente_id: f.cliente_id || null, titulo: f.titulo.trim(), data: f.data, status: f.status, total: tot,
        dados: { apresentacao: f.apresentacao, escopo: f.escopo, itens: itens.filter((i) => i.descricao.trim() || i.valor), desconto: desc, prazo: f.prazo, pagamento: f.pagamento, validade: Number(f.validade) || 15, observacoes: f.observacoes, proximos: f.proximos },
      };
    };

    async function salvar(silencioso = false) {
      const corpo = coletar();
      if (!corpo.titulo) { aviso('Dê um título para a proposta.', 'erro'); form.titulo.focus(); return null; }
      if (!corpo.dados.apresentacao.trim() && corpo.cliente_id) {
        corpo.dados.apresentacao = textoApresentacao(clientePorId(corpo.cliente_id));
        form.apresentacao.value = corpo.dados.apresentacao;
      }
      const salvo = p.id ? await api('propostas/' + p.id, { method: 'PUT', body: corpo }) : await api('propostas', { method: 'POST', body: corpo });
      if (!silencioso) aviso('Proposta salva.');
      if (!p.id) { history.replaceState(null, '', '#/propostas/' + salvo.id); await telaProposta(String(salvo.id), new URLSearchParams()); return salvo; }
      Object.assign(p, salvo);
      $('#topo-sobre').textContent = salvo.cliente_nome || 'Sem cliente';
      return salvo;
    }

    form.addEventListener('submit', (e) => { e.preventDefault(); salvar().catch((er) => aviso(er.message, 'erro')); });

    ligar(area, async (ev) => {
      const t = ev.target.closest('button'); if (!t) return;
      if (t.id === 'add-item') { itens.push({ descricao: '', detalhe: '', qtd: 1, valor: 0 }); desenharItens(); $$('.item input[data-k=descricao]', itensEl).pop().focus(); return; }
      if (t.dataset.pacote !== undefined) {
        const k = PACOTES[Number(t.dataset.pacote)];
        const vazioIdx = itens.findIndex((i) => !i.descricao.trim() && !i.valor);
        const novo = { descricao: k.descricao, detalhe: k.detalhe, qtd: 1, valor: 0 };
        if (vazioIdx >= 0) itens[vazioIdx] = novo; else itens.push(novo);
        desenharItens();
        $$('.item input[data-k=valor]', itensEl)[vazioIdx >= 0 ? vazioIdx : itens.length - 1].focus();
        return;
      }
      if (t.dataset.remover !== undefined) { itens.splice(Number(t.dataset.remover), 1); desenharItens(); return; }
      if (t.id === 'novo-cli') {
        const c = await formCliente();
        if (c) { form.cliente_id.innerHTML = opcoesClientes(c.id); }
        return;
      }
      const acao = t.dataset.acao;
      if (!acao) return;
      if (acao === 'excluir') {
        if (await confirmar('Excluir proposta', `Excluir ${p.numero}? Isso não pode ser desfeito.`)) {
          await api('propostas/' + p.id, { method: 'DELETE' }); aviso('Proposta excluída.'); location.hash = '#/propostas';
        }
        return;
      }
      const salvo = await salvar(true);
      if (!salvo) return;
      const cliente = clientePorId(salvo.cliente_id);
      if (acao === 'pdf') Doc.abrir(Doc.proposta(salvo, cliente, estado.empresa), `${salvo.numero} - ${cliente ? cliente.nome : 'Proposta'} - ${salvo.titulo}`);
      if (acao === 'contrato') location.hash = `#/contratos/novo?proposta=${salvo.id}`;
      if (acao === 'duplicar') {
        const copia = await api('propostas', { method: 'POST', body: { ...coletar(), titulo: salvo.titulo + ' (cópia)', status: 'rascunho', data: hojeISO() } });
        aviso('Cópia criada.'); location.hash = '#/propostas/' + copia.id;
      }
      if (acao === 'whats') {
        const tel = cliente && cliente.telefone ? cliente.telefone.replace(/\D/g, '') : '';
        const msg = `Olá${cliente ? ', ' + cliente.nome.split(' ')[0] : ''}! Segue a proposta ${salvo.numero} — ${salvo.titulo}, no valor de ${moeda(salvo.total)}. Fico à disposição para qualquer dúvida.`;
        if (!salvo.status || salvo.status === 'rascunho') { await api('propostas/' + salvo.id, { method: 'PUT', body: { status: 'enviada' } }); form.status.value = 'enviada'; }
        window.open(`https://wa.me/${tel ? (tel.length <= 11 ? '55' + tel : tel) : ''}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
        aviso('Anexe o PDF da proposta na conversa.');
      }
      if (acao === 'financeiro') await lancarProposta(salvo, cliente);
    });
  }

  async function lancarProposta(p, cliente) {
    const fd = await dialogo({
      titulo: 'Lançar no financeiro',
      confirmar: 'Criar lançamentos',
      corpo: `
        <p class="dialogo__texto">Cria as entradas de <strong>${moeda(p.total)}</strong> como pendentes, divididas em parcelas.</p>
        <div class="linha-campos">
          ${campo('Parcelas', `<input type="number" name="n" min="1" max="24" value="2" required>`)}
          ${campo('1º vencimento', `<input type="date" name="venc" value="${hojeISO()}" required>`)}
        </div>
        ${campo('Categoria', `<select name="categoria">${opcoes(CATEGORIAS.receita.map((c) => [c, c]), 'Sites')}</select>`)}`,
    });
    if (!fd) return;
    const n = Math.min(Math.max(Number(fd.get('n')) || 1, 1), 24);
    const base = Math.floor(p.total / n);
    for (let i = 0; i < n; i++) {
      const valor = i === n - 1 ? p.total - base * (n - 1) : base;
      const [a, m, d] = fd.get('venc').split('-').map(Number);
      const dt = new Date(Date.UTC(a, m - 1 + i, 1));
      const ultimo = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
      dt.setUTCDate(Math.min(d, ultimo));
      await api('lancamentos', { method: 'POST', body: {
        tipo: 'receita', descricao: `${p.titulo}${n > 1 ? ` (${i + 1}/${n})` : ''}`, valor, vencimento: dt.toISOString().slice(0, 10),
        status: 'pendente', categoria: fd.get('categoria'), cliente_id: p.cliente_id || null, observacoes: `Origem: ${p.numero}`,
      } });
    }
    aviso(`${n} ${n === 1 ? 'lançamento criado' : 'lançamentos criados'} no financeiro.`);
  }

  // ================================================================ CONTRATOS
  async function telaContratos() {
    const vez = seq;
    const lista = await api('contratos');
    if (vez !== seq) throw new Cancelado();
    topo('Contratos', 'Tudo claro, tudo assinado.', `<a class="btn btn--primario" href="#/contratos/novo">${icone('plus')}<span>Contrato</span></a>`);
    const area = limparOuvintes(vez);
    area.innerHTML = lista.length ? `<ul class="docs">${lista.map((c) => `
      <li><a class="doc-linha" href="#/contratos/${c.id}">
        <span class="doc-linha__num">${esc(c.numero)}</span>
        <span class="doc-linha__titulo"><strong>${esc(c.titulo)}</strong><small>${esc(c.cliente_nome || 'Sem cliente')} · ${data(c.data)}</small></span>
        <b class="doc-linha__valor">${moeda(c.valor)}</b>
        ${chip('contratos', c.status)}
      </a></li>`).join('')}</ul>`
      : `<div class="vazio vazio--grande">${icone('signature')}<h2>Nenhum contrato ainda.</h2><p>Gere a partir de uma proposta aprovada ou de um modelo.</p><a class="btn btn--primario" href="#/contratos/novo">${icone('plus')}Criar contrato</a></div>`;
  }

  async function telaContrato(id, q) {
    const vez = seq;
    await recarregarClientes();
    const propostas = await api('propostas');
    let c;
    let pre = { objeto: '', escopo: '', pagamento: '', prazo: '', inicio: '' };
    if (id === 'novo') {
      c = { id: null, numero: 'Novo', titulo: 'Contrato de prestação de serviços', status: 'rascunho', data: hojeISO(), valor: 0, modelo: 'sistema', cliente_id: null, proposta_id: null, conteudo: '' };
      const pid = Number(q.get('proposta'));
      if (pid) {
        const p = await api('propostas/' + pid);
        const d = JSON.parse(p.dados || '{}');
        c.proposta_id = p.id; c.cliente_id = p.cliente_id; c.valor = p.total;
        c.titulo = `Contrato — ${p.titulo}`;
        pre = { objeto: p.titulo, escopo: [d.escopo, ...(d.itens || []).map((i) => `- ${i.descricao}${i.detalhe ? ': ' + i.detalhe : ''}`)].filter(Boolean).join('\n'), pagamento: d.pagamento || '', prazo: d.prazo || '', inicio: '' };
        c.modelo = /site|landing|página/i.test(p.titulo) ? 'site' : 'sistema';
      }
    } else {
      c = await api('contratos/' + Number(id));
    }
    if (vez !== seq) throw new Cancelado();
    topo(c.id ? c.numero : 'Novo contrato', c.id ? (c.cliente_nome || 'Sem cliente') : 'Rascunho', `<a class="btn btn--fantasma" href="#/contratos">${icone('arrow-left')}<span class="so-largo">Contratos</span></a>`);
    const area = limparOuvintes(vez);
    const modelos = Object.entries(estado.modelos).map(([k, m]) => [k, m.nome]);
    area.innerHTML = `
      <form class="editor" id="form-ct" novalidate>
        <div class="editor__principal">
          <section class="bloco">
            <h3 class="bloco__titulo">Dados</h3>
            <div class="linha-campos">
              ${campo('Cliente (contratante)', `<select name="cliente_id">${opcoesClientes(c.cliente_id)}</select>`)}
              ${campo('Proposta de origem', `<select name="proposta_id">${opcoes(propostas.map((p) => [p.id, `${p.numero} — ${p.titulo}`]), c.proposta_id, 'Nenhuma')}</select>`)}
            </div>
            ${campo('Título', `<input name="titulo" required maxlength="200" value="${esc(c.titulo)}">`)}
            <div class="linha-campos">
              ${campo('Data', `<input type="date" name="data" value="${esc(c.data)}" required>`)}
              ${campo('Valor (R$)', `<input name="valor" inputmode="decimal" data-moeda value="${c.valor ? valorCampo(c.valor) : ''}" placeholder="0,00">`)}
            </div>
          </section>

          <details class="bloco bloco--gerador" ${c.conteudo ? '' : 'open'}>
            <summary><h3 class="bloco__titulo">Gerar pelo modelo</h3><span>preenche as cláusulas com os dados do cliente e do seu timbrado</span></summary>
            ${campo('Modelo', `<select name="modelo">${opcoes(modelos, c.modelo)}</select>`)}
            ${campo('Objeto', `<input name="g_objeto" maxlength="300" value="${esc(pre.objeto)}" placeholder="Ex.: site institucional da Pousada Serra">`)}
            ${campo('Escopo', `<textarea name="g_escopo" rows="5" placeholder="- Item 1&#10;- Item 2">${esc(pre.escopo)}</textarea>`)}
            <div class="linha-campos">
              ${campo('Prazo / vigência', `<input name="g_prazo" maxlength="200" value="${esc(pre.prazo)}" placeholder="Ex.: 30 dias úteis">`)}
              ${campo('Início', `<input type="date" name="g_inicio" value="${esc(pre.inicio)}">`)}
            </div>
            ${campo('Forma de pagamento', `<textarea name="g_pagamento" rows="2">${esc(pre.pagamento)}</textarea>`)}
            <button type="button" class="btn btn--claro" data-acao="gerar">${icone('signature')}Gerar cláusulas</button>
          </details>

          <section class="bloco">
            <h3 class="bloco__titulo">Texto do contrato</h3>
            <p class="dica">Edite livremente. “## ” cria um título de cláusula; “1. ” numera; **texto** destaca.</p>
            <textarea name="conteudo" class="contrato-texto" rows="22" aria-label="Texto do contrato">${esc(c.conteudo)}</textarea>
          </section>
        </div>
        <aside class="editor__lateral">
          <div class="resumo">
            <p class="resumo__rotulo">Valor do contrato</p>
            <p class="resumo__total" id="ct-total">${moeda(c.valor)}</p>
            ${campo('Situação', `<select name="status">${opcoes(Object.entries(ROTULOS.contratos), c.status)}</select>`)}
            <div class="resumo__acoes">
              <button type="submit" class="btn btn--primario btn--largo">${icone('check')}Salvar</button>
              <button type="button" class="btn btn--claro btn--largo" data-acao="pdf">${icone('printer')}Ver no timbrado / PDF</button>
              ${c.id ? `<button type="button" class="btn btn--perigo-texto" data-acao="excluir">${icone('trash')}Excluir contrato</button>` : ''}
            </div>
          </div>
        </aside>
      </form>
      <div class="editor__barra">
        <p><small>Valor</small><b id="barra-total">${moeda(c.valor)}</b></p>
        <button type="button" class="btn btn--claro" data-acao="pdf" aria-label="Ver no timbrado e gerar PDF">${icone('printer')}<span>PDF</span></button>
        <button type="submit" form="form-ct" class="btn btn--primario">${icone('check')}<span>Salvar</span></button>
      </div>`;
    document.body.classList.add('com-barra');

    const form = $('#form-ct', area);
    form.valor.addEventListener('input', () => {
      const v = moeda(centavos(form.valor.value));
      $('#ct-total', area).textContent = v;
      $('#barra-total', area).textContent = v;
    });
    form.proposta_id.addEventListener('change', async () => {
      if (!form.proposta_id.value) return;
      const p = await api('propostas/' + form.proposta_id.value);
      const d = JSON.parse(p.dados || '{}');
      if (p.cliente_id) form.cliente_id.value = p.cliente_id;
      form.valor.value = valorCampo(p.total); $('#ct-total', area).textContent = moeda(p.total);
      form.g_objeto.value = p.titulo;
      form.g_escopo.value = [d.escopo, ...(d.itens || []).map((i) => `- ${i.descricao}${i.detalhe ? ': ' + i.detalhe : ''}`)].filter(Boolean).join('\n');
      form.g_prazo.value = d.prazo || ''; form.g_pagamento.value = d.pagamento || '';
      aviso('Dados da proposta carregados. Gere as cláusulas.');
    });

    const coletar = () => {
      const f = Object.fromEntries(new FormData(form));
      return { cliente_id: f.cliente_id || null, proposta_id: f.proposta_id || null, titulo: f.titulo.trim(), data: f.data, valor: centavos(f.valor), modelo: f.modelo, status: f.status, conteudo: f.conteudo };
    };

    async function salvar(silencioso = false) {
      const corpo = coletar();
      if (!corpo.titulo) { aviso('Dê um título ao contrato.', 'erro'); return null; }
      const salvo = c.id ? await api('contratos/' + c.id, { method: 'PUT', body: corpo }) : await api('contratos', { method: 'POST', body: corpo });
      if (!silencioso) aviso('Contrato salvo.');
      if (!c.id) { history.replaceState(null, '', '#/contratos/' + salvo.id); c = salvo; $('#topo-titulo').textContent = salvo.numero; document.title = `${salvo.numero} · Central Emannuel`;
        const acoes = $('.resumo__acoes', area);
        if (!$('[data-acao=excluir]', acoes)) acoes.insertAdjacentHTML('beforeend', `<button type="button" class="btn btn--perigo-texto" data-acao="excluir">${icone('trash')}Excluir contrato</button>`);
      } else c = salvo;
      $('#topo-sobre').textContent = salvo.cliente_nome || 'Sem cliente';
      return salvo;
    }
    form.addEventListener('submit', (e) => { e.preventDefault(); salvar().catch((er) => aviso(er.message, 'erro')); });

    ligar(area, async (ev) => {
      const t = ev.target.closest('[data-acao]'); if (!t) return;
      const acao = t.dataset.acao;
      if (acao === 'gerar') {
        if (form.conteudo.value.trim() && !(await confirmar('Substituir texto', 'Gerar novamente substitui o texto atual do contrato.', 'Substituir'))) return;
        const f = Object.fromEntries(new FormData(form));
        const vars = Doc.variaveisContrato({
          cliente: clientePorId(f.cliente_id), empresa: estado.empresa, objeto: f.g_objeto, escopo: f.g_escopo,
          valor: centavos(f.valor), pagamento: f.g_pagamento, prazo: f.g_prazo, inicio: f.g_inicio, dataDoc: f.data,
        });
        form.conteudo.value = Doc.preencher(estado.modelos[f.modelo].texto, vars);
        if (/^Contrato de prestação de serviços$/i.test(form.titulo.value) || !form.titulo.value) form.titulo.value = `Contrato de ${estado.modelos[f.modelo].nome.toLowerCase()}`;
        const faltas = (form.conteudo.value.match(/_{6,}/g) || []).length;
        aviso(faltas ? `Cláusulas geradas. ${faltas} ${faltas === 1 ? 'campo ficou' : 'campos ficaram'} em branco (___) — complete o cadastro.` : 'Cláusulas geradas.', faltas ? 'erro' : 'ok');
        form.conteudo.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (acao === 'excluir') {
        if (await confirmar('Excluir contrato', `Excluir ${c.numero}? Isso não pode ser desfeito.`)) { await api('contratos/' + c.id, { method: 'DELETE' }); aviso('Contrato excluído.'); location.hash = '#/contratos'; }
        return;
      }
      if (acao === 'pdf') {
        if (!form.conteudo.value.trim()) { aviso('Gere ou escreva o texto do contrato primeiro.', 'erro'); return; }
        const salvo = await salvar(true); if (!salvo) return;
        const cliente = clientePorId(salvo.cliente_id);
        Doc.abrir(Doc.contrato(salvo, cliente, estado.empresa), `${salvo.numero} - ${cliente ? cliente.nome : 'Contrato'}`);
      }
    });
  }

  // ================================================================ CONFIGURAÇÕES
  async function telaConfig() {
    const vez = seq;
    estado.empresa = await api('empresa');
    const e = estado.empresa;
    if (vez !== seq) throw new Cancelado();
    topo('Configurações', 'Seu timbrado, seus modelos, seu acesso');
    const area = limparOuvintes(vez);
    const modelos = Object.entries(estado.modelos);
    area.innerHTML = `
      <div class="config">
        <form class="bloco" id="form-empresa">
          <h3 class="bloco__titulo">Timbrado e dados profissionais</h3>
          <p class="dica">Aparecem no cabeçalho, no rodapé e nas cláusulas de propostas, contratos e recibos.</p>
          <div class="previa-timbre" id="previa-timbre"></div>
          <div class="linha-campos">
            ${campo('Nome no timbrado', `<input name="nome" maxlength="120" value="${esc(e.nome)}" required>`)}
            ${campo('Nome para assinatura', `<input name="assinatura" maxlength="120" value="${esc(e.assinatura)}">`)}
          </div>
          ${campo('Atividade (linha abaixo do nome)', `<input name="titulo" maxlength="120" value="${esc(e.titulo)}">`)}
          <div class="linha-campos">
            ${campo('Tipo de documento', `<select name="tipoDocumento">${opcoes([['CPF', 'CPF'], ['CNPJ', 'CNPJ']], e.tipoDocumento)}</select>`)}
            ${campo('Número', `<input name="documento" inputmode="numeric" maxlength="18" value="${esc(e.documento)}" data-doc>`)}
          </div>
          <div class="linha-campos">
            ${campo('Telefone', `<input name="telefone" type="tel" maxlength="16" value="${esc(e.telefone)}" data-tel>`)}
            ${campo('E-mail', `<input name="email" type="email" maxlength="160" value="${esc(e.email)}">`)}
          </div>
          <div class="linha-campos">
            ${campo('Instagram', `<input name="instagram" maxlength="80" value="${esc(e.instagram)}">`)}
            ${campo('Site', `<input name="site" maxlength="120" value="${esc(e.site)}" placeholder="seudominio.com">`)}
          </div>
          ${campo('Endereço', `<input name="endereco" maxlength="300" value="${esc(e.endereco)}">`)}
          <div class="linha-campos linha-campos--3">
            ${campo('Cidade', `<input name="cidade" maxlength="100" value="${esc(e.cidade)}">`)}
            ${campo('UF', `<input name="uf" maxlength="2" value="${esc(e.uf)}">`)}
            ${campo('CEP', `<input name="cep" maxlength="9" value="${esc(e.cep)}">`)}
          </div>
          <div class="linha-campos">
            ${campo('Chave PIX', `<input name="pix" maxlength="140" value="${esc(e.pix)}">`)}
            ${campo('Foro (comarca)', `<input name="foro" maxlength="120" value="${esc(e.foro)}">`)}
          </div>
          <div class="linha-campos">
            ${campo('Lema na faixa lateral', `<input name="lema" maxlength="80" value="${esc(e.lema)}">`)}
            ${campo('Validade padrão da proposta (dias)', `<input type="number" name="validadePadrao" min="1" max="365" value="${esc(e.validadePadrao)}">`)}
          </div>
          <button class="btn btn--primario" type="submit">${icone('check')}Salvar timbrado</button>
        </form>

        <div class="config__col">
          <form class="bloco" id="form-modelos">
            <h3 class="bloco__titulo">Modelos de contrato</h3>
            <p class="dica">Variáveis: {{contratante_qualificacao}}, {{contratada_qualificacao}}, {{objeto}}, {{escopo}}, {{valor}}, {{valor_extenso}}, {{pagamento}}, {{prazo}}, {{inicio}}, {{foro}}, {{cidade}}, {{data_extenso}}, {{pix}}.</p>
            ${campo('Modelo', `<select name="chave">${opcoes(modelos.map(([k, m]) => [k, m.nome]), 'sistema')}</select>`)}
            ${campo('Texto', `<textarea name="texto" rows="14" class="contrato-texto"></textarea>`)}
            <div class="botoes">
              <button class="btn btn--primario" type="submit">${icone('check')}Salvar modelo</button>
              <button class="btn btn--fantasma" type="button" data-acao="restaurar">Restaurar original</button>
            </div>
          </form>

          <form class="bloco" id="form-senha">
            <h3 class="bloco__titulo">Senha de acesso</h3>
            <input type="text" name="username" value="emannuel.dev" autocomplete="username" hidden>
            ${campo('Senha atual', `<input type="password" name="atual" autocomplete="current-password" required>`)}
            ${campo('Nova senha (mín. 10 caracteres)', `<input type="password" name="nova" autocomplete="new-password" minlength="10" required>`)}
            <button class="btn btn--claro" type="submit">Trocar senha</button>
          </form>

          <section class="bloco">
            <h3 class="bloco__titulo">Cópia de segurança</h3>
            <p class="dica">Baixe tudo (clientes, financeiro, propostas, contratos e configurações) em um arquivo JSON. Guarde fora do servidor.</p>
            <a class="btn btn--claro" href="/api/backup" download>${icone('download')}Baixar backup</a>
          </section>
        </div>
      </div>`;

    const fe = $('#form-empresa', area);
    const previa = () => {
      const dados = { ...e, ...Object.fromEntries(new FormData(fe)) };
      const caixa = $('#previa-timbre', area);
      caixa.innerHTML = Doc.moldura({ tipo: 'Proposta comercial', numero: 'PROP-' + hojeISO().slice(0, 4) + '-001', dataDoc: hojeISO(), empresa: dados, corpo: '', classe: 'folha--mini' });
      ajustarMini();
    };
    // a miniatura do cabeçalho acompanha a largura do cartão
    const ajustarMini = () => {
      const caixa = $('#previa-timbre', area); const f = caixa && caixa.querySelector('.folha');
      if (!f) return;
      f.style.zoom = '';
      f.style.zoom = String(Math.min(1, caixa.clientWidth / f.offsetWidth));
    };
    window.addEventListener('resize', ajustarMini);
    previa();
    fe.addEventListener('input', previa);
    fe.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try { estado.empresa = await api('empresa', { method: 'PUT', body: Object.fromEntries(new FormData(fe)) }); aviso('Timbrado salvo.'); }
      catch (er) { aviso(er.message, 'erro'); }
    });

    const fm = $('#form-modelos', area);
    const carregarModelo = () => { fm.texto.value = estado.modelos[fm.chave.value].texto; };
    carregarModelo();
    fm.chave.addEventListener('change', carregarModelo);
    const salvarModelos = async () => {
      const custom = {};
      for (const [k, m] of Object.entries(estado.modelos)) if (!MODELOS_PADRAO[k] || MODELOS_PADRAO[k].texto !== m.texto) custom[k] = m;
      await api('modelos', { method: 'PUT', body: custom });
    };
    fm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      estado.modelos[fm.chave.value] = { ...estado.modelos[fm.chave.value], texto: fm.texto.value };
      try { await salvarModelos(); aviso('Modelo salvo.'); } catch (er) { aviso(er.message, 'erro'); }
    });
    $('[data-acao=restaurar]', fm).addEventListener('click', async () => {
      const k = fm.chave.value;
      if (!MODELOS_PADRAO[k]) return;
      if (!(await confirmar('Restaurar modelo', 'Voltar este modelo ao texto original? Suas alterações nele serão perdidas.', 'Restaurar'))) return;
      estado.modelos[k] = { ...MODELOS_PADRAO[k] };
      carregarModelo();
      try { await salvarModelos(); aviso('Modelo restaurado.'); } catch (er) { aviso(er.message, 'erro'); }
    });

    $('#form-senha', area).addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries(new FormData(ev.target));
      try { await api('senha', { method: 'POST', body: f }); ev.target.reset(); aviso('Senha alterada. Outras sessões foram encerradas.'); }
      catch (er) { aviso(er.message, 'erro'); }
    });
  }

  // relógio da tela inicial
  setInterval(() => {
    const r = document.getElementById('relogio');
    if (r) r.textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }, 15000);

  iniciar();
})();
