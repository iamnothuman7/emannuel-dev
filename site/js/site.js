/* Site público — Emannuel Márdyan */
(() => {
  "use strict";

  /* ===== Edite aqui os projetos ===== */
  const PROJETOS = [
    {
      nome: "Hotibi", tipo: "Sistema para hotelaria", cor: "#ffc400", img: "hotibi",
      descricao: "Gestão completa para pousadas e hotéis: reservas, mapa de ocupação, limpeza, equipe e caixa, com site próprio para o hóspede reservar direto.",
      tags: ["SaaS", "Reservas", "Mercado Pago"], url: "https://hotibi.com.br",
    },
    {
      nome: "IBIAPEX", tipo: "Rede de negócios da Ibiapaba", cor: "#dce9a7", img: "ibiapex",
      descricao: "Rede de empresas, profissionais e instituições da Serra da Ibiapaba, com vagas, parcerias, fórum, eventos e demandas.",
      tags: ["Plataforma", "App instalável", "Regional"], url: "https://ibiapex.com",
    },
    {
      nome: "Equipe Morcego", tipo: "Site e inscrições de eventos", cor: "#ff7a28", img: "equipemorcego",
      descricao: "Site da equipe off-road de Tianguá com inscrições online, Pix e cartão, credenciamento por QR Code e área do participante.",
      tags: ["Inscrições", "Pagamentos", "QR Code"], url: "https://equipemorcego.com",
    },
    {
      nome: "Lumina Moda Praia", tipo: "Loja virtual de moda praia", cor: "#e0407f", img: "lumina",
      descricao: "Loja de moda praia de Tianguá para todo o Brasil: vitrine online, conta da cliente, acompanhamento de pedido e atendimento no WhatsApp.",
      tags: ["Loja online", "Pedidos", "WhatsApp"], url: "https://luminamodapraia.com",
    },
    {
      nome: "Tiago Ismar", tipo: "Site pessoal", cor: "#d5eb64", img: "tiagoismar",
      descricao: "Site pessoal com o mote “Um olhar daqui”, apresentando a Serra da Ibiapaba com fotos reais e creditadas de 16 cidades.",
      tags: ["Site", "Galeria", "Mobile first"], url: "https://tiagoismar.com",
    },
  ];

  /* Código aberto no GitHub */
  const REPOS = [
    { nome: "securedesk", lang: "Python · Django", descricao: "Tarefas e incidentes com isolamento entre usuários, controles de segurança e 28 testes automatizados." },
    { nome: "stockflow", lang: "Python · FastAPI", descricao: "API e painel de estoque com idempotência, bloqueio de saldo negativo e testes de concorrência." },
    { nome: "http-security-lab", lang: "Python", descricao: "CLI que analisa cabeçalhos e cookies de respostas HTTP e gera relatórios em JSON e Markdown." },
    { nome: "emannuel-educa", lang: "JavaScript", descricao: "Ensino interativo de programação com playground, quizzes e progresso salvo no navegador." },
  ];

  const WHATSAPP = "5588992745456";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ===== Topo e menu ===== */
  const topbar = $(".topbar");
  const onScroll = () => topbar.classList.toggle("is-scrolled", window.scrollY > 24);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const menu = $("#menu");
  const menuBtn = $(".menu-btn");
  const menuClose = $(".menu-close");

  function openMenu() {
    menu.hidden = false;
    requestAnimationFrame(() => menu.classList.add("is-open"));
    menuBtn.setAttribute("aria-expanded", "true");
    menuClose.focus();
    document.addEventListener("keydown", onKey);
  }
  function closeMenu(focusBtn = true) {
    menu.classList.remove("is-open");
    menuBtn.setAttribute("aria-expanded", "false");
    document.removeEventListener("keydown", onKey);
    setTimeout(() => { menu.hidden = true; }, reduced ? 0 : 300);
    if (focusBtn) menuBtn.focus();
  }
  function onKey(e) {
    if (e.key === "Escape") closeMenu();
    if (e.key === "Tab") {
      const f = $$("button, a", menu);
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }
  menuBtn.addEventListener("click", openMenu);
  menuClose.addEventListener("click", () => closeMenu());
  $$(".menu__list a").forEach((a) => a.addEventListener("click", () => closeMenu(false)));

  /* ===== Malha única: brilho que segue o cursor/toque e acompanha a rolagem ===== */
  const malha = $(".malha");
  let pointerActive = false, idleTimer, t0 = performance.now(), malhaPendente = false;
  const setSpot = (x, y) => { malha.style.setProperty("--mx", `${x}px`); malha.style.setProperty("--my", `${y}px`); };
  const syncScroll = () => { malha.style.setProperty("--sy", String(Math.round(window.scrollY))); malhaPendente = false; };
  window.addEventListener("scroll", () => { if (!malhaPendente) { malhaPendente = true; requestAnimationFrame(syncScroll); } }, { passive: true });
  syncScroll();
  window.addEventListener("pointermove", (e) => {
    setSpot(e.clientX, e.clientY);
    pointerActive = true;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { pointerActive = false; }, 2500);
  }, { passive: true });
  if (!reduced) {
    const drift = (now) => {
      if (!pointerActive && !document.hidden) {
        const t = (now - t0) / 1000;
        setSpot(innerWidth * (0.5 + 0.34 * Math.sin(t * 0.4)), innerHeight * (0.45 + 0.25 * Math.sin(t * 0.63 + 1)));
      }
      requestAnimationFrame(drift);
    };
    requestAnimationFrame(drift);
  }

  /* ===== Brilho que segue o cursor nos cartões ===== */
  $$(".card").forEach((c) => c.addEventListener("pointermove", (e) => {
    const r = c.getBoundingClientRect();
    c.style.setProperty("--gx", `${e.clientX - r.left}px`);
    c.style.setProperty("--gy", `${e.clientY - r.top}px`);
  }, { passive: true }));

  /* ===== Projetos ===== */
  const list = $("[data-projects]");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dominio = (u) => u.replace(/^https?:\/\//, "").replace(/\/$/, "");
  list.innerHTML = PROJETOS.map((p, i) => `
    <li class="proj reveal${i === 0 ? " proj--destaque" : ""}" style="--cor:${esc(p.cor)}">
      <a class="proj__link" href="${esc(p.url)}" target="_blank" rel="noopener">
        <div class="proj__tela">
          <div class="proj__barra" aria-hidden="true"><i></i><i></i><i></i><span>${esc(dominio(p.url))}</span></div>
          <img src="assets/projetos/${esc(p.img)}.webp" alt="Página inicial de ${esc(p.nome)}" width="1200" height="750" loading="lazy" decoding="async">
        </div>
        <div class="proj__corpo">
          <p class="proj__tipo">${esc(p.tipo)}</p>
          <h3>${esc(p.nome)}</h3>
          <p class="proj__desc">${esc(p.descricao)}</p>
          <ul class="proj__tags">${p.tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
          <span class="proj__ir">Visitar ${esc(dominio(p.url))} <svg class="ic" aria-hidden="true"><use href="#i-arrow-up-right"/></svg></span>
        </div>
      </a>
    </li>`).join("");

  const repos = $("[data-repos]");
  if (repos) repos.innerHTML = REPOS.map((r) => `
    <li class="reveal">
      <a class="repo" href="https://github.com/iamnothuman7/${esc(r.nome)}" target="_blank" rel="noopener">
        <span class="repo__nome"><svg class="ic" aria-hidden="true"><use href="#i-github"/></svg>${esc(r.nome)}</span>
        <span class="repo__desc">${esc(r.descricao)}</span>
        <span class="repo__lang">${esc(r.lang)}</span>
      </a>
    </li>`).join("");

  /* ===== Revelar ao rolar ===== */
  const reveals = $$(".reveal");
  if (reduced || !("IntersectionObserver" in window)) {
    reveals.forEach((el) => el.classList.add("is-in"));
  } else {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    reveals.forEach((el) => io.observe(el));
  }

  /* ===== Chuva de código no fundo (canvas leve, alinhada às colunas da grade) ===== */
  const chuva = $(".chuva");
  if (chuva && !reduced && chuva.getContext) {
    const ctx = chuva.getContext("2d");
    const FONTE = "const deploy=async()=>{await git.push();return 200}<div/>npm run build;SELECT*FROM;0101{}[]=>/;";
    const PASSO = 44, ALT = 18;
    let W = 0, H = 0, gotas = [], ultimo = 0;
    const nova = (x, topo) => ({
      x, y: topo ? Math.random() * (H + 200) : -ALT * (2 + Math.random() * 14),
      v: 22 + Math.random() * 38, n: 6 + (Math.random() * 12 | 0),
      txt: Array.from({ length: 20 }, () => FONTE[Math.random() * FONTE.length | 0]),
    });
    function medir() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = innerWidth; H = innerHeight;
      chuva.width = W * dpr; chuva.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = "500 13px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      const cols = Math.ceil(W / PASSO);
      gotas = [];
      for (let c = 0; c < cols; c++) if (Math.random() < 0.45) gotas.push(nova(c * PASSO + PASSO / 2, true));
    }
    function quadro(t) {
      requestAnimationFrame(quadro);
      if (document.hidden || t - ultimo < 33) return;
      const dt = Math.min((t - ultimo) / 1000, 0.1); ultimo = t;
      ctx.clearRect(0, 0, W, H);
      for (const g of gotas) {
        g.y += g.v * dt;
        if (Math.random() < 0.02) g.txt[Math.random() * g.txt.length | 0] = FONTE[Math.random() * FONTE.length | 0];
        for (let i = 0; i < g.n; i++) {
          const y = g.y - i * ALT;
          if (y < -ALT || y > H + ALT) continue;
          const a = i === 0 ? 0.75 : 0.45 * (1 - i / g.n);
          ctx.fillStyle = i === 0 ? `rgba(190,255,196,${a})` : `rgba(18,240,28,${a})`;
          ctx.fillText(g.txt[i % g.txt.length], g.x, y);
        }
        if (g.y - g.n * ALT > H) Object.assign(g, nova(g.x, false));
      }
    }
    medir();
    let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(medir, 200); });
    requestAnimationFrame(quadro);
  }

  /* ===== Linha do processo acompanha a rolagem ===== */
  const steps = $("[data-steps]");
  let ticking = false;
  function updateSteps() {
    ticking = false;
    const r = steps.getBoundingClientRect();
    const vh = window.innerHeight;
    const p = Math.min(1, Math.max(0, (vh * 0.75 - r.top) / (r.height || 1)));
    steps.style.setProperty("--progress", reduced ? 1 : p.toFixed(3));
  }
  window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(updateSteps); } }, { passive: true });
  window.addEventListener("resize", updateSteps, { passive: true });
  updateSteps();

  /* ===== Monte seu projeto ===== */
  const form = $("[data-builder]");
  const preview = $("[data-preview]");
  const send = $("[data-send]");
  function listar(arr) {
    if (arr.length <= 1) return arr.join("");
    return `${arr.slice(0, -1).join(", ")} e ${arr[arr.length - 1]}`;
  }
  function buildMsg() {
    const d = new FormData(form);
    const nome = (d.get("nome") || "").toString().trim();
    const det = (d.get("det") || "").toString().trim();
    const recs = d.getAll("rec");
    let msg = `Olá, Emannuel!${nome ? ` Aqui é ${nome}.` : ""}\n\nQuero ${d.get("tipo")}`;
    msg += recs.length ? ` com ${listar(recs)}.` : ".";
    msg += `\nPrazo: ${d.get("prazo")}.`;
    if (det) msg += `\n\nSobre o projeto: ${det}`;
    msg += "\n\nVim pelo seu site.";
    preview.textContent = msg;
    send.href = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(msg)}`;
  }
  form.addEventListener("input", buildMsg);
  form.addEventListener("change", buildMsg);
  form.addEventListener("submit", (e) => e.preventDefault());
  buildMsg();

  /* ===== Foto real (aparece quando site/assets/emannuel.jpg existir) ===== */
  $$("[data-photo]").forEach((box) => {
    const img = $("img", box);
    const ok = () => { if (img.naturalWidth > 0) box.classList.add("has-img"); };
    if (img.complete) ok(); else img.addEventListener("load", ok);
    img.addEventListener("error", () => img.remove());
  });

  /* ===== Ano ===== */
  const y = $("[data-year]");
  if (y) y.textContent = new Date().getFullYear();

  /* Serviços: abre um por vez e leva o tipo escolhido para o orçamento */
  const svBtns = [...document.querySelectorAll(".servico__btn")];
  svBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const abrir = btn.getAttribute("aria-expanded") !== "true";
      const desk = matchMedia("(min-width: 1024px)").matches;
      if (!abrir && desk) return;
      svBtns.forEach((b) => {
        const on = b === btn && abrir;
        b.setAttribute("aria-expanded", String(on));
        document.getElementById(b.getAttribute("aria-controls")).hidden = !on;
      });
      if (abrir && !desk) btn.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  });
  document.querySelectorAll(".servico__cta[data-tipo]").forEach((a) => {
    a.addEventListener("click", () => {
      const r = document.querySelector(`input[name="tipo"][value="${a.dataset.tipo}"]`);
      if (r) { r.checked = true; r.dispatchEvent(new Event("change", { bubbles: true })); }
    });
  });
})();
