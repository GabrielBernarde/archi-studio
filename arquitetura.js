// Archi Studio — ligação do portal com a arquitetura publicada no Archi (coArchi + GitHub).
// Página "Desenhos publicados", status no menu lateral, sugestões nos formulários e atalhos entre as frentes.
'use strict';
const MAPA_VIVO = 'https://github.com/GabrielBernarde/mapa-vivo-download/releases/latest/download/Mapa-Vivo-Windows.zip';
const ARCH_KEY = 'archi-studio-coarchi';
const NAME_LIST = { originName: 'originType', destName: 'destType', elementName: 'elementType' };
const arch = { conn: null, src: null, model: null, head: null, status: 'off', error: '', progress: '', checked: null, timer: null, busy: false, viewId: null, sel: null, box: null, q: '', viewer: null };
const HASH = { home: 'visao-geral', diagrams: 'desenhos', batch: 'solicitacoes', tree: 'arvore', guide: 'sobre' };

function ago(d) {
  if (!d) return '';
  const s = (Date.now() - new Date(d)) / 1000;
  if (!isFinite(s)) return '';
  if (s < 90) return 'agora há pouco';
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  return 'em ' + new Date(d).toLocaleDateString('pt-BR');
}
function syncHash() { const h = HASH[page]; if (h && location.hash !== '#' + h) history.replaceState(null, '', '#' + h); }

// ------------------------------------------------------------------ carga e atualização automática
async function archBoot(skipSaved) {
  let c = null;
  if (!skipSaved) { try { c = JSON.parse(localStorage.getItem(ARCH_KEY) || sessionStorage.getItem(ARCH_KEY) || 'null'); } catch (e) { } }
  if (c && c.repo) {
    try { arch.conn = c; arch.src = new WP.GitHubSource(c); archLoad(false); archPoll(); return; }
    catch (e) { arch.status = 'err'; arch.error = e.message; archUI('status'); return; }
  }
  try {
    const site = new WP.SiteSource(), h = await site.head();
    if (h) { arch.src = site; arch.conn = { site: true, repo: h.repo || 'publicação do site' }; await archLoad(false, h); archPoll(); }
  } catch (e) { /* sem publicação no site: fica no modo "conectar" */ }
}
async function archLoad(quiet, knownHead) {
  if (!arch.src || arch.busy || !arch.src.load) return;
  arch.busy = true;
  if (!quiet) { arch.status = 'loading'; arch.error = ''; archUI('status'); }
  try {
    const head = knownHead || await arch.src.head();
    arch.checked = new Date();
    if (!head) throw Error('O site ainda não tem desenhos publicados.');
    if (arch.model && arch.head && arch.head.sha === head.sha) { arch.status = 'live'; archUI('status'); return; }
    const first = !arch.model;
    const model = await arch.src.load(head, (d, t) => { arch.progress = `${d} de ${t} arquivos`; archUI('progress'); });
    arch.model = model; arch.head = head; arch.status = 'live'; arch.error = '';
    if (!first) toast('Desenhos atualizados pelo coArchi' + (head.author ? ' · ' + head.author : '') + (head.message ? ' · “' + head.message + '”' : ''));
    archUI('model');
  } catch (e) {
    arch.status = 'err'; arch.error = e.message; archUI('status');
    if (!quiet && arch.model) toast(e.message);
  } finally { arch.busy = false; }
}
function archPoll() { clearInterval(arch.timer); arch.timer = setInterval(() => archLoad(true), 60000); }
document.addEventListener('visibilitychange', () => { if (!document.hidden && arch.src) archLoad(true); });

function archUI(what) {
  const box = document.getElementById('conn-box');
  if (box) box.outerHTML = connBox();
  if (page === 'diagrams') {
    if (what === 'progress') { const p = document.getElementById('wp-progress'); if (p) p.textContent = arch.progress; return; }
    if (what === 'status' && arch.model) { const f = document.getElementById('wp-status'); if (f) f.innerHTML = statusLine(); return; }
    render();
  } else if (what === 'model' && page === 'home') render();
}

