// PROTOTIPO DESCARTAVEL. Captura com marca d'agua e foto sintetica de tamanho alvo.
(function () {
  const P = self.P;
  const logoPrimor = new Image();
  const logoPronta = new Promise((resolve) => {
    logoPrimor.onload = () => resolve(true);
    logoPrimor.onerror = () => resolve(false);
  });
  logoPrimor.src = '/primor-tecla.svg';

  // Posicao rapida so para a Foto de fachada (decisao do ticket "Jornada, localizacao e LGPD").
  // Nao guarda coordenadas no log: so tempo e precisao. A marca usa 2 casas decimais.
  P.posicaoRapida = (limiteMs = 8000) =>
    new Promise((ok) => {
      const t0 = performance.now();
      if (!navigator.geolocation) return ok({ erro: 'sem geolocation' });
      navigator.geolocation.getCurrentPosition(
        (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude, precisao: Math.round(p.coords.accuracy), ms: Math.round(performance.now() - t0) }),
        (e) => ok({ erro: e.message || String(e.code), ms: Math.round(performance.now() - t0) }),
        { enableHighAccuracy: true, maximumAge: 0, timeout: limiteMs },
      );
    });

  async function desenharMarca(ctx, w, h, linhas) {
    const corpo = Math.max(14, Math.round(h / 36));
    const margem = Math.round(corpo / 2);
    const logoLado = Math.round(corpo * 2.4);
    const faixa = Math.max(logoLado + margem * 2, (linhas.length + 1) * corpo + margem * 2);
    const topo = h - faixa;
    const textoX = margem * 2 + logoLado;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, topo, w, faixa);
    ctx.textBaseline = 'top';
    await logoPronta;
    if (logoPrimor.naturalWidth) {
      ctx.drawImage(logoPrimor, margem, topo + Math.round((faixa - logoLado) / 2), logoLado, logoLado);
    }
    ctx.fillStyle = '#fff';
    ctx.font = '700 ' + corpo + 'px sans-serif';
    ctx.fillText('Primor', textoX, topo + margem, w - textoX - margem);
    ctx.font = corpo + 'px sans-serif';
    linhas.forEach((linha, i) => ctx.fillText(linha, textoX, topo + margem + corpo * (i + 1), w - textoX - margem));
  }

  // opcoes: { lado, qualidade, marca: bool, posicao: bool }
  P.capturar = async (video, opcoes = {}) => {
    const t0 = performance.now();
    const lado = opcoes.lado || 1600;
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) throw new Error('video sem dimensao');
    const esc = Math.min(1, lado / Math.max(vw, vh));
    const w = Math.round(vw * esc), h = Math.round(vh * esc);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(video, 0, 0, w, h);

    let pos = null;
    if (opcoes.marca !== false) {
      const linhas = [new Date().toLocaleString('pt-BR'), 'Loja Teste'];
      if (opcoes.posicao) {
        pos = await P.posicaoRapida();
        linhas.push(pos.erro ? 'sem posicao' : `${pos.lat.toFixed(2)}, ${pos.lon.toFixed(2)} (±${pos.precisao} m)`);
      }
      await desenharMarca(ctx, w, h, linhas);
    }
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', opcoes.qualidade || 0.75));
    c.width = c.height = 0; // devolve a memoria do canvas (iPhone antigo)
    if (!blob) throw new Error('toBlob devolveu null');
    return { blob, w, h, ms: Math.round(performance.now() - t0), pos: pos && { ms: pos.ms, precisao: pos.precisao ?? null, erro: pos.erro ?? null } };
  };

  // Foto sintetica (ruido) com tamanho proximo do alvo, para testes 3, 4 e 7 sem camera.
  P.fotoSintetica = async (alvoKb = 400) => {
    const w = 1600, h = 1200, bloco = 6;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    for (let y = 0; y < h; y += bloco) {
      const linha = new Uint8Array((w / bloco) * 3);
      crypto.getRandomValues(linha);
      for (let x = 0; x < w; x += bloco) {
        const i = (x / bloco) * 3;
        ctx.fillStyle = `rgb(${linha[i]},${linha[i + 1]},${linha[i + 2]})`;
        ctx.fillRect(x, y, bloco, bloco);
      }
    }
    let q = 0.75, blob = null;
    for (let i = 0; i < 6; i++) {
      blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
      const kb = blob.size / 1024;
      if (Math.abs(kb - alvoKb) / alvoKb < 0.2) break;
      q = Math.min(0.95, Math.max(0.1, q * (alvoKb / kb) ** 0.5));
    }
    c.width = c.height = 0;
    return blob;
  };
})();
