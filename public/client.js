const id = location.pathname.split('/')[2];
async function api(path, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(`/labs/${id}/api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (sessionStorage[id] || '') }, body: body && JSON.stringify(body) });
  const out = await res.json(); msg.textContent = out.error || ''; if (!res.ok) throw out; return out;
}
async function login() { sessionStorage[id] = (await api('/login', { email: em.value, password: pw.value })).token; draw(); }
async function act(path, body = {}, method = 'POST') { try { await api(path, body, method); } catch {} finally { const m = msg.textContent; await draw(); msg.textContent = m; } }
addEventListener('load', () => sessionStorage[id] && draw().catch(() => {}));
