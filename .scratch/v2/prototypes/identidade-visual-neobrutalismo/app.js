// PROTÓTIPO DESCARTÁVEL. Barra flutuante: estilo (← →), tema e fonte do Neo. O estado vive na URL.
(function () {
  const MODOS = [['lado', 'Lado a lado'], ['tatil', 'Tátil (atual)'], ['neo', 'Neobrutalismo']];
  const raiz = document.documentElement;
  const q = new URLSearchParams(location.search);
  const estado = {
    v: MODOS.some((m) => m[0] === q.get('v')) ? q.get('v') : 'lado',
    tema: q.get('tema') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro'),
    fonte: q.get('fonte') === 'geist' ? 'geist' : 'nunito',
  };
  const $ = (id) => document.getElementById(id);

  // ?solo=rota|visita|painel|componentes mostra só uma seção (útil para capturas e para a reunião).
  const solo = q.get('solo');
  if (solo) {
    document.querySelectorAll('.secao').forEach((s) => { s.hidden = s.dataset.sec !== solo; });
    document.querySelector('.intro').hidden = true;
  }

  function aplicar() {
    raiz.dataset.theme = estado.tema === 'escuro' ? 'dark' : 'light';
    document.body.dataset.v = estado.v;
    document.body.dataset.fonte = estado.fonte;
    $('atual').textContent = MODOS.find((m) => m[0] === estado.v)[1];
    $('tema').textContent = `Tema: ${estado.tema}`;
    $('fonte').textContent = `Fonte do Neo: ${estado.fonte === 'geist' ? 'Geist' : 'Nunito'}`;
    const p = new URLSearchParams(solo ? { ...estado, solo } : estado);
    history.replaceState(null, '', `${location.pathname}?${p}`);
  }
  const passo = (d) => { const i = MODOS.findIndex((m) => m[0] === estado.v); estado.v = MODOS[(i + d + MODOS.length) % MODOS.length][0]; aplicar(); };

  $('prev').addEventListener('click', () => passo(-1));
  $('next').addEventListener('click', () => passo(1));
  $('tema').addEventListener('click', () => { estado.tema = estado.tema === 'escuro' ? 'claro' : 'escuro'; aplicar(); });
  $('fonte').addEventListener('click', () => { estado.fonte = estado.fonte === 'geist' ? 'nunito' : 'geist'; aplicar(); });
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, [contenteditable]')) return;
    if (e.key === 'ArrowLeft') passo(-1);
    if (e.key === 'ArrowRight') passo(1);
  });
  aplicar();
})();
