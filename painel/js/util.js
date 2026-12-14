'use strict';
/* Utilidades do painel: API, formatação, extenso, texto, avisos e diálogo. */
const U = (() => {
  // ------------------------------------------------------------ API
  async function api(caminho, opcoes = {}) {
    const init = { method: opcoes.method || 'GET', headers: { 'X-Painel': '1' }, credentials: 'same-origin' };
    if (opcoes.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opcoes.body);
    }
    const r = await fetch('/api/' + caminho, init);
    let dados = null;
    try { dados = await r.json(); } catch { /* vazio */ }
    if (r.status === 401 && !opcoes.semRedirecionar) {
      window.dispatchEvent(new CustomEvent('sessao-expirada'));
    }
    if (!r.ok) throw new Error((dados && dados.erro) || 'Não foi possível concluir.');
    return dados;
  }

  // ------------------------------------------------------------ texto seguro
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Marcação leve: ## título, ### subtítulo, - lista, 1. lista, **negrito**, linha em branco = novo parágrafo.
  function marcacao(texto) {
    const linhas = String(texto || '').replace(/\r/g, '').split('\n');
    let html = ''; let lista = null; let par = [];
    const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    const fecharPar = () => { if (par.length) { html += `<p>${par.map(inline).join('<br>')}</p>`; par = []; } };
    const fecharLista = () => { if (lista) { html += `</${lista}>`; lista = null; } };
    for (const bruta of linhas) {
      const l = bruta.trimEnd();
      let m;
      if (!l.trim()) { fecharPar(); fecharLista(); continue; }
      if ((m = l.match(/^###\s+(.*)/))) { fecharPar(); fecharLista(); html += `<h4>${inline(m[1])}</h4>`; continue; }
      if ((m = l.match(/^##\s+(.*)/))) { fecharPar(); fecharLista(); html += `<h3>${inline(m[1])}</h3>`; continue; }
      if ((m = l.match(/^\s*[-•]\s+(.*)/))) { fecharPar(); if (lista !== 'ul') { fecharLista(); html += '<ul>'; lista = 'ul'; } html += `<li>${inline(m[1])}</li>`; continue; }
      if ((m = l.match(/^\s*(\d+)[.)]\s+(.*)/))) { fecharPar(); if (lista !== 'ol') { fecharLista(); html += '<ol>'; lista = 'ol'; } html += `<li>${inline(m[2])}</li>`; continue; }
      fecharLista(); par.push(l);
    }
    fecharPar(); fecharLista();
    return html;
  }

  // ------------------------------------------------------------ dinheiro e datas
  const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const moeda = (centavos) => fmtBRL.format((Number(centavos) || 0) / 100);
  const moedaCurta = (centavos) => {
    const v = (Number(centavos) || 0) / 100;
    if (Math.abs(v) >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi';
    if (Math.abs(v) >= 1e4) return 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
    return fmtBRL.format(v);
  };
  // "1.234,56" | "1234.56" | "1234" -> centavos
  function centavos(texto) {
    if (typeof texto === 'number') return Math.round(texto * 100);
    let t = String(texto || '').replace(/[^\d,.-]/g, '');
    if (!t) return 0;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if ((t.match(/\./g) || []).length > 1) t = t.replace(/\./g, '');
    const n = Number(t);
    return Number.isFinite(n) ? Math.round(n * 100) : 0;
  }
  const valorCampo = (c) => ((Number(c) || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function hojeISO() {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function data(iso) { if (!iso) return '—'; const [a, m, d] = iso.split('-'); return `${d}/${m}/${a}`; }
  function dataExtenso(iso) { if (!iso) return ''; const [a, m, d] = iso.split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${a}`; }
  function mesExtenso(ym) { const [a, m] = ym.split('-').map(Number); return `${MESES[m - 1]} de ${a}`; }
  function somarDias(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + Number(n || 0)); return d.toISOString().slice(0, 10); }
  function somarMes(ym, n) { const [a, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return d.toISOString().slice(0, 7); }

  // ------------------------------------------------------------ valor por extenso
  const UN = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const CEN = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  function ate999(n) {
    if (n === 0) return '';
    if (n === 100) return 'cem';
    const c = Math.floor(n / 100), r = n % 100, p = [];
    if (c) p.push(CEN[c]);
    if (r < 20) { if (r) p.push(UN[r]); }
    else { const d = Math.floor(r / 10), u = r % 10; p.push(u ? `${DEZ[d]} e ${UN[u]}` : DEZ[d]); }
    return p.join(' e ');
  }
  function inteiroExtenso(n) {
    if (n === 0) return 'zero';
    const grupos = []; let x = n;
    while (x > 0) { grupos.push(x % 1000); x = Math.floor(x / 1000); }
    const nomes = [['', ''], ['mil', 'mil'], ['milhão', 'milhões'], ['bilhão', 'bilhões']];
    const partes = [];
    for (let i = grupos.length - 1; i >= 0; i--) {
      const g = grupos[i]; if (!g) continue;
      let t = i === 1 && g === 1 ? 'mil' : ate999(g) + (i ? ' ' + (g === 1 ? nomes[i][0] : nomes[i][1]) : '');
      partes.push(t);
    }
    if (partes.length === 1) return partes[0];
    const ultimo = grupos[0];
    const ultimaParte = partes.pop();
    const usaE = ultimo > 0 && (ultimo < 100 || ultimo % 100 === 0);
    return partes.join(', ') + (usaE ? ' e ' : ', ') + ultimaParte;
  }
  function extenso(centavosTotal) {
    const c = Math.round(Math.abs(Number(centavosTotal) || 0));
    const reais = Math.floor(c / 100), cent = c % 100;
    const partes = [];
    if (reais) {
      let t = inteiroExtenso(reais);
      if (reais >= 1e6 && reais % 1e6 === 0) t += ' de';
      partes.push(`${t} ${reais === 1 ? 'real' : 'reais'}`);
    }
    if (cent) partes.push(`${inteiroExtenso(cent)} ${cent === 1 ? 'centavo' : 'centavos'}`);
    return partes.length ? partes.join(' e ') : 'zero reais';
  }

  // ------------------------------------------------------------ máscaras
  function mascaraDocumento(v) {
    const d = String(v || '').replace(/\D/g, '').slice(0, 14);
    if (d.length <= 11) return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
    return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
  }
  function mascaraTelefone(v) {
    const d = String(v || '').replace(/\D/g, '').slice(0, 11);
    if (d.length <= 10) return d.replace(/^(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2');
    return d.replace(/^(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2');
  }

  // ------------------------------------------------------------ interface
  const icone = (nome, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${nome}"/></svg>`;

  function aviso(texto, tipo = 'ok') {
    const el = document.createElement('div');
    el.className = `aviso aviso--${tipo}`;
    el.innerHTML = `${icone(tipo === 'erro' ? 'alert' : 'check')}<span>${esc(texto)}</span>`;
    document.getElementById('avisos').append(el);
    setTimeout(() => { el.classList.add('saindo'); setTimeout(() => el.remove(), 300); }, tipo === 'erro' ? 5200 : 2800);
  }

  // Abre o diálogo; resolve com FormData (salvar) ou null (cancelar).
  function dialogo({ titulo, corpo, confirmar = 'Salvar', perigo = false, largo = false, aoAbrir }) {
    const dlg = document.getElementById('dialogo');
    const form = document.getElementById('dialogo-form');
    document.getElementById('dialogo-titulo').textContent = titulo;
    document.getElementById('dialogo-corpo').innerHTML = corpo;
    document.getElementById('dialogo-rodape').innerHTML = `
      <button class="btn btn--fantasma" value="cancelar" type="submit" formnovalidate>Cancelar</button>
      <button class="btn ${perigo ? 'btn--perigo' : 'btn--primario'}" value="ok" type="submit">${esc(confirmar)}</button>`;
    dlg.classList.toggle('dialogo--largo', largo);
    return new Promise((resolve) => {
      const fechar = () => {
        dlg.removeEventListener('close', fechar);
        resolve(dlg.returnValue === 'ok' ? new FormData(form) : null);
      };
      dlg.returnValue = '';
      dlg.addEventListener('close', fechar);
      dlg.showModal();
      if (aoAbrir) aoAbrir(dlg);
      const primeiro = dlg.querySelector('.dialogo__corpo input:not([type=hidden]), .dialogo__corpo select, .dialogo__corpo textarea');
      if (primeiro && window.matchMedia('(hover: hover)').matches) primeiro.focus();
    });
  }

  async function confirmar(titulo, texto, rotulo = 'Excluir') {
    const r = await dialogo({ titulo, corpo: `<p class="dialogo__texto">${esc(texto)}</p>`, confirmar: rotulo, perigo: true });
    return !!r;
  }

  function baixar(nome, conteudo, tipo = 'text/plain') {
    const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    const a = Object.assign(document.createElement('a'), { href: url, download: nome });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return {
    api, esc, marcacao, moeda, moedaCurta, centavos, valorCampo, hojeISO, data, dataExtenso, mesExtenso,
    somarDias, somarMes, extenso, mascaraDocumento, mascaraTelefone, icone, aviso, dialogo, confirmar, baixar, MESES,
  };
})();
