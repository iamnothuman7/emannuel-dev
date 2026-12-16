/* Site público — Emannuel Márdyan */
(() => {
  "use strict";

  /* ===== Edite aqui os projetos ===== */
  const PROJETOS = [
    {
      nome: "Hotibi",
      tag: "Sistema · Hotelaria",
      descricao: "Sistema de gestão para pousadas e hotéis: reservas, hóspedes e operação em um só lugar.",
      url: "https://hotibi.com.br",
    },
    {
      nome: "IBIAPEX",
      tag: "Plataforma · Ibiapaba",
      descricao: "Projeto digital nascido na Serra da Ibiapaba, no ar em ibiapex.com.",
      url: "https://ibiapex.com",
    },
    {
      nome: "Prevoga",
      tag: "Projeto",
      descricao: "Projeto digital desenvolvido e acompanhado de perto, do conceito à evolução.",
      url: "https://instagram.com/prevoga",
    },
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

  /* ===== Relógio ao vivo (Tianguá, CE) ===== */
  const clockTime = $(".clock__time");
  const clockIcon = $(".clock__icon use");
  const fmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit", hour12: false });
  function tick() {
    const parts = fmt.formatToParts(new Date());
    const h = parts.find((p) => p.type === "hour").value;
    const m = parts.find((p) => p.type === "minute").value;
    clockTime.innerHTML = `${h}<span class="colon">:</span>${m}`;
    clockTime.setAttribute("datetime", `${h}:${m}`);
    const hour = Number(h);
    clockIcon.setAttribute("href", hour >= 18 || hour < 6 ? "#i-moon" : "#i-sun");
  }
  tick();
  setInterval(tick, 15000);
  if (!reduced) setInterval(() => clockTime.classList.toggle("blink-off"), 1000);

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
  list.innerHTML = PROJETOS.map((p) => `
    <li class="reveal">
      <a class="project" href="${esc(p.url)}" target="_blank" rel="noopener">
        <div class="project__screen" aria-hidden="true">
          <div class="project__ui"><i></i><i></i><i></i><i></i></div>
          <span class="project__initial">${esc(p.nome.charAt(0))}</span>
        </div>
        <div>
          <div class="project__meta">
            <span class="project__tag">${esc(p.tag)}</span>
            <span class="project__go"><svg class="ic" aria-hidden="true"><use href="#i-arrow-up-right"/></svg></span>
          </div>
          <h3>${esc(p.nome)}</h3>
          <p>${esc(p.descricao)}</p>
        </div>
      </a>
    </li>`).join("");
  // O primeiro projeto ocupa a linha toda no tablet/desktop
  $$(".projects__list > li").forEach((li, i) => { if (i === 0) li.classList.add("project--wide"); });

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

  /* ===== Terminal digitando ===== */
  const term = $("[data-term] code");
  const lines = term.textContent.split("\n");
  function renderTerm(count, partial) {
    const out = lines.slice(0, count).map((l, i) => {
      const isLast = i === lines.length - 1;
      if (l.startsWith("$")) return `<span class="p">$</span>${esc(l.slice(1))}`;
      return isLast ? `<span class="last">${esc(l)}</span>` : esc(l);
    });
    if (partial != null) out.push(partial.startsWith("$") ? `<span class="p">$</span>${esc(partial.slice(1))}` : esc(partial));
    term.innerHTML = out.join("\n") + '<span class="caret" aria-hidden="true"></span>';
  }
  if (reduced) {
    renderTerm(lines.length);
  } else {
    renderTerm(0, "");
    let started = false;
    new IntersectionObserver(([en], obs) => {
      if (!en.isIntersecting || started) return;
      started = true; obs.disconnect();
      let li = 0, ch = 0;
      const step = () => {
        if (li >= lines.length) { renderTerm(lines.length); return; }
        const line = lines[li];
        if (line.startsWith("$")) {
          ch++;
          renderTerm(li, line.slice(0, ch));
          if (ch < line.length) return setTimeout(step, 45 + Math.random() * 50);
          li++; ch = 0; return setTimeout(step, 260);
        }
        li++; renderTerm(li); setTimeout(step, 380);
      };
      setTimeout(step, 400);
    }, { threshold: 0.4 }).observe(term);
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
})();
