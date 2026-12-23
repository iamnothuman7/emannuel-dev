'use strict';
/* Página de acompanhamento: só leitura. O código do endereço vale como chave. */
(() => {
  const $ = (s) => document.querySelector(s);
  const base = `/acompanhar/${location.pathname.split('/')[2]}`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const SITUACAO = { ideia: 'Ideia planejada', gravar: 'Falta gravar', produzir: 'Em produção', pronto: 'Pronto', programado: 'Programado', postado: 'Publicado' };
  const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const hoje = iso(new Date());
  const dia = (d) => new Date(d + 'T12:00:00'); const num = (d) => Number(d.slice(8)); const mes = (d) => MESES[Number(d.slice(5, 7)) - 1];
  const mais = (d, n) => { const x = dia(d); x.setDate(x.getDate() + n); return iso(x); };
  const segunda = (d) => mais(d, -((dia(d).getDay() + 6) % 7));
  const hora = (h) => (h ? h.replace(/^0/, '').replace(':00', 'h').replace(':', 'h') : '');
  const curta = (i) => `${DIAS[dia(i.data).getDay()].slice(0, 3)}, ${i.data.slice(8)}/${i.data.slice(5, 7)}${i.hora ? ` às ${hora(i.hora)}` : ''}`;
  const longa = (i) => `${DIAS[dia(i.data).getDay()]}, ${num(i.data)} de ${mes(i.data)}${i.hora ? ` às ${hora(i.hora)}` : ''}`;
  const end = (i, a, baixar) => `${base}/arquivo/${i.id}?n=${encodeURIComponent(a.nome)}&v=${a.v}${baixar ? '&baixar=1' : ''}`;
  const mini = (i, nome) => `${base}/mini/${i.id}?n=${encodeURIComponent(nome)}&v=${(i.arquivos.find((a) => a.nome === nome) || {}).v || 0}`;
  let D; let perfil = ''; let antes = false; let todas = false; let foco = null;
  const nome = (id) => (D.perfis.find((p) => p.id === id) || { nome: '' }).nome;
  const meu = (x) => !perfil || x.perfil === perfil;

  const peca = (i) => `<li><button class="peca" type="button" data-id="${i.id}">
    <span class="arte${i.capa ? '' : ' arte--sem'}">${i.capa ? `<img loading="lazy" src="${esc(mini(i, i.capa))}" alt="">` : esc(SITUACAO[i.status])}</span>
    <span class="quando">${esc(i.tipo)}, ${curta(i)}</span><strong>${esc(i.titulo)}</strong><span class="sit">${perfil ? '' : `${esc(nome(i.perfil))}, `}${perfil ? SITUACAO[i.status] : SITUACAO[i.status].toLowerCase()}</span></button></li>`;
  const secao = (titulo, corpo, conta = '') => `<section><h2>${titulo}</h2>${conta ? `<p class="conta">${conta}</p>` : ''}${corpo}</section>`;

  function desenhar() {
    document.querySelectorAll('#filtro button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.p === perfil));
    const itens = D.itens.filter(meu); const vazio = (i) => i.status === 'ideia' && !i.arquivos.length;
    const passou = (i) => i.data < hoje || i.status === 'postado';
    const vem = itens.filter((i) => !passou(i) && !vazio(i)); const foram = itens.filter((i) => passou(i) && !vazio(i)).reverse(); const ideias = itens.filter((i) => i.data >= hoje && vazio(i));
    const faltas = D.pendencias.filter(meu); let h = '';
    if (faltas.length) h += secao('O que falta enviar', `<ul class="faltas">${(todas ? faltas : faltas.slice(0, 3)).map((p) => `<li>${esc(p.texto)}<small>${esc(nome(p.perfil))}${p.prazo ? `, até ${DIAS[dia(p.prazo).getDay()]}, ${num(p.prazo)} de ${mes(p.prazo)}` : ''}</small></li>`).join('')}</ul>${!todas && faltas.length > 3 ? `<button class="abre" type="button" data-todas>Ver ${faltas.length === 4 ? 'mais 1' : `mais ${faltas.length - 3}`}</button>` : ''}`);
    const semanas = new Map(); vem.forEach((i) => { const s = segunda(i.data); semanas.set(s, (semanas.get(s) || []).concat(i)); });
    for (const [s, l] of semanas) { const f = mais(s, 6); h += secao(`${num(s)}${mes(s) === mes(f) ? '' : ` de ${mes(s)}`} a ${num(f)} de ${mes(f)}`, `<ul class="grade">${l.map(peca).join('')}</ul>`, l.length === 1 ? '1 conteúdo' : `${l.length} conteúdos`); }
    if (ideias.length) h += secao('Ideias para os próximos dias', `<ul class="linhas">${ideias.map((i) => `<li><time datetime="${i.data}">${i.data.slice(8)}/${i.data.slice(5, 7)}</time><span>${esc(i.titulo)}<small>${perfil ? '' : `${esc(nome(i.perfil))}, `}${esc(perfil ? i.tipo : i.tipo.toLowerCase())}</small></span></li>`).join('')}</ul>`);
    if (foram.length) h += secao('Dias anteriores', antes ? `<ul class="grade">${foram.map(peca).join('')}</ul>` : `<button class="abre" type="button" data-antes>Ver ${foram.length === 1 ? '1 conteúdo' : `${foram.length} conteúdos`}</button>`);
    $('#lista').innerHTML = h || '<p class="nada">Nenhum conteúdo por aqui ainda.</p>';
  }

  // ---------------------------------------------------------------- ficha do conteúdo (abre pelo #, então o botão voltar fecha)
  const ficha = $('#ficha');
  async function abrir(i) {
    const vis = i.arquivos.filter((a) => a.tipo === 'imagem' || a.tipo === 'video').sort((a, b) => (b.tipo === 'video') - (a.tipo === 'video'));
    const textos = i.arquivos.filter((a) => a.tipo === 'texto'); const outros = i.arquivos.filter((a) => a.tipo === 'outro');
    ficha.innerHTML = `<div class="barra"><button type="button" data-fechar>Fechar</button></div><div class="corpo${vis.length ? '' : ' corpo--texto'}">
      ${vis.length ? `<div class="midias">${vis.map((a) => `<figure>${a.tipo === 'video' ? `<video controls playsinline preload="metadata" src="${esc(end(i, a))}"${i.capa ? ` poster="${esc(mini(i, i.capa))}"` : ''}></video>` : `<img src="${esc(end(i, a))}" alt="${esc(`${i.tipo}: ${i.titulo}`)}">`}<a class="bot bot--leve" href="${esc(end(i, a, 1))}">Baixar ${a.tipo === 'video' ? 'vídeo' : a.nome.includes('capa') ? 'capa' : 'imagem'}</a></figure>`).join('')}</div>` : ''}
      <div class="texto"><div><p class="quando">${esc(nome(i.perfil))}, ${longa(i)}</p><h2 id="ficha-titulo">${esc(i.titulo)}</h2><p>${esc(i.tipo)}, ${SITUACAO[i.status].toLowerCase()}</p></div>
      ${i.legenda ? `<div><h3>Legenda</h3><pre>${esc(i.legenda)}</pre><button class="bot" type="button" data-copiar>Copiar legenda</button></div>` : ''}
      ${textos.map((a, k) => `<div><h3>Roteiro</h3><pre data-txt="${k}">Carregando</pre><a class="bot bot--leve" href="${esc(end(i, a, 1))}">Baixar roteiro</a></div>`).join('')}
      ${outros.map((a) => `<a class="bot bot--leve" href="${esc(end(i, a, 1))}">Baixar ${esc(a.nome)}</a>`).join('')}
      ${i.arquivos.length > 1 || (i.arquivos.length && i.legenda) ? `<a class="bot bot--leve" href="${base}/zip/${i.id}">Baixar tudo junto</a>` : ''}</div></div>`;
    if (!ficha.open) ficha.showModal(); ficha.scrollTop = 0;
    const cp = ficha.querySelector('[data-copiar]');
    if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(i.legenda); cp.textContent = 'Legenda copiada'; } catch { getSelection().selectAllChildren(ficha.querySelector('pre')); cp.textContent = 'Texto selecionado, agora copie'; } setTimeout(() => { cp.textContent = 'Copiar legenda'; }, 2500); };
    textos.forEach(async (a, k) => { const alvo = ficha.querySelector(`[data-txt="${k}"]`); try { const r = await fetch(end(i, a)); if (!r.ok) throw 0; alvo.textContent = (await r.text()).replace(/^\uFEFF/, '').trim(); } catch { alvo.textContent = 'Não foi possível abrir. Use o botão de baixar.'; } });
  }
  const pelaRota = () => { const i = D.itens.find((x) => `#c${x.id}` === location.hash); if (i) abrir(i); else if (ficha.open) ficha.close(); };
  const fechar = () => { if (history.state && history.state.daqui) history.back(); else { history.replaceState(null, '', location.pathname); pelaRota(); } };
  ficha.addEventListener('cancel', (e) => { e.preventDefault(); fechar(); });
  ficha.addEventListener('close', () => { ficha.innerHTML = ''; if (foco && foco.isConnected) foco.focus({ preventScroll: true }); });
  ficha.addEventListener('click', (e) => { if (e.target === ficha || e.target.closest('[data-fechar]')) fechar(); });
  window.addEventListener('popstate', pelaRota);
  $('#lista').addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]'); if (b) { foco = b; history.pushState({ daqui: true }, '', `#c${b.dataset.id}`); pelaRota(); }
    if (e.target.closest('[data-todas]')) { todas = true; desenhar(); }
    if (e.target.closest('[data-antes]')) { antes = true; desenhar(); }
  });
  $('#filtro').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; perfil = b.dataset.p; desenhar(); scrollTo(0, 0); });

  (async () => {
    try {
      const r = await fetch(`${base}/dados`, { cache: 'no-store' }); if (!r.ok) throw 0; D = await r.json();
      const n = D.perfis.map((p) => p.nome); $('#titulo').textContent = `Conteúdos de ${n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}` : n[0] || ''}`;
      $('#filtro').innerHTML = [{ id: '', nome: 'Todos' }, ...D.perfis].map((p) => `<button type="button" data-p="${esc(p.id)}">${esc(p.nome)}</button>`).join('');
      desenhar(); pelaRota();
    } catch { $('#lista').innerHTML = '<p class="nada">Não foi possível carregar. Confira a internet e abra o link de novo.</p>'; }
  })();
})();
