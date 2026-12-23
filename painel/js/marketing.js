'use strict';
/* Aba Marketing: agenda de conteúdos, arquivos e pendências dos perfis atendidos. */
const Marketing = (() => {
  const { api, esc, icone, aviso, dialogo, confirmar, hojeISO, somarDias, MESES } = U;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const enc = encodeURIComponent;
  const STATUS = [['ideia', 'Ideia'], ['gravar', 'Falta gravar'], ['produzir', 'Falta produzir'], ['pronto', 'Pronto'], ['programado', 'Programado'], ['postado', 'Postado']];
  const TIPOS = ['Post', 'Carrossel', 'Reel', 'Story'];
  const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const FIXOS = [1, 3, 5, 0]; // dias de conteúdo fixo; os outros ficam para extras e stories
  const PEDACO = 3 * 1024 * 1024;
  let D = { perfis: [], itens: [], pendencias: [] };
  let perfil = ''; let anteriores = false; let ctx = null;

  // ------------------------------------------------------------ apoio
  const diaSem = (iso) => new Date(iso + 'T12:00:00').getDay();
  const num = (iso) => Number(iso.slice(8)); const mes = (iso) => MESES[Number(iso.slice(5, 7)) - 1];
  const hora = (h) => (h ? h.replace(/^0/, '').replace(':00', 'h').replace(':', 'h') : '');
  const quando = (it) => {
    const h0 = hojeISO();
    const d = it.data === h0 ? 'hoje' : it.data === somarDias(h0, 1) ? 'amanhã' : `${DIAS[diaSem(it.data)]}, ${num(it.data)} de ${mes(it.data)}`;
    return d + (it.hora ? ` às ${hora(it.hora)}` : '');
  };
  const nomeStatus = (s) => (STATUS.find((x) => x[0] === s) || ['', s])[1];
  const DESENHO = {
    ideia: '', gravar: '<path d="M8 8V3a5 5 0 0 1 5 5z"/>', produzir: '<path d="M8 3a5 5 0 0 1 0 10z"/>', pronto: '<circle cx="8" cy="8" r="4"/>',
    programado: '<path d="M8 4.2V8l2.6 1.8" class="mk-traco"/>', postado: '<path d="M4.6 8.2l2.3 2.3 4.6-4.9" class="mk-traco"/>',
  };
  const selo = (s) => `<svg class="mk-selo mk-selo--${s}" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" class="mk-aro"/>${DESENHO[s] || ''}</svg>`;
  const url = (a, baixar) => `/api/marketing/arquivo?p=${enc(a.p)}&v=${a.v}${baixar ? '&baixar=1' : ''}`;
  const mini = (a) => `/api/marketing/mini?p=${enc(a.p)}&v=${a.v}`;
  const oPerfil = (id) => D.perfis.find((p) => p.id === id) || { id, nome: id };
  const marca = (id) => (oPerfil(id).marca ? `<img class="mk-marca" src="/api/marketing/arquivo?p=${enc(oPerfil(id).marca)}" alt="${esc(oPerfil(id).nome)}">` : `<b>${esc(oPerfil(id).nome)}</b>`);
  const doPerfil = (x) => !perfil || x.perfil === perfil;
  const opcoes = (l, v) => l.map(([k, r]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(r)}</option>`).join('');
  const campo = (r, html) => `<label class="campo"><span>${r}</span>${html}</label>`;
  const troca = (it) => { const i = D.itens.findIndex((x) => x.id === it.id); if (i < 0) D.itens.push(it); else D.itens[i] = it; return it; };
  // erros de qualquer ação viram aviso na tela
  const tenta = (fn) => async (ev) => { try { await fn(ev); } catch (e) { aviso(e.message || 'Não foi possível concluir.', 'erro'); } };

  function barra(ativa) {
    const n = D.pendencias.filter((p) => !p.feito && doPerfil(p)).length;
    const aba = (rota, nome, chave) => `<a href="#/marketing${rota}"${ativa === chave ? ' aria-current="page"' : ''}>${nome}</a>`;
    return `<div class="mk-barra"><nav class="mk-abas" aria-label="Marketing">${aba('', 'Agenda', 'agenda')}${aba('/arquivos', 'Arquivos', 'arquivos')}${aba('/pendencias', `Pendências${n ? ` <b>${n}</b>` : ''}`, 'pendencias')}</nav>
      <div class="mk-perfis" role="group" aria-label="Perfil"><button type="button" data-perfil="" aria-pressed="${!perfil}">Todos</button>${D.perfis.map((p) => `<button type="button" data-perfil="${esc(p.id)}" aria-pressed="${perfil === p.id}">${esc(p.nome)}</button>`).join('')}</div></div>`;
  }
  const ligarPerfis = (area, fn) => $$('[data-perfil]', area).forEach((b) => { b.onclick = () => { perfil = b.dataset.perfil; fn(); }; });
  const botaoNovo = `<button class="btn btn--primario" type="button" data-acao="novo">${icone('plus')}<span>Conteúdo</span></button>`;
  const botaoLink = `<button class="btn btn--claro" type="button" data-acao="link" aria-label="Link para acompanhar">${icone('globe')}<span>Link</span></button>`;
  const ligarNovo = () => { $('#topo-acoes').onclick = (ev) => { if (ev.target.closest('[data-acao=novo]')) novo(); if (ev.target.closest('[data-acao=link]')) abrirLink(); }; };

  // Link público, só leitura, para os perfis acompanharem
  const abrirLink = tenta(async () => {
    let l = await api('marketing/link');
    const muda = async (acao) => { l = await api('marketing/link', { method: 'POST', body: { acao } }); };
    const endereco = () => `${location.origin}/acompanhar/${l.codigo}`;
    if (!l.ligado) {
      if (!(await dialogo({ titulo: 'Link para acompanhar', confirmar: 'Ligar o link', corpo: '<p class="dialogo__texto">Quem tiver o link vê a agenda, as artes, os vídeos, os roteiros e as legendas de todos os perfis, sem senha. Não vê as suas observações e não muda nada.</p>' }))) return;
      await muda('ligar'); aviso('Link ligado.');
    }
    const fd = await dialogo({ titulo: 'Link para acompanhar', confirmar: 'Copiar link', corpo: `${campo('Endereço', `<input id="mk-url" readonly value="${esc(endereco())}">`)}
      <p class="dialogo__texto">Só para ver e baixar. As suas observações não aparecem. Uma pendência só aparece se você marcar “No link”.</p>
      <div class="mk-linkacoes"><a class="link" href="${esc(endereco())}" target="_blank" rel="noopener">Abrir a página</a>
      <label><input type="radio" name="acao" value="" checked> Copiar este endereço</label><label><input type="radio" name="acao" value="trocar"> Criar outro endereço e cortar este</label><label><input type="radio" name="acao" value="desligar"> Desligar o link</label></div>`,
    aoAbrir: (d) => { const b = $('#dialogo-rodape .btn:last-child'); $$('[name=acao]', d).forEach((r) => { r.onchange = () => { b.textContent = { trocar: 'Criar outro', desligar: 'Desligar' }[r.value] || 'Copiar link'; }; }); } });
    if (!fd) return; const acao = fd.get('acao');
    if (acao) await muda(acao);
    if (acao === 'desligar') { aviso('Link desligado.'); return; }
    try { await navigator.clipboard.writeText(endereco()); aviso(acao ? 'Endereço novo copiado.' : 'Link copiado.'); } catch { aviso('Não deu para copiar sozinho. Abra de novo e copie o endereço.', 'erro'); }
  });

  // ------------------------------------------------------------ agenda
  function cartao(it) {
    const story = it.tipo === 'Story';
    const foto = story ? '' : it.capa ? `<img class="mk-foto" loading="lazy" src="${mini(it.capa)}" alt="">` : `<span class="mk-foto mk-foto--vazia">${esc(it.tipo)}</span>`;
    return `<a class="mk-item${story ? ' mk-item--story' : ''}" href="#/marketing/conteudo/${it.id}">${foto}<span class="mk-texto">
      <small>${marca(it.perfil)}${esc(it.tipo)} ${hora(it.hora)}</small><strong>${esc(it.titulo)}</strong>
      ${story && it.status === 'ideia' ? '' : `<small class="mk-sit">${selo(it.status)}${nomeStatus(it.status)}</small>`}</span></a>`;
  }
  function desenharAgenda(area) {
    const h0 = hojeISO(); const agora = new Date().toTimeString().slice(0, 5);
    const itens = D.itens.filter(doPerfil).sort((a, b) => (a.data + (a.hora || '99')).localeCompare(b.data + (b.hora || '99')));
    const fixos = itens.filter((i) => i.tipo !== 'Story');
    const passou = (i) => i.data < h0 || (i.data === h0 && i.hora && i.hora < agora);
    const atrasados = fixos.filter((i) => i.status !== 'postado' && passou(i));
    const prox = fixos.find((i) => i.status !== 'postado' && !passou(i));
    let html = barra('agenda');
    html += atrasados.map((i) => `<div class="mk-aviso"><p><strong>${esc(i.titulo)}</strong> era para ${quando(i)}, no perfil ${esc(oPerfil(i.perfil).nome)}. Já foi postado?</p><div class="botoes"><button class="btn btn--primario" type="button" data-postado="${i.id}">Sim, foi postado</button><a class="btn btn--fantasma" href="#/marketing/conteudo/${i.id}">Ver conteúdo</a></div></div>`).join('');
    if (prox) html += `<section class="mk-prox">${prox.capa ? `<img src="${mini(prox.capa)}" alt="">` : ''}<div><p>Próximo do ${esc(oPerfil(prox.perfil).nome)}: ${quando(prox)}</p><h2>${esc(prox.titulo)}</h2><p class="mk-sit">${selo(prox.status)}${nomeStatus(prox.status)}</p></div><a class="btn btn--claro" href="#/marketing/conteudo/${prox.id}">Abrir conteúdo</a></section>`;
    const segunda = (iso) => somarDias(iso, -((diaSem(iso) + 6) % 7));
    const datas = itens.map((i) => i.data).concat(h0).sort(); const estaSem = segunda(h0); const primeira = segunda(datas[0]);
    if (primeira < estaSem) html += `<button class="link mk-ant" type="button" data-ant>${anteriores ? 'Esconder semanas anteriores' : 'Ver semanas anteriores'}</button>`;
    for (let s = anteriores ? primeira : estaSem; s <= datas[datas.length - 1]; s = somarDias(s, 7)) {
      const f = somarDias(s, 6); const sem = fixos.filter((i) => i.data >= s && i.data <= f); const ok = sem.filter((i) => ['pronto', 'programado', 'postado'].includes(i.status)).length;
      html += `<section class="mk-semana"><h2>${num(s)}${mes(s) !== mes(f) ? ` de ${mes(s)}` : ''} a ${num(f)} de ${mes(f)}<small>${sem.length ? `${ok} de ${sem.length} prontos` : 'Sem conteúdo fixo'}</small></h2><div class="mk-dias">`;
      for (let k = 0; k < 7; k += 1) {
        const d = somarDias(s, k); const t = itens.filter((i) => i.data === d); const w = diaSem(d);
        html += `<div class="mk-dia${FIXOS.includes(w) ? '' : ' mk-dia--livre'}${d === h0 ? ' mk-dia--hoje' : ''}${d < h0 ? ' mk-dia--passou' : ''}${t.length ? '' : ' mk-dia--vazio'}"><header><span>${DIAS[w].slice(0, 3)}</span> <b>${num(d)}</b><button type="button" class="mk-mais" data-novo="${d}" aria-label="Novo conteúdo em ${DIAS[w]}, ${num(d)} de ${mes(d)}">${icone('plus')}</button></header><div>${t.map(cartao).join('')}</div></div>`;
      }
      html += '</div></section>';
    }
    area.innerHTML = html;
    ligarPerfis(area, () => desenharAgenda(area));
    const ant = $('[data-ant]', area); if (ant) ant.onclick = () => { anteriores = !anteriores; desenharAgenda(area); };
    $$('[data-novo]', area).forEach((b) => { b.onclick = () => novo(b.dataset.novo); });
    $$('[data-postado]', area).forEach((b) => { b.onclick = tenta(async () => { troca(await api(`marketing/item/${b.dataset.postado}`, { method: 'PUT', body: { status: 'postado' } })); aviso('Marcado como postado.'); desenharAgenda(area); }); });
  }
  const camposItem = (v) => `${campo('Título', `<input name="titulo" required maxlength="140" value="${esc(v.titulo)}">`)}
    <div class="linha-campos">${campo('Data', `<input type="date" name="data" required value="${esc(v.data)}">`)}${campo('Horário', `<input type="time" name="hora" value="${esc(v.hora)}">`)}
    ${campo('Tipo', `<select name="tipo">${opcoes(TIPOS.map((t) => [t, t]), v.tipo)}</select>`)}${campo('Perfil', `<select name="perfil">${opcoes(D.perfis.map((p) => [p.id, p.nome]), v.perfil)}</select>`)}</div>
    ${campo('Observação', `<textarea name="nota" rows="3" maxlength="2000">${esc(v.nota)}</textarea>`)}`;
  const novo = tenta(async (dia) => {
    const fd = await dialogo({ titulo: 'Novo conteúdo', confirmar: 'Criar conteúdo', corpo: camposItem({ titulo: '', data: typeof dia === 'string' ? dia : hojeISO(), hora: '12:00', tipo: 'Post', perfil: perfil || (D.perfis[0] || {}).id, nota: '' }) });
    if (!fd) return;
    const it = troca(await api('marketing/item', { method: 'POST', body: Object.fromEntries(fd) }));
    aviso('Conteúdo criado.'); location.hash = `#/marketing/conteudo/${it.id}`;
  });

  // ------------------------------------------------------------ conteúdo
  let pendente = null; // legenda ainda não gravada
  const gravarLegenda = async (extra = {}) => {
    if (!pendente) return; const { id, texto, fim } = pendente; clearTimeout(pendente.t); pendente = null;
    try {
      if (extra.keepalive) { fetch(`/api/marketing/item/${id}`, { method: 'PUT', keepalive: true, headers: { 'X-Painel': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ legenda: texto }) }); return; }
      const novoItem = await api(`marketing/item/${id}`, { method: 'PUT', body: { legenda: texto } }); troca(novoItem); fim('Legenda salva');
    } catch (e) { pendente = pendente || { id, texto, fim }; fim('A legenda não foi salva. Tente de novo.'); aviso(e.message, 'erro'); }
  };
  window.addEventListener('hashchange', () => gravarLegenda());
  document.addEventListener('visibilitychange', () => { if (document.hidden) gravarLegenda({ keepalive: true }); });

  function desenharItem(area, it) {
    const midia = it.arquivos.filter((a) => a.tipo === 'imagem' || a.tipo === 'video').sort((a, b) => (b.tipo === 'video') - (a.tipo === 'video'));
    const outros = it.arquivos.filter((a) => !midia.includes(a));
    const acoes = (a) => `<span class="mk-acoes"><a class="btn-icone" href="${url(a, 1)}" aria-label="Baixar ${esc(a.nome)}">${icone('download')}</a><button class="btn-icone btn-icone--perigo" type="button" data-remover="${esc(a.p)}" aria-label="Remover ${esc(a.nome)}">${icone('trash')}</button></span>`;
    area.innerHTML = `<a class="link mk-volta" href="#/marketing">${icone('arrow-left')} Agenda</a>
      <div class="mk-cab">${marca(it.perfil)}<div><p>${esc(it.tipo)}, ${quando(it)}</p><h2>${esc(it.titulo)}</h2></div></div>
      ${it.nota ? `<p class="mk-nota">${esc(it.nota)}</p>` : ''}
      <div class="mk-status" role="group" aria-label="Situação">${STATUS.map(([k, n]) => `<button type="button" data-st="${k}" aria-pressed="${k === it.status}">${selo(k)}${n}</button>`).join('')}</div>
      <div class="mk-duas"><section>
        ${midia.length ? `<div class="mk-midia" tabindex="0" aria-label="Artes e vídeos">${midia.map((a) => `<figure>${a.tipo === 'video' ? `<video src="${url(a)}" controls playsinline preload="metadata"${it.capa ? ` poster="${mini(it.capa)}"` : ''}></video>` : `<a href="${url(a)}" target="_blank" rel="noopener"><img src="${mini(a)}" alt="${esc(a.nome)}"></a>`}<figcaption><span>${esc(a.nome)}</span>${acoes(a)}</figcaption></figure>`).join('')}</div>` : ''}
        ${it.arquivos.length > 1 || (it.arquivos.length && it.legenda) ? `<a class="btn btn--claro mk-tudo" href="/api/marketing/zip/${it.id}">${icone('download')}Baixar tudo</a>` : ''}
        ${outros.length ? `<ul class="mk-outros">${outros.map((a) => `<li>${a.tipo === 'texto' ? `<details data-texto="${esc(url(a))}"><summary>${esc(a.nome)}</summary><pre>Carregando</pre></details>` : `<a class="link" href="${url(a)}" target="_blank" rel="noopener">${esc(a.nome)}</a>`}${acoes(a)}</li>`).join('')}</ul>` : ''}
        ${solta('Solte aqui a arte ou o vídeo')}
      </section><section class="mk-lado">
        <div class="bloco">${campo('Legenda', `<textarea id="mk-leg" rows="10" maxlength="5000" placeholder="Escreva a legenda deste conteúdo">${esc(it.legenda)}</textarea>`)}
          <div class="mk-legpe"><button class="btn btn--primario" type="button" id="mk-copiar"${it.legenda ? '' : ' disabled'}>${icone('copy')}Copiar legenda</button><span class="dica" id="mk-salva" role="status"></span></div></div>
        <form class="bloco" id="mk-form">${camposItem(it)}<div class="botoes"><button class="btn btn--claro">Salvar alterações</button><button class="btn--perigo-texto" type="button" id="mk-tirar">${icone('trash')}Tirar da agenda</button></div></form>
      </section></div>`;
    const recarrega = async () => { await gravarLegenda(); desenharItem(area, troca(await api(`marketing/item/${it.id}`))); };
    $$('[data-st]', area).forEach((b) => { b.onclick = tenta(async () => { const n = troca(await api(`marketing/item/${it.id}`, { method: 'PUT', body: { status: b.dataset.st } })); $$('[data-st]', area).forEach((x) => x.setAttribute('aria-pressed', x.dataset.st === n.status)); aviso(`Situação: ${nomeStatus(n.status)}.`); }); });
    const leg = $('#mk-leg', area); const salva = $('#mk-salva', area);
    leg.oninput = () => {
      if (pendente) clearTimeout(pendente.t);
      $('#mk-copiar', area).disabled = !leg.value; salva.textContent = 'Salvando';
      pendente = { id: it.id, texto: leg.value, fim: (t) => { salva.textContent = t; }, t: setTimeout(() => gravarLegenda(), 900) };
    };
    $('#mk-copiar', area).onclick = async () => { try { await navigator.clipboard.writeText(leg.value); } catch { leg.select(); document.execCommand('copy'); } aviso('Legenda copiada.'); };
    $('#mk-form', area).onsubmit = tenta(async (ev) => { ev.preventDefault(); const corpo = Object.fromEntries(new FormData(ev.target)); await gravarLegenda(); desenharItem(area, troca(await api(`marketing/item/${it.id}`, { method: 'PUT', body: corpo }))); aviso('Alterações salvas.'); });
    $('#mk-tirar', area).onclick = tenta(async () => {
      if (!(await confirmar('Tirar da agenda', `Tirar “${it.titulo}” da agenda? Os arquivos continuam guardados.`, 'Tirar da agenda'))) return;
      await gravarLegenda(); await api(`marketing/item/${it.id}`, { method: 'DELETE' }); aviso('Tirado da agenda.'); location.hash = '#/marketing';
    });
    ligarArquivos(area, `id=${it.id}`, recarrega);
  }

  // ------------------------------------------------------------ envio de arquivos (em pedaços)
  const solta = (t) => `<div class="mk-solta">${icone('upload')}<p>${t} ou <label>escolha um arquivo<input type="file" multiple></label></p></div>`;
  async function miniatura(f) {
    let fonte; let l; let a; let u;
    if (f.type.startsWith('image/')) { fonte = await createImageBitmap(f); l = fonte.width; a = fonte.height; }
    else if (f.type.startsWith('video/')) {
      u = URL.createObjectURL(f); fonte = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto', src: u });
      await new Promise((ok, nao) => { fonte.onloadeddata = () => { fonte.currentTime = Math.min(1, fonte.duration / 3 || 0); }; fonte.onseeked = ok; fonte.onerror = nao; setTimeout(nao, 8000); });
      l = fonte.videoWidth; a = fonte.videoHeight;
    } else return null;
    const e = Math.min(1, 720 / l, 1280 / a); const c = Object.assign(document.createElement('canvas'), { width: Math.round(l * e), height: Math.round(a * e) });
    const x = c.getContext('2d'); x.fillStyle = '#dfe8df'; x.fillRect(0, 0, c.width, c.height); x.drawImage(fonte, 0, 0, c.width, c.height);
    if (u) URL.revokeObjectURL(u);
    return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.84));
  }
  const manda = async (caminho, corpo) => {
    const r = await fetch(`/api/marketing/${caminho}`, { method: 'POST', credentials: 'same-origin', headers: { 'X-Painel': '1', 'Content-Type': 'application/octet-stream' }, body: corpo });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) window.dispatchEvent(new CustomEvent('sessao-expirada'));
    if (!r.ok) throw new Error(j.erro || 'O envio falhou. Confira a internet e tente de novo.');
    return j;
  };
  function ligarArquivos(area, alvo, fim) {
    $$('details[data-texto]', area).forEach((d) => { d.ontoggle = tenta(async () => { if (d.open) $('pre', d).textContent = (await (await fetch(d.dataset.texto)).text()).replace(/^\uFEFF/, ''); }); });
    $$('[data-remover]', area).forEach((b) => { b.onclick = tenta(async () => {
      if (!(await confirmar('Remover arquivo', `Remover “${b.dataset.remover.split('/').pop()}”?`, 'Remover'))) return;
      await api(`marketing/arquivo?p=${enc(b.dataset.remover)}`, { method: 'DELETE' }); aviso('Arquivo removido.'); await fim();
    }); });
    const s = $('.mk-solta', area); if (!s) return;
    const enviar = tenta(async (lista) => {
      const fs = [...lista]; if (!fs.length) return; let certos = 0; const p = $('p', s); s.classList.add('mk-solta--indo');
      try {
        for (const f of fs) {
          const envio = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); let r;
          if (!f.size) throw new Error(`O arquivo está vazio: ${f.name}`);
          for (let i = 0; i < f.size; i += PEDACO) {
            p.textContent = `Enviando ${f.name}: ${Math.round((i / f.size) * 100)}%`;
            r = await manda(`enviar?${alvo}&nome=${enc(f.name)}&envio=${envio}&inicio=${i}&total=${f.size}`, f.slice(i, i + PEDACO));
          }
          certos += 1;
          try { const m = await miniatura(f); if (m) await manda(`mini?p=${enc(r.p)}`, m); } catch { /* sem miniatura, a tela usa o arquivo original */ }
        }
      } finally { if (certos) aviso(certos === 1 ? 'Arquivo guardado.' : `${certos} arquivos guardados.`); if (s.isConnected) await fim(); }
    });
    s.ondragover = (ev) => { ev.preventDefault(); s.classList.add('mk-solta--em'); }; s.ondragleave = () => s.classList.remove('mk-solta--em');
    s.ondrop = (ev) => { ev.preventDefault(); s.classList.remove('mk-solta--em'); enviar(ev.dataTransfer.files); }; $('input', s).onchange = (ev) => enviar(ev.target.files);
  }

  // ------------------------------------------------------------ arquivos
  async function desenharArquivos(area, pasta) {
    const P = await api(`marketing/pasta?p=${enc(pasta)}`);
    if (!area.isConnected) return;
    const ps = pasta.split('/').filter(Boolean); const nome = (n, i) => (i === 0 ? oPerfil(n).nome : n); const rota = (p) => `#/marketing/arquivos${p ? '/' + p.split('/').map(enc).join('/') : ''}`;
    if (ps[0]) perfil = ps[0];
    const peca = (a) => `<li><a href="${url(a)}" target="_blank" rel="noopener"><span class="mk-peca">${a.tipo === 'imagem' ? `<img loading="lazy" src="${mini(a)}" alt="">` : a.tipo === 'video' ? `<img loading="lazy" src="${mini(a)}" alt="" data-video><b>Vídeo</b>` : `<b>${esc(a.nome.split('.').pop().toUpperCase())}</b>`}</span><span>${esc(a.nome)}</span></a><span class="mk-acoes"><a class="btn-icone" href="${url(a, 1)}" aria-label="Baixar ${esc(a.nome)}">${icone('download')}</a><button class="btn-icone btn-icone--perigo" type="button" data-remover="${esc(a.p)}" aria-label="Remover ${esc(a.nome)}">${icone('trash')}</button></span></li>`;
    area.innerHTML = `${barra('arquivos')}
      <div class="mk-atalhos">${D.perfis.filter((p) => !perfil || p.id === perfil).map((p) => `<div>${marca(p.id)}${(p.atalhos || []).map(([n, c]) => `<a class="link" href="${rota(c)}">${esc(n)}</a>`).join('')}</div>`).join('')}</div>
      ${ps.length ? `<nav class="mk-trilha" aria-label="Pasta atual"><a class="link" href="#/marketing/arquivos" data-raiz>Perfis</a>${ps.map((n, i) => `<span>/</span>${i === ps.length - 1 ? `<b aria-current="page">${esc(nome(n, i))}</b>` : `<a class="link" href="${rota(ps.slice(0, i + 1).join('/'))}">${esc(nome(n, i))}</a>`}`).join('')}</nav>` : ''}
      ${P.pastas.length ? `<div class="mk-pastas">${P.pastas.map((x) => `<a href="${rota(x.p)}">${icone('folder')}<span>${esc(x.nome)}<small>${x.n === 1 ? '1 item' : `${x.n} itens`}</small></span></a>`).join('')}</div>` : ''}
      ${ps.length ? solta('Solte aqui para guardar nesta pasta') : ''}
      ${P.arquivos.length ? `<ul class="mk-grade">${P.arquivos.map(peca).join('')}</ul>` : ps.length && !P.pastas.length ? '<p class="vazio-curto">Esta pasta está vazia.</p>' : ''}`;
    $$('img[data-video]', area).forEach((i) => { i.onerror = () => i.remove(); });
    $$('[data-perfil]', area).forEach((b) => { b.onclick = () => { perfil = b.dataset.perfil; const h = rota(perfil); if (location.hash === h) desenharArquivos(area, perfil); else location.hash = h; }; });
    const raiz = $('[data-raiz]', area); if (raiz) raiz.addEventListener('click', () => { perfil = ''; });
    ligarArquivos(area, `p=${enc(pasta)}`, () => desenharArquivos(area, pasta));
  }

  // ------------------------------------------------------------ pendências
  function desenharPendencias(area) {
    const h0 = hojeISO(); const dia = (p) => `${DIAS[diaSem(p)]}, ${num(p)} de ${mes(p)}`;
    area.innerHTML = `${barra('pendencias')}<div class="mk-faltas">${D.perfis.filter((p) => !perfil || p.id === perfil).map((p) => `<section><h2>${marca(p.id)}${esc(p.nome)}</h2>
      <ul>${D.pendencias.filter((x) => x.perfil === p.id).map((x) => `<li class="${x.feito ? 'mk-feito' : ''}"><label><input type="checkbox" data-pend="${x.id}"${x.feito ? ' checked' : ''}><span>${esc(x.texto)}${x.prazo ? `<small class="${!x.feito && x.prazo <= h0 ? 'mk-ja' : ''}">${!x.feito && x.prazo < h0 ? 'Atrasado, era para' : 'Até'} ${dia(x.prazo)}</small>` : ''}</span></label>${x.feito ? '' : `<button class="mk-nolink" type="button" data-visivel="${x.id}" aria-pressed="${Boolean(x.visivel)}" title="Mostrar no link de acompanhamento">No link</button>`}${x.feito ? `<button class="btn-icone btn-icone--perigo" type="button" data-apagar="${x.id}" aria-label="Apagar ${esc(x.texto)}">${icone('trash')}</button>` : ''}</li>`).join('') || '<li class="vazio-curto">Nada pendente.</li>'}</ul>
      <form data-novo-de="${esc(p.id)}">${campo('O que falta', '<input name="texto" required maxlength="300">')}${campo('Prazo', '<input type="date" name="prazo">')}<button class="btn btn--claro">Adicionar</button></form></section>`).join('')}</div>`;
    ligarPerfis(area, () => desenharPendencias(area));
    const muda = async (c, o) => { D.pendencias = await api(`marketing/pendencia${c}`, o); desenharPendencias(area); };
    $$('[data-pend]', area).forEach((i) => { i.onchange = tenta(() => muda(`/${i.dataset.pend}`, { method: 'PUT', body: { feito: i.checked } })); });
    $$('[data-visivel]', area).forEach((b) => { b.onclick = tenta(() => muda(`/${b.dataset.visivel}`, { method: 'PUT', body: { visivel: b.getAttribute('aria-pressed') !== 'true' } })); });
    $$('[data-apagar]', area).forEach((b) => { b.onclick = tenta(() => muda(`/${b.dataset.apagar}`, { method: 'DELETE' })); });
    $$('[data-novo-de]', area).forEach((f) => { f.onsubmit = tenta((ev) => { ev.preventDefault(); return muda('', { method: 'POST', body: { perfil: f.dataset.novoDe, ...Object.fromEntries(new FormData(f)) } }); }); });
  }

  // ------------------------------------------------------------ entrada (chamada pelo roteador do app)
  async function tela(c, partes) {
    ctx = c; await gravarLegenda();
    D = await api('marketing/dados');
    const area = ctx.novaArea(ctx.vez); // cancela se o usuário já saiu desta tela
    ctx.topo('Marketing', 'Conteúdos dos perfis', botaoLink + botaoNovo); ligarNovo();
    if (!D.perfis.length) { area.innerHTML = `<div class="vazio">${icone('megaphone')}<p>Nenhum perfil cadastrado ainda.</p></div>`; $('#topo-acoes').innerHTML = ''; return; }
    if (partes[0] === 'conteudo') { const it = D.itens.find((i) => i.id === Number(partes[1])); if (!it) throw new Error('Esse conteúdo não está mais na agenda.'); desenharItem(area, it); }
    else if (partes[0] === 'arquivos') await desenharArquivos(area, partes.slice(1).map(decodeURIComponent).join('/') || perfil);
    else if (partes[0] === 'pendencias') desenharPendencias(area);
    else desenharAgenda(area);
  }
  return { tela };
})();
