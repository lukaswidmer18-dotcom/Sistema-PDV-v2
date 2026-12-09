// Teste 8: Web Push (so informa). Inscreve o aparelho; o aviso e disparado de fora pelo endereco /api/push/enviar.
(function () {
  const P = self.P;
  const paraBytes = (b64u) => {
    const b64 = (b64u + '='.repeat((4 - (b64u.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  };

  async function estado() {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return { permissao: self.Notification ? Notification.permission : 'sem API de Notification', inscrito: !!sub, host: sub ? new URL(sub.endpoint).host : null };
  }

  P.acoes['t8.estado'] = async () => P.logar('t8', 'estado', await estado());

  P.acoes['t8.ativar'] = async () => {
    if (!self.Notification || !('PushManager' in self)) return P.logar('t8', 'sem Notification ou PushManager (no iPhone, so com o app instalado na Tela de Inicio)');
    const chave = (await P.api('/api/vapid')).corpo?.publicKey;
    if (!chave) return P.logar('t8', 'servidor sem VAPID_PUBLIC (rode npm run vapid e configure os segredos)');
    const permissao = await Notification.requestPermission();
    if (permissao !== 'granted') return P.logar('t8', 'permissao negada', { permissao });
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: paraBytes(chave) });
    const r = await P.api('/api/push/inscrever', { method: 'POST', body: JSON.stringify(sub.toJSON()), headers: { 'content-type': 'application/json' } });
    await P.logar('t8', 'inscrito', { status: r.status, host: new URL(sub.endpoint).host });
  };

  P.acoes['t8.desativar'] = async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return P.logar('t8', 'nao havia inscricao');
    await P.api('/api/push/remover', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }), headers: { 'content-type': 'application/json' } });
    await sub.unsubscribe();
    await P.logar('t8', 'inscricao removida (agora dispare um aviso e veja o 404 ou 410)');
  };

  P.acoes['t8.recebidos'] = async () => {
    const todos = (await P.todos('logs')).filter((l) => l.secao === 'push');
    await P.logar('t8', `avisos recebidos (${todos.length})`, todos.slice(-10).map((l) => ({ em: l.em, ...l.dados })));
  };
})();