// ------------------------------------------------------------------ menu lateral e home
function connBox() {
  const st = arch.src ? arch.status : 'off';
  const label = { off: 'coArchi não conectado', loading: 'Lendo os desenhos…', live: 'coArchi ao vivo', err: 'Falha na conexão' }[st] || 'coArchi';
  const sub = !arch.src ? 'Conecte o repositório para ver os desenhos publicados.'
    : arch.head ? `${esc(arch.head.repo || arch.conn.repo || '')}<br>Último publish ${esc(ago(arch.head.date))}${arch.head.author ? ' · ' + esc(arch.head.author) : ''}`
    : esc(arch.error || arch.conn.repo || '');
  return `<button type="button" class="connection" id="conn-box" onclick="${arch.src ? "nav('diagrams')" : 'connectModal()'}"><div class="connection-head">${icon('link')} ${label} <span class="livedot ${st}" style="margin-left:auto"></span></div><small>${sub}</small></button>`;
}
function cycleMarkup() {
  const m = arch.model;
  const st = m ? `${m.views.length} desenhos publicados · último publish ${ago(arch.head && arch.head.date)}` : arch.src && arch.status === 'loading' ? 'Lendo os desenhos publicados…' : 'Conecte o coArchi para ver os desenhos';
  const steps = [
    ['route', 'Criar jornada', 'Domínio, nome e atividades', "start('creation')"],
    ['map', 'Mapear', 'Sessão ou Mapa Vivo (opcional)', "start('creation')"],
    ['edit', 'Desenhar no Archi', 'Arquitetos modelam a jornada', "nav('guide')"],
    ['layers', 'Publicar no coArchi', 'Commit / Publish no GitHub', "nav('diagrams')"],
    ['eye', 'Desenhos no portal', 'Atualizados sozinhos', "nav('diagrams')"],
    ['tool', 'Sustentação', 'Setores pedem mudanças', "start('sustain')"],
    ['branch', 'Governança', 'Lote e árvore dinâmica', "nav('tree')"]
  ];
  return `<section class="panel cycle"><div class="panelhead"><div><div class="eyebrow">UM UNIVERSO SÓ</div><h2 style="margin-top:6px">Da ideia ao desenho publicado, e de volta.</h2></div><button class="textlink" onclick="nav('diagrams')"><span class="livedot ${arch.src ? arch.status : 'off'}"></span>${esc(st)} ${icon('arrow')}</button></div><div class="cycle-steps">${steps.map(([ic, t, s, fn], i) => `<button class="cycle-step" onclick="${fn}"><span class="cycle-num">${String(i + 1).padStart(2, '0')}</span>${icon(ic)}<strong>${t}</strong><small>${s}</small></button>`).join('')}</div></section>`;
}

// ------------------------------------------------------------------ fluxos: criação e sustentação
function mappingChoice() {
  return `<h3 style="margin:28px 0 6px">Como será o mapeamento?</h3><p style="font-size:12px;margin-bottom:14px">O Mapa Vivo é opcional: captura o processo ao vivo durante a entrevista e já gera o arquivo para o Archi.</p><div class="optiongrid">${option('Sessão de mapeamento', 'Formato atual: entrevista e desenho no Archi', 'tradicional', 'mapping', 'users')}${option('Mapa Vivo (opcional)', 'Captura ao vivo no Teams e exporta para o Archi', 'mapa-vivo', 'mapping', 'map')}</div>${wizard.mapping === 'mapa-vivo' ? `<div class="helper">${icon('download')} <a href="${MAPA_VIVO}" target="_blank" rel="noopener">Baixar o Mapa Vivo para Windows</a>, sem instalação. Ao final da entrevista, importe o XML no Archi e publique pelo coArchi: o desenho aparece em Desenhos publicados.</div>` : ''}`;
}
function creationSub(r, i) { return i === 0 && r.mapping === 'mapa-vivo' ? subtasks[0] + ' com o Mapa Vivo' : subtasks[i]; }
function journeyOptions() {
  const d = domains[wizard.domain], pub = arch.model ? arch.model.views.filter(v => v.nodes.length) : [];
  const key = d.name.toLowerCase(), match = pub.filter(v => ((v.folder || '') + ' ' + v.name).toLowerCase().includes(key));
  const pre = wizard.prefill && wizard.prefill.journey;
  const names = [...new Set([...(pre ? [pre] : []), ...(match.length ? match : pub).map(v => v.name)])];
  return names.map(j => option(j, 'Publicada no Archi · coArchi', j, 'journey', 'eye')).join('') + d.journeys.filter(j => !names.includes(j)).map(j => option(j, 'Catálogo do domínio', j, 'journey', 'route')).join('');
}
function updateLists() {
  if (!wizard) return;
  for (const [k, tk] of Object.entries(NAME_LIST)) {
    const dl = document.getElementById('dl-' + k);
    if (!dl) continue;
    const want = (wizard[tk] || '').replace(/\s/g, '');
    const names = arch.model ? [...new Set([...arch.model.elements.values()].filter(o => o.name && (!want || want === 'Outro' || o.type === want)).map(o => o.name))].sort((a, b) => a.localeCompare(b, 'pt')) : [];
    dl.innerHTML = names.slice(0, 300).map(n => `<option value="${esc(n)}">`).join('');
  }
}
const archiType = t => { const s = String(t || '').replace(/([a-z])([A-Z])/g, '$1 $2'); return types.includes(s) ? s : 'Outro'; };
function requestChange(ref) {
  const m = arch.model, v = m && m.views.find(x => x.id === arch.viewId), o = ref && m ? m.objects.get(ref) : null;
  start('sustain');
  wizard.prefill = { journey: v ? v.name : '', name: o ? o.name : '', type: o ? archiType(o.type) : '' };
  render();
  toast('Escolha o domínio: a jornada' + (o ? ' e o elemento já vêm' : ' já vem') + ' preenchid' + (o ? 'os' : 'a') + ' a partir do desenho.');
}
function viewBtn(name) { const v = arch.model && arch.model.views.find(x => x.name === name); return v ? `<button class="btn" data-view="${esc(v.id)}" onclick="closeModal()">${icon('eye')} Ver desenho</button>` : ''; }

