(() => {
  const toast = document.querySelector('#toast');
  let timer;
  function avisar(texto) {
    toast.textContent = texto;
    toast.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => toast.classList.remove('show'), 2600);
  }

  document.querySelectorAll('[data-screen]').forEach((button) => {
    button.addEventListener('click', () => {
      const screen = button.dataset.screen;
      document.querySelectorAll('.nav-item[data-screen]').forEach((item) => item.classList.toggle('active', item.dataset.screen === screen));
      avisar(`Prévia visual: “${screen}” será ligado à tela existente após aprovação.`);
    });
  });

  document.querySelector('#search').addEventListener('input', (event) => {
    const query = event.currentTarget.value.trim().toLocaleLowerCase('pt-BR');
    let visible = 0;
    document.querySelectorAll('#visit-rows tr').forEach((row) => {
      const match = row.dataset.search.includes(query);
      row.hidden = !match;
      if (match) visible++;
    });
    document.querySelector('#no-results').hidden = visible > 0;
  });

  document.querySelectorAll('.period').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.period').forEach((item) => item.classList.toggle('active', item === button));
      document.querySelector('.heading-period').textContent = `· últimos ${button.dataset.period}`;
      avisar(`Período demonstrativo: ${button.dataset.period}.`);
    });
  });

  document.querySelector('#new-route').addEventListener('click', () => avisar('A criação de rota continua usando o fluxo atual do Primor.'));
  document.querySelector('#all-visits').addEventListener('click', () => avisar('A lista completa continua na tela Visitas do sistema.'));
  document.querySelector('#review-queue').addEventListener('click', () => avisar('A fila completa continua na tela Revisão do sistema.'));
  document.querySelector('#notify').addEventListener('click', () => avisar('Notificações demonstrativas da prévia.'));
  document.querySelector('.company-select').addEventListener('click', () => avisar('O seletor de empresa existente será mantido.'));

  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      document.querySelector('#search').focus();
    }
  });
})();
