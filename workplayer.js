// Workplayer — motor do visualizador de desenhos do Archi, usado pela página "Desenhos" do Archi Studio.
// Lê o modelo de três jeitos:
//   1. publicação do site (data/modelo.json, gerado pelo GitHub Actions a cada Publish do coArchi);
//   2. direto do repositório do coArchi no GitHub (com token de leitura do próprio usuário);
//   3. arquivo .archimate local (formato XML nativo do Archi).
(function (global) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const XSI = 'http://www.w3.org/2001/XMLSchema-instance';
  const API = 'https://api.github.com';

  // ------------------------------------------------------------------ tipos ArchiMate
  const TYPE_PT = {
    BusinessActor: 'Ator', BusinessRole: 'Papel', BusinessCollaboration: 'Colaboração', BusinessInterface: 'Interface de negócio',
    BusinessProcess: 'Processo', BusinessFunction: 'Função', BusinessInteraction: 'Interação', BusinessEvent: 'Evento',
    BusinessService: 'Serviço de negócio', BusinessObject: 'Objeto de negócio', Contract: 'Contrato', Representation: 'Representação', Product: 'Produto',
    ApplicationComponent: 'Aplicação', ApplicationCollaboration: 'Colaboração de aplicação', ApplicationInterface: 'Interface de aplicação',
    ApplicationFunction: 'Função de aplicação', ApplicationInteraction: 'Interação de aplicação', ApplicationProcess: 'Processo de aplicação',
    ApplicationEvent: 'Evento de aplicação', ApplicationService: 'Serviço de aplicação', DataObject: 'Objeto de dados',
    Node: 'Nó', Device: 'Dispositivo', SystemSoftware: 'Software de sistema', TechnologyCollaboration: 'Colaboração de tecnologia',
    TechnologyInterface: 'Interface de tecnologia', Path: 'Caminho', CommunicationNetwork: 'Rede', TechnologyFunction: 'Função de tecnologia',
    TechnologyProcess: 'Processo de tecnologia', TechnologyInteraction: 'Interação de tecnologia', TechnologyEvent: 'Evento de tecnologia',
    TechnologyService: 'Serviço de tecnologia', Artifact: 'Artefato', Equipment: 'Equipamento', Facility: 'Instalação',
    DistributionNetwork: 'Rede de distribuição', Material: 'Material', Stakeholder: 'Stakeholder', Driver: 'Direcionador',
    Assessment: 'Avaliação', Goal: 'Objetivo', Outcome: 'Resultado', Principle: 'Princípio', Requirement: 'Requisito',
    Constraint: 'Restrição', Meaning: 'Significado', Value: 'Valor', Resource: 'Recurso', Capability: 'Capacidade',
    ValueStream: 'Fluxo de valor', CourseOfAction: 'Curso de ação', WorkPackage: 'Pacote de trabalho', Deliverable: 'Entregável',
    ImplementationEvent: 'Evento de implementação', Plateau: 'Platô', Gap: 'Lacuna', Location: 'Local', Grouping: 'Agrupamento',
    Junction: 'Junção', DiagramModelGroup: 'Grupo', DiagramModelNote: 'Nota', DiagramModelReference: 'Referência a vista'
  };
  const REL_PT = {
    Composition: 'Composição', Aggregation: 'Agregação', Assignment: 'Atribuição', Realization: 'Realização', Serving: 'Serve',
    Access: 'Acesso', Influence: 'Influência', Triggering: 'Dispara', Flow: 'Fluxo', Specialization: 'Especialização', Association: 'Associação'
  };
  const LAYERS = [
    [/^(Business|Contract$|Representation$|Product$)/, 'business'],
    [/^(Application|DataObject$)/, 'application'],
    [/^(Technology|Node$|Device$|SystemSoftware$|CommunicationNetwork$|Path$|Artifact$|Equipment$|Facility$|DistributionNetwork$|Material$)/, 'technology'],
    [/^(Stakeholder|Driver|Assessment|Goal|Outcome|Principle|Requirement|Constraint|Meaning|Value)$/, 'motivation'],
    [/^(Resource|Capability|ValueStream|CourseOfAction)$/, 'strategy'],
    [/^(WorkPackage|Deliverable|ImplementationEvent|Plateau|Gap)$/, 'implementation'],
    [/^Location$/, 'strategy']
  ];
  const FILL = { business: '#fff3c4', application: '#dcf1f7', technology: '#e2f0dc', motivation: '#ebe6fb', strategy: '#fbe8cf', implementation: '#fde4e4', other: '#f1f4ee' };
  const layerOf = t => { for (const [re, l] of LAYERS) if (re.test(t)) return l; return 'other'; };
  function typeName(t) {
    if (!t) return 'Objeto';
    if (TYPE_PT[t]) return TYPE_PT[t];
    const r = t.replace(/Relationship$/, '');
    if (REL_PT[r]) return REL_PT[r];
    return t.replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  // ------------------------------------------------------------------ leitura de XML
  function safeXml(text) {
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('Arquivo com declarações DTD ou entidades não é aceito.');
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw Error('XML inválido.');
    return doc;
  }
  const kids = (n, ...names) => [...n.children].filter(c => names.includes(c.localName));
  const kid = (n, name) => [...n.children].find(c => c.localName === name);
  const xsiType = e => (e.getAttributeNS(XSI, 'type') || e.getAttribute('xsi:type') || '').split(':').pop();
  function refOf(n, name) {
    const a = n.getAttribute(name);
    if (a) return a;
    const c = kid(n, name), h = c && c.getAttribute('href');
    return h ? h.slice(h.indexOf('#') + 1) : null;
  }
  function info(n, type) {
    const d = kid(n, 'documentation');
    return {
      id: n.getAttribute('id'), type, name: n.getAttribute('name') || '',
      doc: (d ? d.textContent : n.getAttribute('documentation')) || '',
      props: kids(n, 'property', 'properties').map(p => [p.getAttribute('key') || '', p.getAttribute('value') || '']),
      source: refOf(n, 'source'), target: refOf(n, 'target')
    };
  }

  // Monta uma vista a partir do XML do diagrama (funciona para o .archimate nativo e para os arquivos do coArchi).
  function buildView(v, objects, meta) {
    const nodes = [], edges = [];
    (function walk(parent, px, py) {
      for (const c of kids(parent, 'child', 'children')) {
        const b = kid(c, 'bounds');
        const num = (a, d) => { const x = Number(b && b.getAttribute(a)); return b && b.hasAttribute(a) && Number.isFinite(x) ? x : d; };
        const ctype = xsiType(c), ref = refOf(c, 'archimateElement'), obj = ref ? objects.get(ref) : null;
        let kind = 'element', type = ctype || 'Objeto', name = c.getAttribute('name') || '', link;
        if (obj) { type = obj.type; name = obj.name; kind = type === 'Junction' ? 'junction' : type === 'Grouping' ? 'group' : 'element'; }
        else if (/Group$/.test(ctype)) { kind = 'group'; type = 'DiagramModelGroup'; }
        else if (/Note$/.test(ctype)) { kind = 'note'; type = 'DiagramModelNote'; const k = kid(c, 'content'); name = (k ? k.textContent : c.getAttribute('content')) || ''; }
        else if (/Reference$/.test(ctype)) { kind = 'ref'; type = 'DiagramModelReference'; link = refOf(c, 'model'); name = (objects.get(link) || {}).name || 'Vista'; }
        let w = num('width', -1), h = num('height', -1);
        if (w <= 0) w = kind === 'junction' ? 15 : 120;
        if (h <= 0) h = kind === 'junction' ? 15 : 55;
        const x = px + num('x', 0), y = py + num('y', 0), fc = c.getAttribute('fillColor');
        nodes.push({ id: c.getAttribute('id'), ref: ref || c.getAttribute('id'), kind, type, name, x, y, w, h, link,
          fill: /^#[0-9a-f]{6}$/i.test(fc || '') ? fc : undefined });
        for (const s of kids(c, 'sourceConnection', 'sourceConnections')) {
          const rel = refOf(s, 'archimateRelationship'), r = rel ? objects.get(rel) : null;
          edges.push({ id: s.getAttribute('id'), source: s.getAttribute('source') || c.getAttribute('id'), target: s.getAttribute('target'),
            type: r ? r.type.replace(/Relationship$/, '') : null, ref: rel, name: (r && r.name) || s.getAttribute('name') || '' });
        }
        walk(c, x, y);
      }
    })(v, 0, 0);
    return Object.assign({ nodes, edges }, meta);
  }

  function finish(name, objects, views, extra) {
    if (!views.length) throw Error('Nenhuma vista encontrada no modelo.');
    views.sort((a, b) => (a.folder || '').localeCompare(b.folder || '', 'pt') || a.name.localeCompare(b.name, 'pt'));
    const relations = [...objects.values()].filter(o => /Relationship$/.test(o.type) && o.source && o.target);
    const elements = new Map([...objects].filter(([, o]) => !/Relationship$|^ArchimateDiagramModel$|^SketchModel$|^CanvasModel$/.test(o.type)));
    return Object.assign({ name, views, objects, elements, relations }, extra || {});
  }

  // .archimate (XML nativo do Archi)
  function parseArchimate(text) {
    if (!String(text).trim().startsWith('<')) throw Error('Arquivo compactado não é suportado. No Archi, salve o modelo sem imagens (XML).');
    const doc = safeXml(text), objects = new Map(), diagrams = [];
    for (const e of doc.getElementsByTagName('element')) {
      const o = info(e, xsiType(e));
      if (!o.id) continue;
      objects.set(o.id, o);
      if (o.type === 'ArchimateDiagramModel') diagrams.push(e);
    }
    const folderOf = e => { const names = []; for (let p = e.parentElement; p && p.localName === 'folder'; p = p.parentElement) if (!p.getAttribute('type')) names.unshift(p.getAttribute('name') || ''); return names.join(' / '); };
    if (!diagrams.length) throw Error('Nenhuma vista do Archi encontrada. Use o formato nativo .archimate.');
    const views = diagrams.map(e => buildView(e, objects, { id: e.getAttribute('id'), name: e.getAttribute('name') || 'Vista sem nome', folder: folderOf(e) }));
    return finish(doc.documentElement.getAttribute('name') || 'Modelo importado', objects, views);
  }

  // Repositório do coArchi: um arquivo XML por objeto, em model/<pasta>/...
  function parseCoArchi(files) {
    const objects = new Map(), folders = new Map(), diagrams = [];
    let name = 'Modelo do coArchi';
    for (const f of files) {
      if (typeof f.text !== 'string') continue;
      let doc;
      try { doc = safeXml(f.text); } catch (e) { continue; }
      const root = doc.documentElement, type = root.localName, dir = f.path.slice(0, f.path.lastIndexOf('/'));
      if (type === 'ArchimateModel') { name = root.getAttribute('name') || name; continue; }
      if (type === 'Folder') { folders.set(dir, root.getAttribute('name') || ''); continue; }
      const o = info(root, type);
      if (!o.id) continue;
      objects.set(o.id, o);
      if (type === 'ArchimateDiagramModel') diagrams.push({ root, dir, o });
    }
    const folderPath = dir => { const p = dir.split('/'), names = []; for (let i = 3; i <= p.length; i++) { const n = folders.get(p.slice(0, i).join('/')); if (n) names.push(n); } return names.join(' / '); };
    if (!diagrams.length) throw Error('O repositório não tem vistas publicadas ainda.');
    const views = diagrams.map(d => buildView(d.root, objects, { id: d.o.id, name: d.o.name || 'Vista sem nome', folder: folderPath(d.dir), doc: d.o.doc }));
    if (name === '(new model)') name = 'Modelo de arquitetura';
    return finish(name, objects, views);
  }

  // ------------------------------------------------------------------ fontes de dados
  function ghError(status, msg) {
    const m = status === 401 ? 'Token inválido ou expirado. Gere outro e conecte de novo.'
      : status === 403 && /rate limit/i.test(msg) ? 'Limite de consultas do GitHub atingido. Tente de novo em alguns minutos.'
      : status === 403 ? 'O token não tem permissão para ler este repositório.'
      : status === 404 ? 'Repositório ou branch não encontrado. Confira o nome e se o token tem acesso a ele.'
      : 'O GitHub respondeu ' + status + (msg ? ': ' + msg : '');
    const e = Error(m); e.status = status; return e;
  }
  const b64 = s => new TextDecoder().decode(Uint8Array.from(atob(String(s).replace(/\s/g, '')), c => c.charCodeAt(0)));
  async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); }

  class GitHubSource {
    constructor(conn) {
      if (!/^[\w.-]+\/[\w.-]+$/.test(conn.repo || '')) throw Error('Informe o repositório no formato usuario/repositorio.');
      this.conn = conn; [this.owner, this.name] = conn.repo.split('/'); this.cache = new Map(); this.kind = 'github'; this.api = conn.api || API;
    }
    headers() { const h = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }; if (this.conn.token) h.Authorization = 'Bearer ' + this.conn.token; return h; }
    async get(path) {
      let r;
      try { r = await fetch(this.api + path, { headers: this.headers(), cache: 'no-store' }); } catch (e) { throw Error('Sem conexão com o GitHub. Verifique a internet.'); }
      if (!r.ok) { let m = ''; try { m = (await r.json()).message || ''; } catch (e) { } throw ghError(r.status, m); }
      return r.json();
    }
    async head() {
      let b = this.conn.branch;
      if (!b) { if (!this.defaultBranch) this.defaultBranch = (await this.get(`/repos/${this.owner}/${this.name}`)).default_branch; b = this.defaultBranch; }
      const c = await this.get(`/repos/${this.owner}/${this.name}/commits/${encodeURIComponent(b)}`);
      return { sha: c.sha, short: c.sha.slice(0, 7), tree: c.commit.tree.sha, branch: b, url: c.html_url, repo: this.conn.repo,
        author: (c.commit.author && c.commit.author.name) || (c.author && c.author.login) || '',
        date: (c.commit.committer && c.commit.committer.date) || (c.commit.author && c.commit.author.date) || '',
        message: (c.commit.message || '').split('\n')[0] };
    }
    async load(head, onProgress) {
      const t = await this.get(`/repos/${this.owner}/${this.name}/git/trees/${head.tree}?recursive=1`);
      const files = t.tree.filter(e => e.type === 'blob' && /^model\/.+\.xml$/.test(e.path) && /^[0-9a-f]{40}$/.test(e.sha));
      if (!files.length) throw Error('Este repositório não tem a pasta model/ do coArchi. Confira se é o repositório certo.');
      const need = files.filter(f => !this.cache.has(f.sha));
      let done = files.length - need.length;
      onProgress && onProgress(done, files.length);
      for (let i = 0; i < need.length; i += 100) {
        const chunk = need.slice(i, i + 100);
        let got = null;
        if (this.conn.token) {
          try {
            const q = 'query($o:String!,$n:String!){repository(owner:$o,name:$n){' + chunk.map((f, j) => `b${j}:object(oid:"${f.sha}"){...on Blob{text isTruncated}}`).join(' ') + '}}';
            const r = await fetch(this.api + '/graphql', { method: 'POST', headers: Object.assign(this.headers(), { 'Content-Type': 'application/json' }), body: JSON.stringify({ query: q, variables: { o: this.owner, n: this.name } }) });
            if (r.ok) { const j = await r.json(); got = j.data && j.data.repository; }
          } catch (e) { }
        }
        await pool(chunk, 8, async (f, j) => {
          const b = got && got['b' + j];
          if (b && typeof b.text === 'string' && !b.isTruncated) { this.cache.set(f.sha, b.text); return; }
          if (this.conn.token) { this.cache.set(f.sha, b64((await this.get(`/repos/${this.owner}/${this.name}/git/blobs/${f.sha}`)).content)); return; }
          const r = await fetch(`https://raw.githubusercontent.com/${this.owner}/${this.name}/${head.sha}/${f.path.split('/').map(encodeURIComponent).join('/')}`, { cache: 'no-store' });
          if (!r.ok) throw ghError(r.status, '');
          this.cache.set(f.sha, await r.text());
        });
        done += chunk.length;
        onProgress && onProgress(done, files.length);
      }
      const model = parseCoArchi(files.map(f => ({ path: f.path, text: this.cache.get(f.sha) })));
      if (t.truncated) model.warning = 'O repositório é muito grande e o GitHub devolveu a lista de arquivos incompleta.';
      return model;
    }
  }

  // Publicação do próprio site: data/modelo.json, gerado pelo GitHub Actions (sem token no navegador).
  class SiteSource {
    constructor(base) { this.base = base || './data/modelo.json'; this.kind = 'site'; }
    async fetchJson() {
      const r = await fetch(this.base + '?t=' + Date.now(), { cache: 'no-store' });
      if (r.status === 404) return null;
      if (!r.ok) throw Error('Não foi possível ler a publicação do site (' + r.status + ').');
      return r.json();
    }
    async head() { const j = await this.fetchJson(); if (!j) return null; this.last = j; return Object.assign({ short: String(j.commit && j.commit.sha || '').slice(0, 7) }, j.commit); }
    async load() {
      const j = this.last || await this.fetchJson();
      if (!j) throw Error('O site ainda não tem desenhos publicados.');
      return parseCoArchi(Object.entries(j.files || {}).map(([path, text]) => ({ path, text })));
    }
  }

  // ------------------------------------------------------------------ desenho (SVG)
  const svg = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; return e; };
  function wrap(text, max) {
    const out = []; let line = '';
    for (const w of String(text).split(/\s+/).filter(Boolean)) {
      if (!line) line = w; else if ((line + ' ' + w).length <= max) line += ' ' + w; else { out.push(line); line = w; }
    }
    if (line) out.push(line);
    return out.flatMap(l => l.length > max ? l.match(new RegExp('.{1,' + max + '}', 'g')) : [l]);
  }
  function textBlock(x, y, text, width, maxLines, opts) {
    const o = Object.assign({ size: 12, anchor: 'middle', weight: 400, color: '#1f3a33' }, opts);
    const per = Math.max(4, Math.floor(width / (o.size * 0.56)));
    let lines = String(text).split('\n').flatMap(p => wrap(p, per));
    if (lines.length > maxLines) { lines = lines.slice(0, Math.max(1, maxLines)); lines[lines.length - 1] = lines[lines.length - 1].replace(/.?$/, '…'); }
    const t = svg('text', { x, y, 'font-size': o.size, 'text-anchor': o.anchor, fill: o.color, stroke: 'none', 'font-weight': o.weight });
    lines.forEach((l, i) => t.append(svg('tspan', { x, dy: i ? Math.round(o.size * 1.3) : 0 }, l)));
    return t;
  }
  const REL_STYLE = {
    Composition: { start: 'dia' }, Aggregation: { start: 'diao' }, Assignment: { start: 'dot', end: 'arr' },
    Realization: { end: 'tri', dash: '5 4' }, Serving: { end: 'open' }, Access: { end: 'open', dash: '2 3' },
    Influence: { end: 'open', dash: '6 4' }, Triggering: { end: 'arr' }, Flow: { end: 'arr', dash: '6 4' },
    Specialization: { end: 'tri' }, Association: {}
  };
  const EDGE = '#6f8578';
  function markers() {
    const defs = svg('defs');
    const mk = (id, shape, refX) => { const m = svg('marker', { id: 'wpm-' + id, viewBox: '0 0 10 10', refX, refY: 5, markerWidth: 10, markerHeight: 10, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' }); m.append(shape); defs.append(m); };
    mk('arr', svg('path', { d: 'M0,0 L10,5 L0,10 z', fill: EDGE, stroke: 'none' }), 10);
    mk('open', svg('path', { d: 'M1,1 L10,5 L1,9', fill: 'none', stroke: EDGE, 'stroke-width': 1.4 }), 10);
    mk('tri', svg('path', { d: 'M0,0 L10,5 L0,10 z', fill: '#fff', stroke: EDGE, 'stroke-width': 1.2 }), 10);
    mk('dot', svg('circle', { cx: 5, cy: 5, r: 3.6, fill: EDGE, stroke: 'none' }), 9);
    mk('dia', svg('path', { d: 'M0,5 L5,1 L10,5 L5,9 z', fill: EDGE, stroke: 'none' }), 10);
    mk('diao', svg('path', { d: 'M0,5 L5,1 L10,5 L5,9 z', fill: '#fff', stroke: EDGE, 'stroke-width': 1.2 }), 10);
    return defs;
  }

  class Viewer {
    constructor(host, opts) {
      this.opts = opts || {};
      this.svg = svg('svg', { class: 'wp-svg', role: 'img', 'aria-label': 'Desenho da jornada' });
      host.replaceChildren(this.svg);
      this.sel = null;
      const s = this.svg; let drag = null;
      s.addEventListener('pointerdown', e => { if (e.target.closest('.wp-node')) return; drag = { x: e.clientX, y: e.clientY, box: this.box.slice() }; s.setPointerCapture(e.pointerId); s.style.cursor = 'grabbing'; });
      s.addEventListener('pointermove', e => { if (!drag) return; const k = Math.max(this.box[2] / s.clientWidth, this.box[3] / s.clientHeight); this.box[0] = drag.box[0] - (e.clientX - drag.x) * k; this.box[1] = drag.box[1] - (e.clientY - drag.y) * k; this.apply(); });
      const end = () => { drag = null; s.style.cursor = ''; };
      s.addEventListener('pointerup', end); s.addEventListener('pointercancel', end);
      s.addEventListener('wheel', e => { e.preventDefault(); const p = this.point(e); this.zoom(e.deltaY > 0 ? 1.12 : 0.89, p.x, p.y); }, { passive: false });
    }
    point(e) { const p = this.svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const m = this.svg.getScreenCTM(); return m ? p.matrixTransform(m.inverse()) : { x: this.box[0] + this.box[2] / 2, y: this.box[1] + this.box[3] / 2 }; }
    show(view, box) {
      this.view = view;
      const n = view.nodes;
      const x0 = n.length ? Math.min(...n.map(a => a.x)) : 0, y0 = n.length ? Math.min(...n.map(a => a.y)) : 0;
      const x1 = n.length ? Math.max(...n.map(a => a.x + a.w)) : 400, y1 = n.length ? Math.max(...n.map(a => a.y + a.h)) : 250;
      const w = Math.max(400, x1 - x0 + 80), h = Math.max(250, y1 - y0 + 80);
      this.base = [x0 - 40 - (w - (x1 - x0 + 80)) / 2, y0 - 40 - (h - (y1 - y0 + 80)) / 2, w, h];
      this.box = box ? box.slice() : this.base.slice();
      this.draw();
    }
    apply() { this.svg.setAttribute('viewBox', this.box.join(' ')); this.opts.onZoom && this.opts.onZoom(Math.round(this.base[2] / this.box[2] * 100)); }
    fit() { this.box = this.base.slice(); this.apply(); }
    zoom(f, cx, cy) {
      const [x, y, w, h] = this.box, nw = w * f;
      if (nw < this.base[2] / 12 || nw > this.base[2] * 6) return;
      if (cx === undefined) { cx = x + w / 2; cy = y + h / 2; }
      this.box = [cx - (cx - x) * f, cy - (cy - y) * f, nw, h * f]; this.apply();
    }
    select(ref) { this.sel = ref; for (const g of this.svg.querySelectorAll('.wp-node')) g.classList.toggle('sel', g.dataset.ref === ref); }
    draw() {
      const v = this.view, s = this.svg, byId = new Map(v.nodes.map(n => [n.id, n]));
      s.replaceChildren(markers());
      const gn = svg('g'), ge = svg('g');
      for (const n of v.nodes) gn.append(this.node(n));
      const inside = (a, b) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
      for (const e of v.edges) {
        const a = byId.get(e.source), b = byId.get(e.target);
        if (!a || !b || inside(a, b) || inside(b, a)) continue;
        const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2, dx = bx - ax, dy = by - ay;
        const ka = Math.min(a.w / 2 / (Math.abs(dx) || 1e-3), a.h / 2 / (Math.abs(dy) || 1e-3)), kb = Math.min(b.w / 2 / (Math.abs(dx) || 1e-3), b.h / 2 / (Math.abs(dy) || 1e-3));
        if (ka + kb >= 1) continue;
        const st = e.type ? (REL_STYLE[e.type] || {}) : { end: 'arr' };
        const line = svg('line', { x1: ax + dx * ka, y1: ay + dy * ka, x2: bx - dx * kb, y2: by - dy * kb, stroke: EDGE, 'stroke-width': 1.4, fill: 'none' });
        if (st.dash) line.setAttribute('stroke-dasharray', st.dash);
        if (st.start) line.setAttribute('marker-start', `url(#wpm-${st.start})`);
        if (st.end) line.setAttribute('marker-end', `url(#wpm-${st.end})`);
        const t = svg('title', {}, (e.type ? typeName(e.type) : 'Relação') + (e.name ? ': ' + e.name : '') + ' — ' + (a.name || '') + ' → ' + (b.name || ''));
        line.append(t);
        ge.append(line);
        if (e.name) ge.append(textBlock((ax + bx) / 2, (ay + by) / 2 - 4, e.name, 140, 1, { size: 10, color: '#5d7268' }));
      }
      s.append(gn, ge);
      this.apply();
      this.select(this.sel);
    }
    node(n) {
      const g = svg('g', { class: 'wp-node wp-' + n.kind, tabindex: 0, role: 'button', 'aria-label': (n.name || typeName(n.type)) + ', ' + typeName(n.type) });
      g.dataset.ref = n.ref;
      if (n.kind === 'junction') {
        g.append(svg('circle', { cx: n.x + n.w / 2, cy: n.y + n.h / 2, r: Math.min(n.w, n.h) / 2, fill: '#4d6358', stroke: 'none' }));
      } else if (n.kind === 'group') {
        g.append(svg('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 6, fill: n.fill || '#f4f7ef', 'fill-opacity': 0.75, stroke: '#a9bba5', 'stroke-width': 1.2, 'stroke-dasharray': '6 4' }));
        g.append(textBlock(n.x + 10, n.y + 18, n.name, n.w - 20, 1, { anchor: 'start', weight: 600, size: 12 }));
      } else if (n.kind === 'note') {
        g.append(svg('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 3, fill: n.fill || '#fffdf3', stroke: '#d7cfa6', 'stroke-width': 1 }));
        g.append(textBlock(n.x + 8, n.y + 16, n.name, n.w - 16, Math.max(1, Math.floor((n.h - 8) / 14)), { anchor: 'start', size: 11, color: '#5b5a4a' }));
      } else {
        const svc = /Service$/.test(n.type), soft = /(Process|Function|Event|Interaction)$/.test(n.type);
        const rx = svc ? Math.min(n.h / 2, 26) : soft ? 10 : n.kind === 'ref' ? 2 : 5;
        g.append(svg('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx, fill: n.fill || FILL[layerOf(n.type)], stroke: '#9fb3a4', 'stroke-width': 1.2 }));
        const lines = Math.max(1, Math.floor((n.h - 22) / 15.6));
        g.append(textBlock(n.x + n.w / 2, n.y + (n.h < 70 ? 20 : 22), n.name, n.w - 16, lines, {}));
        if (n.w >= 90 && n.h >= 45) g.append(svg('text', { x: n.x + n.w - 7, y: n.y + n.h - 6, 'font-size': 9, 'text-anchor': 'end', fill: '#7d9086', stroke: 'none' }, typeName(n.type)));
      }
      g.addEventListener('click', () => this.opts.onSelect && this.opts.onSelect(n));
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.opts.onSelect && this.opts.onSelect(n); } });
      return g;
    }
  }

  global.WP = { parseArchimate, parseCoArchi, GitHubSource, SiteSource, Viewer, typeName, layerOf, FILL, TYPE_PT, REL_PT };
})(window);