// ------------------------------------------------------------------ página Desenhos publicados
function statusLine() {
  const h = arch.head || {};
  const src = arch.src && arch.src.kind === 'site' ? 'Publicação automática do site' : arch.src && arch.src.kind === 'file' ? 'Arquivo local' : esc(h.repo || '');
  return `<span class="livedot ${arch.status}"></span> ${src}${h.short ? ' · commit ' + esc(h.short) : ''}${h.author ? ' · ' + esc(h.author) : ''}${h.date ? ' · publicado ' + esc(ago(h.date)) : ''}${arch.checked && arch.src.kind !== 'file' ? ' · verificado ' + esc(ago(arch.checked)) : ''}${h.url ? ` · <a href="${esc(h.url)}" target="_blank" rel="noopener">ver no GitHub</a>` : ''}`;
}
function importBtn() { return `<button class="btn" onclick="document.getElementById('wp-file').click()">${icon('file')} Abrir arquivo .archimate</button><input type="file" id="wp-file" accept=".archimate,.xml" hidden onchange="importArchimate(this)">`; }
async function importArchimate(input) {
  const f = input.files[0]; input.value = '';
  if (!f) return;
  try {
    if (f.size > 25 * 1024 * 1024) throw Error('Arquivo grande demais (limite de 25 MB).');
    const model = WP.parseArchimate(await f.text());
    clearInterval(arch.timer);
    Object.assign(arch, { src: { kind: 'file' }, conn: { repo: f.name }, model, head: { repo: f.name, date: new Date().toISOString(), author: 'arquivo local' }, status: 'live', error: '', viewId: null, sel: null, box: null });
    closeModal(); nav('diagrams'); toast('Modelo aberto só neste navegador: ' + f.name);
  } catch (e) { toast(e.message); }
}
function diagramsView() {
  const acts = arch.src && arch.src.kind !== 'file'
    ? `<button class="btn" onclick="archLoad(false)">${icon('refresh')} Atualizar agora</button><button class="btn" onclick="connectModal()">${icon('link')} Conexão</button>`
    : `<button class="btn primary" onclick="connectModal()">${icon('link')} Conectar ao coArchi</button>`;
  const h = head('ARQUITETURA PUBLICADA · COARCHI', 'Desenhos sempre atualizados.', arch.src && arch.src.kind !== 'file' ? 'Cada Publish feito no Archi pelo coArchi aparece aqui automaticamente.' : 'Os desenhos que os arquitetos publicam no Archi, sempre na última versão, para todo o time.', `<div class="head-actions">${acts}</div>`);
  if (!arch.src) return h + `<section class="panel empty">${icon('eye')}<h3>Conecte o repositório do coArchi.</h3><p>Informe o repositório que o coArchi usa no Archi. A cada Publish, os desenhos desta página se atualizam sozinhos.</p><div class="head-actions" style="justify-content:center"><button class="btn primary" onclick="connectModal()">${icon('link')} Conectar ao coArchi</button>${importBtn()}</div></section>`;
  if (!arch.model) return h + `<section class="panel empty">${icon(arch.status === 'err' ? 'info' : 'clock')}<h3>${arch.status === 'err' ? 'Não foi possível ler os desenhos.' : 'Lendo os desenhos do repositório…'}</h3><p id="wp-progress">${esc(arch.status === 'err' ? arch.error : arch.progress || 'Conectando ao GitHub…')}</p>${arch.status === 'err' ? `<button class="btn primary" onclick="connectModal()">Revisar conexão</button>` : ''}</section>`;
  const legend = [['Negócio', 'business'], ['Aplicação', 'application'], ['Tecnologia', 'technology'], ['Motivação', 'motivation']].map(([t, k]) => `<span><i style="background:${WP.FILL[k]}"></i>${t}</span>`).join('');
  return h + `<section class="wp"><aside class="wp-side"><label class="search"><span class="sr-only">Buscar jornada ou elemento</span>${icon('search')}<input id="wp-q" placeholder="Buscar jornada ou elemento..." value="${esc(arch.q)}"></label><div class="wp-model">${esc(arch.model.name)}</div><div id="wp-list"></div></aside><div class="wp-main"><div class="wp-bar"><div class="wp-titles"><div class="eyebrow" id="wp-folder"></div><h2 id="wp-title"></h2></div><button class="iconbutton" data-zoom="out" aria-label="Diminuir zoom">−</button><span id="wp-zoom" class="wp-zoom">100%</span><button class="iconbutton" data-zoom="in" aria-label="Aumentar zoom">+</button><button class="btn" data-zoom="fit">Ajustar</button></div><div class="wp-canvas" id="wp-canvas"></div><div class="wp-foot"><span id="wp-status">${statusLine()}</span><span class="wp-legend">${legend}</span></div></div><aside class="wp-insp" id="wp-insp"></aside></section>${arch.model.warning ? `<p class="smallnote">${esc(arch.model.warning)}</p>` : ''}`;
}
function mountDiagrams() {
  if (!arch.model) return;
  const m = arch.model, v = m.views.find(x => x.id === arch.viewId) || m.views.find(x => x.nodes.length) || m.views[0];
  const box = arch.box && arch.viewId === v.id ? arch.box : null;
  arch.viewer = new WP.Viewer(document.getElementById('wp-canvas'), { onSelect: n => wpSelect(n.ref), onZoom: p => { const z = document.getElementById('wp-zoom'); if (z) z.textContent = p + '%'; } });
  wpOpen(v.id, box);
  document.getElementById('wp-q').addEventListener('input', e => { arch.q = e.target.value; wpList(); });
}
function wpOpen(id, box) {
  const v = arch.model.views.find(x => x.id === id);
  if (!v || !arch.viewer) return;
  if (arch.viewId !== id) arch.sel = null;
  arch.viewId = id; arch.box = null;
  document.getElementById('wp-title').textContent = v.name;
  document.getElementById('wp-folder').textContent = v.folder || 'Vista';
  arch.viewer.sel = arch.sel;
  arch.viewer.show(v, box);
  wpList(); wpInspect();
}
function wpSelect(ref) { arch.sel = ref; if (arch.viewer) arch.viewer.select(ref); wpInspect(); }
function wpList() {
  const m = arch.model, q = arch.q.trim().toLowerCase(), el = document.getElementById('wp-list');
  if (!el) return;
  let html = '', last = null;
  for (const v of m.views.filter(v => !q || (v.name + ' ' + (v.folder || '')).toLowerCase().includes(q))) {
    if ((v.folder || '') !== last) { last = v.folder || ''; html += `<div class="wp-folder">${esc(last || 'Vistas')}</div>`; }
    html += `<button class="wp-view ${v.id === arch.viewId ? 'active' : ''}" data-view="${esc(v.id)}">${icon('route')}<span>${esc(v.name)}</span><small>${v.nodes.filter(n => n.kind === 'element').length}</small></button>`;
  }
  if (q) {
    const seen = new Set(), hits = [];
    for (const v of m.views) for (const n of v.nodes) if (n.name && n.kind !== 'note' && n.name.toLowerCase().includes(q) && !seen.has(n.ref)) { seen.add(n.ref); hits.push([v, n]); }
    if (hits.length) html += `<div class="wp-folder">Elementos</div>` + hits.slice(0, 40).map(([v, n]) => `<button class="wp-view" data-view="${esc(v.id)}" data-ref="${esc(n.ref)}"><span>${esc(n.name)}<small class="wp-hit">${esc(WP.typeName(n.type))} · ${esc(v.name)}</small></span></button>`).join('');
  }
  el.innerHTML = html || '<p class="smallnote">Nada encontrado.</p>';
}
function wpInspect() {
  const box = document.getElementById('wp-insp');
  if (!box) return;
  const m = arch.model, v = m.views.find(x => x.id === arch.viewId);
  if (!arch.sel) {
    const els = v.nodes.filter(n => n.kind === 'element');
    const kinds = {}; for (const n of els) { const t = WP.typeName(n.type); kinds[t] = (kinds[t] || 0) + 1; }
    box.innerHTML = `<div class="eyebrow">JORNADA</div><h2 class="wp-h">${esc(v.name)}</h2><p class="wp-doc">${esc(v.doc || 'Selecione um elemento do desenho para ver detalhes e relações, ou peça uma mudança neste desenho.')}</p><div class="wp-prop"><small>Elementos no desenho</small>${els.length}</div><div class="wp-prop"><small>Relações no desenho</small>${v.edges.length}</div>${Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, c]) => `<div class="wp-prop"><small>${esc(t)}</small>${c}</div>`).join('')}<button class="btn primary wp-cta" data-change="">${icon('tool')} Solicitar mudança neste desenho</button>`;
    return;
  }
  const n = v.nodes.find(x => x.ref === arch.sel) || {}, o = m.objects.get(arch.sel) || {}, t = o.type || n.type;
  const rels = m.relations.filter(r => r.source === arch.sel || r.target === arch.sel).slice(0, 30);
  const also = m.views.filter(x => x.id !== arch.viewId && x.nodes.some(k => k.ref === arch.sel));
  box.innerHTML = `<div class="eyebrow">${esc(WP.typeName(t))}</div><h2 class="wp-h">${esc(o.name || n.name || 'Sem nome')}</h2><p class="wp-doc">${esc(o.doc || (n.kind === 'note' ? '' : 'Sem documentação cadastrada.'))}</p><div class="wp-prop"><small>Tipo no Archi</small>${esc(t || '')}</div>${(o.props || []).map(([k, val]) => `<div class="wp-prop"><small>${esc(k)}</small>${esc(val)}</div>`).join('')}${rels.length ? `<div class="wp-sub">Relações</div>` + rels.map(r => { const out = r.source === arch.sel, other = m.objects.get(out ? r.target : r.source) || {}; return `<button class="wp-rel" data-ref="${esc(other.id || '')}"><small>${out ? '' : '← '}${esc(WP.typeName(r.type))}${r.name ? ' · ' + esc(r.name) : ''}</small>${esc(other.name || '?')}</button>`; }).join('') : ''}${also.length ? `<div class="wp-sub">Também aparece em</div>` + also.map(x => `<button class="wp-rel" data-view="${esc(x.id)}" data-ref="${esc(arch.sel)}">${esc(x.name)}</button>`).join('') : ''}${n.kind === 'ref' && n.link ? `<button class="btn wp-cta" data-view="${esc(n.link)}">${icon('route')} Abrir vista referenciada</button>` : ''}${n.kind === 'element' || o.type ? `<button class="btn primary wp-cta" data-change="${esc(arch.sel)}">${icon('tool')} Solicitar mudança neste elemento</button>` : ''}`;
}

// cliques nos itens do visualizador (listas, relações, zoom, pedidos de mudança)
document.addEventListener('click', e => {
  const t = e.target.closest('[data-view],[data-ref],[data-zoom],[data-change]');
  if (!t || !t.closest('#app,#modal') || t.closest('.wp-svg')) return;
  if (t.dataset.zoom) { if (arch.viewer) t.dataset.zoom === 'fit' ? arch.viewer.fit() : arch.viewer.zoom(t.dataset.zoom === 'in' ? 0.8 : 1.25); return; }
  if (t.dataset.change !== undefined) { requestChange(t.dataset.change); return; }
  const ref = t.dataset.ref, vid = t.dataset.view;
  if (page !== 'diagrams') { if (vid) { arch.viewId = vid; arch.sel = ref || null; arch.box = null; nav('diagrams'); if (ref) wpSelect(ref); } return; }
  if (vid && vid !== arch.viewId) { wpOpen(vid); if (ref) wpSelect(ref); return; }
  if (ref) {
    const v = arch.model.views.find(x => x.id === arch.viewId);
    if (!v.nodes.some(n => n.ref === ref)) { const other = arch.model.views.find(x => x.nodes.some(n => n.ref === ref)); if (other) wpOpen(other.id); }
    wpSelect(ref);
  }
});

// ------------------------------------------------------------------ conexão com o repositório do coArchi
function connectModal() {
  const c = arch.conn && !arch.conn.site && arch.src && arch.src.kind === 'github' ? arch.conn : {};
  const site = arch.src && arch.src.kind === 'site';
  showModal('Conectar ao repositório do coArchi', `${site ? `<div class="helper" style="margin:0 0 18px">${icon('check')} Este site já recebe os desenhos automaticamente a cada Publish do coArchi. Conecte com um token só se quiser ver as mudanças no mesmo minuto.</div>` : ''}<form id="ghForm" class="formgrid" onsubmit="event.preventDefault();saveConnect()"><label class="field full"><span>Repositório do coArchi *</span><input id="ghRepo" required placeholder="usuario/repositorio" value="${esc(c.repo || '')}"><small>O mesmo repositório que o coArchi usa no Archi (Collaboration › Publish).</small></label><label class="field"><span>Branch</span><input id="ghBranch" placeholder="Padrão do repositório" value="${esc(c.branch || '')}"></label><label class="field"><span>Token de leitura</span><input id="ghToken" type="password" autocomplete="off" placeholder="Obrigatório se o repositório for privado" value="${esc(c.token || '')}"></label><label class="field full checkline"><input type="checkbox" id="ghRemember" checked> Lembrar neste navegador</label><div class="helper full" style="grid-column:1/-1;margin:0">Como gerar o token (1 minuto): no GitHub, <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">crie um fine-grained token</a>, escolha só o repositório do coArchi e dê a permissão <strong>Contents: Read-only</strong>. O token fica salvo só neste navegador e é enviado apenas para api.github.com.</div><div id="ghErr" style="grid-column:1/-1"></div><div class="modal-actions" style="grid-column:1/-1;margin-top:4px">${arch.src && arch.src.kind === 'github' ? '<button type="button" class="btn" onclick="disconnect()">Desconectar</button>' : ''}<span style="margin-right:auto">${importBtn()}</span><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button class="btn primary" id="ghGo" type="submit">Conectar</button></div></form>`);
}
async function saveConnect() {
  const repo = document.getElementById('ghRepo').value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/\/+$/, '');
  const branch = document.getElementById('ghBranch').value.trim(), token = document.getElementById('ghToken').value.trim();
  const remember = document.getElementById('ghRemember').checked, err = document.getElementById('ghErr'), go = document.getElementById('ghGo');
  let src;
  try { src = new WP.GitHubSource({ repo, branch, token }); } catch (e) { err.innerHTML = `<div class="alert">${esc(e.message)}</div>`; return; }
  go.disabled = true; go.textContent = 'Conectando…'; err.innerHTML = '';
  let headInfo;
  try { headInfo = await src.head(); } catch (e) { err.innerHTML = `<div class="alert">${esc(e.message)}</div>`; go.disabled = false; go.textContent = 'Conectar'; return; }
  localStorage.removeItem(ARCH_KEY); sessionStorage.removeItem(ARCH_KEY);
  (remember ? localStorage : sessionStorage).setItem(ARCH_KEY, JSON.stringify({ repo, branch, token }));
  Object.assign(arch, { conn: { repo, branch, token }, src, model: null, head: null, viewId: null, sel: null, box: null });
  closeModal(); nav('diagrams'); archLoad(false, headInfo); archPoll();
}
function disconnect() {
  localStorage.removeItem(ARCH_KEY); sessionStorage.removeItem(ARCH_KEY); clearInterval(arch.timer);
  Object.assign(arch, { conn: null, src: null, model: null, head: null, status: 'off', error: '', viewId: null, sel: null, box: null });
  closeModal(); render(); toast('Conexão removida deste navegador.'); archBoot(true);
}

// ------------------------------------------------------------------ início
(function boot() {
  const h = location.hash.slice(1), map = { criar: 'creation', sustentacao: 'sustain' };
  const p = Object.keys(HASH).find(k => HASH[k] === h);
  if (map[h]) start(map[h]); else { if (p) page = p; render(); }
  archBoot();
})();
