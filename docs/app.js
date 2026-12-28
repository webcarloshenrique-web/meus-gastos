{
// Outro site não pode mostrar o app dentro de uma moldura para enganar o clique.
if (window.top !== window.self) { document.body.textContent = ''; throw new Error('Abra o Meus Gastos direto no navegador.'); }
/* ================================================================ Base */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
const money = c => fmt.format((c || 0) / 100);
const compact = c => { const v = Math.abs(c) / 100, s = v >= 1e6 ? (v/1e6).toFixed(1).replace('.', ',') + ' mi' : v >= 1000 ? (v/1000).toFixed(1).replace('.', ',') + ' mil' : Math.round(v).toString(); return (c < 0 ? '−' : '') + 'R$ ' + s; };
const ABBR = ['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];
const NOMES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const pad = n => String(n).padStart(2, '0');
const hojeD = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
const ymOf = d => +d.slice(0,4) * 12 + (+d.slice(5,7) - 1);
const ymNow = () => ymOf(hojeD());
const ymLabel = ym => `${ABBR[ym % 12]}/${String(Math.floor(ym / 12)).slice(2)}`;
const ymFull = ym => `${NOMES[ym % 12]} de ${Math.floor(ym / 12)}`;
const daysIn = ym => new Date(Math.floor(ym / 12), ym % 12 + 1, 0).getDate();
const dateIn = (ym, day) => `${Math.floor(ym / 12)}-${pad(ym % 12 + 1)}-${pad(Math.min(day, daysIn(ym)))}`;
const addMonths = (d, k) => { const ym = ymOf(d) + k; return dateIn(ym, +d.slice(8,10)); };
const dBR = d => d ? `${d.slice(8,10)}/${d.slice(5,7)}/${d.slice(0,4)}` : '';
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').trim();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const toast = msg => { const t = $('#toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => t.style.display = 'none', 2600); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const CATS0 = [
  ['Alimentação','🍔','#F4A261'],['Mercado','🛒','#2A9D8F'],['Transporte','🚗','#457B9D'],['Saúde','💊','#E76F51'],
  ['Casa e contas','🏠','#8D6E63'],['Compras','🛍️','#9C4DCC'],['Lazer','🎮','#E5487D'],['Educação','📚','#3F51B5'],
  ['Pessoas (Pix)','👤','#00A5B8'],['Outros','📦','#78858A']];
const PAYS = [['Crédito','💳'],['Débito','🏧'],['Pix','⚡'],['Dinheiro','💵'],['Boleto','🧾'],['Empréstimo','🏦']];
const PALS = [['Verde Dinheiro','#1B7F5C','#2FA37A'],['Azul Banco','#1F4E8C','#3A78C2'],['Ouro','#8A6300','#C08A1A'],['Petróleo','#0E5C66','#1C8A96'],['Grafite','#2F3E46','#52646E'],['Bordô','#7A1F3D','#A8385E']];
const TIPOS_E = ['Salário','Extra','Pix recebido','Depósito','Transferência','Outros'];
const KEYS = {
  'Alimentação':['ifood','rappi','restaurante','lanchonete','padaria','pizza','burger','mcdonald','subway','habibs','cafe','sorveteria','acai','churrasc','aiqfome','almoco','jantar','lanche'],
  'Mercado':['mercado','supermerc','atacad','carrefour','assai','pao de acucar','hortifruti','sacolao','mercearia','acougue'],
  'Transporte':['uber','99','posto','ipiranga','shell','petrobras','combust','gasolina','estacion','pedagio','sem parar','metro','onibus'],
  'Saúde':['farmacia','drogaria','droga raia','drogasil','pacheco','pague menos','hospital','clinica','laboratorio','dentista','otica','medico'],
  'Casa e contas':['aluguel','condominio','enel','light','cemig','sabesp','cedae','comgas','energia','agua','claro','vivo','tim','internet','luz'],
  'Compras':['amazon','mercado livre','shopee','magalu','magazine luiza','americanas','shein','aliexpress','renner','riachuelo','casas bahia','netshoes','tramontina'],
  'Lazer':['netflix','spotify','cinema','ingresso','steam','playstation','xbox','disney','hbo','prime video','youtube','globoplay'],
  'Educação':['escola','colegio','faculdade','universidade','curso','udemy','alura','livraria','livro']};

/* ================================================================ Estado */
const S = { items: new Map(), ready: false, view: 'painel', ym: ymNow(), filt: {q:'', c:'', p:'', k:''}, rep: 'mes', sel: null, daySel: null };
const all = t => [...S.items.values()].filter(x => x.t === t);
const cfg = () => S.items.get('cfg') || {t:'cfg', cats: CATS0.map(([n,e,c]) => ({n,e,c})), lim:{}, alert:80, pal:0, rules:{}};
const cats = () => cfg().cats;
const cat = n => n == null ? {n:'Pendente', e:'❓', c:'#B0B9B5'} : (cats().find(x => x.n === n) || {n, e:'📦', c:'#78858A'});
const payE = p => (PAYS.find(x => x[0] === p) || [,''])[1];

/* ================================================================ Armazenamento */
let store = null;
/** Há gasto lançado que ainda não chegou à nuvem? Sem "manter conectado" ele só existe na memória: avisa antes de fechar. */
let porEnviar = false;
window.addEventListener('beforeunload', e => { if (porEnviar && !manter()) e.preventDefault(); });
/** Emoji e cor entram direto no HTML: só passa o que é mesmo emoji curto e cor. */
const soEmoji = e => String(e ?? '').replace(/[<>&"'`=]/g, '').slice(0, 16) || '📦';
const soCor = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#78858A';
/** Confere os dados antes de usar: números são números, datas são datas. */
function sanear(o) {
  const n = {...o}, num = k => { if (k in n && n[k] != null) n[k] = Number.isFinite(+n[k]) ? Math.trunc(+n[k]) : 0; }, data = k => { if (k in n && n[k] && !/^\d{4}-\d{2}-\d{2}$/.test(n[k])) n[k] = '1970-01-01'; };
  ['v', 'pn', 'pt', 'ref', 'day', 'last', 'alert', 'pal'].forEach(num); ['d', 'start'].forEach(data);
  if (Array.isArray(n.cats)) n.cats = n.cats.filter(c => c && c.n).map(c => ({...c, n: String(c.n), e: soEmoji(c.e), c: soCor(c.c)}));
  if (n.lim) n.lim = Object.fromEntries(Object.entries(n.lim).filter(([, v]) => Number.isFinite(+v)).map(([k, v]) => [k, +v]));
  return n;
}
/** Firestore: cada item é um documento; "u" é o horário do servidor e "del" marca o que foi apagado (o celular lê os dois). */
function nuvemStore(F, db, uid) {
  const col = F.collection(db, 'users', uid, 'itens');
  const limpo = o => sanear(Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== undefined && k !== 'u' && k !== 'del')));
  // Sem internet a gravação fica na fila do navegador, por isso não se espera a resposta do servidor.
  const enviar = (k, o) => { F.setDoc(F.doc(col, k), {...o, u: F.serverTimestamp()}).catch(e => { console.error(e); setSync('⚠️ Não foi possível salvar na nuvem (' + e.code + ').'); }); };
  let parar = null, ouviu = false;
  return {
    async put(k, o) { o = limpo(o); S.items.set(k, o); render(); enviar(k, o); },
    async del(k) { S.items.delete(k); render(); enviar(k, {t: 'x', del: true}); },
    sub() {
      parar = F.onSnapshot(col, {includeMetadataChanges: true}, snap => {
        const mud = snap.docChanges();
        for (const ch of mud) {
          const o = ch.doc.data();
          if (ch.type === 'removed' || o.del) S.items.delete(ch.doc.id); else S.items.set(ch.doc.id, limpo(o));
        }
        setSync(snap.metadata.fromCache ? '○ Sem internet: envia quando voltar' : snap.metadata.hasPendingWrites ? 'Enviando…' : '✓ Sincronizado com o celular');
        porEnviar = snap.metadata.hasPendingWrites;
        const servidor = !snap.metadata.fromCache, inicio = !S.ready && (servidor || !navigator.onLine);
        if (inicio) { S.ready = true; render(); } else if (mud.length) pedirRender();
        // Só lança gastos fixos depois de ouvir o servidor, para não repetir os do celular.
        if (servidor && !ouviu) { ouviu = true; gerarFixos(); }
      }, e => { console.error(e); setSync('⚠️ Seus dados não puderam ser carregados (' + e.code + ').'); });
    },
    parar() { parar?.(); }
  };
}
/** Redesenha sem apagar o que está sendo digitado na página. */
function pedirRender() {
  const a = document.activeElement;
  if (a && $('#main').contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) { a.addEventListener('blur', () => setTimeout(render, 150), {once: true}); return; }
  render();
}
const setSync = t => { $('#sync').textContent = t; };
const put = (k, o) => store.put(k, o).catch(e => toast(e?.code === 'quota_exceeded' ? 'Espaço cheio: apague registros antigos.' : 'Não foi possível salvar.'));
const del = k => store.del(k).catch(() => toast('Não foi possível apagar.'));
const saveCfg = patch => put('cfg', {...cfg(), ...patch});

/* ================================================================ Regras do negócio */
function categorize(name) {
  const n = norm(name) + ' ';
  const rules = cfg().rules || {};
  const names = new Set(cats().map(c => c.n));
  for (const k of Object.keys(rules).sort((a, b) => b.length - a.length)) if (n.includes(k) && names.has(rules[k])) return rules[k];
  for (const [c, ws] of Object.entries(KEYS)) if (names.has(c) && ws.some(w => n.includes(w))) return c;
  return null;
}
function learn(name, c) {
  const k = norm(name); if (k.length < 3 || !c) return;
  const rules = {...(cfg().rules || {})}; if (rules[k] === c) return;
  rules[k] = c; saveCfg({rules});
}

/** Gastos fixos que já venceram e ainda não foram lançados (id determinístico: não duplica). */
async function gerarFixos() {
  const hoje = hojeD(), atual = ymNow();
  const gastos = all('g');
  for (const f of all('f')) {
    if (!f.on) continue;
    let last = f.last || 0;
    for (let m = Math.max(ymOf(f.start), (f.last || 0) + 1); m <= atual; m++) {
      const d = dateIn(m, f.day);
      if (d > hoje) break;
      const ja = gastos.some(g => g.fx === f.id && ymOf(g.d) === m);
      if (!ja) await put(`fx_${f.id}_${m}`, {t:'g', id:`fx_${f.id}_${m}`, v:f.v, n:f.n, c:f.c, d, h:'', pay:f.pay || '', card:f.card || '', fx:f.id, src:'fixo'});
      last = m;
    }
    if (last !== (f.last || 0)) await put(f.id, {...f, last});
  }
}
/** Fixos que ainda vão vencer no mês (não gravados). */
function previstos(ym) {
  const hoje = hojeD();
  if (ym < ymNow()) return [];
  return all('f').filter(f => f.on && ym > (f.last || 0) && ym >= ymOf(f.start)).map(f => {
    const d = dateIn(ym, f.day);
    return d > hoje ? {t:'g', id:`prev_${f.id}_${ym}`, v:f.v, n:f.n, c:f.c, d, pay:f.pay || '', card:f.card || '', fx:f.id, src:'previsto'} : null;
  }).filter(Boolean);
}
const gastosMes = ym => all('g').filter(g => ymOf(g.d) === ym).concat(previstos(ym)).sort((a, b) => b.d.localeCompare(a.d));
const totalMes = ym => gastosMes(ym).reduce((s, g) => s + g.v, 0);
const entradasMes = ym => all('e').filter(e => (e.ref || ymOf(e.d)) === ym);
function saldo(ym) {
  const lista = gastosMes(ym), saiu = lista.reduce((s, g) => s + g.v, 0);
  const aVencer = lista.filter(g => g.src === 'previsto').reduce((s, g) => s + g.v, 0);
  const entrou = entradasMes(ym).reduce((s, e) => s + e.v, 0);
  const ant = [1,2,3].map(k => entradasMes(ym - k).reduce((s, e) => s + e.v, 0)).filter(v => v > 0);
  const media = ant.length ? Math.round(ant.reduce((a, b) => a + b, 0) / ant.length) : 0;
  const renda = entrou || media;
  const hoje = +hojeD().slice(8, 10), dim = daysIn(ym);
  let proj = null, porDia = null;
  if (ym === ymNow()) {
    const fixos = lista.filter(g => g.fx).reduce((s, g) => s + g.v, 0), parc = lista.filter(g => g.pt > 1).reduce((s, g) => s + g.v, 0);
    const vari = Math.max(0, saiu - fixos - parc);
    if (hoje >= 3 && saiu > 0) proj = Math.round(vari * dim / hoje) + fixos + parc;
    if (renda > 0) porDia = Math.round((renda - saiu) / Math.max(1, dim - hoje + 1));
  }
  return {saiu, aVencer, entrou, renda, estimada: !entrou && media > 0, proj, porDia, lista};
}

/* ================================================================ Navegação */
const VIEWS = [
  ['painel','Painel','M3 12l9-8 9 8M5 10v10h14V10'],['lanc','Lançamentos','M4 6h16M4 12h16M4 18h10'],
  ['entradas','Entradas','M12 19V5M5 12l7-7 7 7'],['fixos','Gastos fixos','M4 12a8 8 0 0114-5M20 12a8 8 0 01-14 5M18 3v4h-4M6 21v-4h4'],
  ['rel','Relatórios','M5 20V10M12 20V4M19 20v-7'],['cal','Calendário','M4 6h16v14H4zM4 10h16M8 3v4M16 3v4'],
  null,['lim','Limites','M12 3a9 9 0 100 18 9 9 0 000-18zm0 5a4 4 0 100 8 4 4 0 000-8z'],['planilha','Planilha Excel','M5 3h10l4 4v14H5zM9 12l6 6M15 12l-6 6'],['ajustes','Ajustes','M12 8a4 4 0 100 8 4 4 0 000-8zM3 12h3M18 12h3M12 3v3M12 18v3']];
function renderNav() {
  const pend = all('g').filter(g => g.c == null).length;
  $('#nav').innerHTML = VIEWS.map(v => v ? `<button class="nav" data-v="${v[0]}" ${S.view === v[0] ? 'aria-current="page"' : ''}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${v[2]}"/></svg>${v[1]}
    ${v[0] === 'lanc' && pend ? `<span class="b">${pend}</span>` : ''}</button>` : '<div class="sep"></div>').join('');
}
function go(v) { S.view = v; if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v); render(); window.scrollTo(0, 0); }

/* ================================================================ Peças */
const monthStrip = () => {
  const now = ymNow(), list = []; for (let m = S.ym - 7; m <= S.ym + 4; m++) list.push(m);
  return `<div class="months" id="months">${list.map(m => { const t = totalMes(m); return `<button class="mo ${m > now ? 'f' : ''}" data-ym="${m}" aria-pressed="${m === S.ym}"><b>${ABBR[m % 12]}</b><span class="num">${m === now ? 'hoje · ' : ''}${t ? (m > now ? '⏳' : '') + compact(t).replace('R$ ', '') : '—'}</span></button>`; }).join('')}</div>`;
};
const catRow = (c, v, tot, attrs = '') => { const ci = cat(c), pct = tot ? Math.round(v * 100 / tot) : 0;
  return `<button class="row btnr" ${attrs}><span class="ic" style="background:${ci.c}22">${ci.e}</span><span class="grow"><span style="display:flex;gap:8px"><b class="grow">${esc(ci.n)}</b><b class="num">${money(v)}</b></span><span style="display:flex;gap:8px;align-items:center"><span class="track grow"><i style="width:${pct}%;background:${ci.c}"></i></span><span class="hint num" style="width:38px;text-align:right">${pct}%</span></span></span></button>`; };
const expRow = g => { const ci = cat(g.c);
  const tags = [g.pt > 1 ? `<span class="tag">${g.pn}/${g.pt}</span>` : '', g.src === 'previsto' ? '<span class="tag w">⏳ a vencer</span>' : g.fx ? '<span class="tag">🔁 fixo</span>' : '', g.pay ? `<span class="tag">${payE(g.pay)} ${esc(g.pay)}${g.card ? ' ' + esc(cardShort(g.card)) : ''}</span>` : ''].join(' ');
  return `<button class="row btnr" data-edit="${esc(g.id)}"><span class="ic" style="background:${ci.c}22">${ci.e}</span><span class="grow"><b>${esc(g.n)}</b><br><span class="hint">${esc(ci.n)} · ${dBR(g.d)}</span> ${tags}</span><b class="num" style="color:${g.src === 'previsto' ? 'var(--warn)' : 'inherit'}">${money(g.v)}</b></button>`; };
const cardShort = c => c.includes('•') ? '•' + c.split('•').pop() : c;
const bars = (vals, labels, sel, data, fut = []) => { const mx = Math.max(1, ...vals);
  return `<div class="bars">${vals.map((v, i) => `<button class="bar ${i === sel ? 'on' : ''} ${fut[i] ? 'fut' : ''}" data-bar="${data[i]}" aria-label="${esc(labels[i])}: ${money(v)}"><em class="num">${v ? compact(v).replace('R$ ', '') : ''}</em><i style="height:${Math.max(2, v * 100 / mx)}%"></i><span>${esc(labels[i])}</span></button>`).join('')}</div>`; };

/* ================================================================ Painel */
function vPainel() {
  const ym = S.ym, s = saldo(ym), lista = s.lista, tot = s.saiu;
  const porCat = Object.entries(lista.reduce((a, g) => (a[g.c ?? '∅'] = (a[g.c ?? '∅'] || 0) + g.v, a), {})).map(([c, v]) => [c === '∅' ? null : c, v]).sort((a, b) => b[1] - a[1]);
  const meses = [-3, -2, -1, 0, 1].map(k => ym + k), now = ymNow();
  const prox = [1,2,3,4,5,6].map(k => now + k).map(m => [m, totalMes(m)]).filter(x => x[1] > 0);
  const lim = cfg().lim || {}, alert = cfg().alert || 80;
  const prev = totalMes(ym - 1), diff = tot - prev;
  const pend = all('g').filter(g => g.c == null);
  return `
  <div class="top"><h1>${ymFull(ym)}</h1><span class="sp"></span><button class="btn g" data-act="novaEntrada">+ Entrada</button><button class="btn" data-act="novo">+ Novo gasto <span class="hint" style="color:#fff;opacity:.8">(N)</span></button></div>
  ${monthStrip()}
  <section class="hero" style="margin-top:14px">
    <div>
      <div class="lbl">${ym > now ? 'Já comprometido' : s.aVencer ? 'Gastos do mês (pagos + a vencer)' : 'Gastos do mês'}</div>
      <div class="big num">${money(tot)}</div>
      ${s.renda && ym <= now ? `<div class="meter"><i style="width:${Math.min(100, tot * 100 / s.renda)}%"></i></div><div class="lbl" style="margin-top:6px">${Math.round(tot * 100 / s.renda)}% da entrada${s.estimada ? ' estimada' : ''} de ${money(s.renda)}</div>` : ''}
      <div class="pills">
        ${prev && ym <= now ? `<span class="pill">${diff > 0 ? '▲' : diff < 0 ? '▼' : '='} ${Math.round(Math.abs(diff) * 100 / prev)}% vs ${ABBR[(ym + 11) % 12]}</span>` : ''}
        ${s.aVencer ? `<span class="pill">⏳ a vencer ${compact(s.aVencer)}</span>` : ''}
        ${s.proj ? `<span class="pill">🔮 previsão ${compact(s.proj)}</span>` : ''}
      </div>
    </div>
    <div class="kpis">
      <div class="kpi"><small>${s.estimada ? 'Entrada (estimada)' : 'Entrou'}</small><b class="num">${s.renda ? money(s.renda) : '—'}</b></div>
      <div class="kpi"><small>Disponível</small><b class="num">${s.renda ? money(s.renda - tot) : '—'}</b></div>
      <div class="kpi"><small>Por dia até o fim do mês</small><b class="num">${s.porDia != null ? money(Math.max(0, s.porDia)) : '—'}</b></div>
      <div class="kpi"><small>Lançamentos</small><b class="num">${lista.length}</b></div>
    </div>
  </section>
  ${pend.length ? `<div class="card" style="margin-top:16px;border-color:var(--warn);display:flex;align-items:center;gap:12px"><span style="font-size:22px">❓</span><span class="grow"><b>${pend.length} gasto(s) sem categoria</b><br><span class="hint">Classifique para os relatórios ficarem certos.</span></span><button class="btn o" data-act="pendentes">Classificar</button></div>` : ''}
  <div class="grid g2" style="margin-top:16px">
    <section class="card"><h2>Gastos por mês</h2><p class="hint" style="margin:-6px 0 0">Toque em uma barra para abrir o mês. Listrado = previsto.</p>${bars(meses.map(totalMes), meses.map(m => ABBR[m % 12]), 3, meses, meses.map(m => m > now))}</section>
    <section class="card"><h2>Onde foi o dinheiro</h2>${porCat.length ? porCat.slice(0, 6).map(([c, v]) => catRow(c, v, tot, `data-gocat="${esc(c ?? '')}"`)).join('') : '<p class="empty">Nenhum gasto neste mês.</p>'}</section>
    <section class="card"><h2>Próximos meses</h2><p class="hint" style="margin:-6px 0 8px">Parcelas e contas fixas já comprometidas.</p>${prox.length ? prox.map(([m, v]) => `<button class="row btnr" data-ym="${m}"><b class="grow">${ymFull(m)}</b><b class="num" style="color:var(--warn)">${money(v)}</b></button>`).join('') : '<p class="hint">Nada marcado.</p>'}</section>
    <section class="card"><h2>Limites do mês</h2>${Object.keys(lim).length ? Object.entries(lim).map(([c, l]) => { const g = lista.filter(x => x.c === c).reduce((s, x) => s + x.v, 0), p = Math.round(g * 100 / l), col = p >= 100 ? 'var(--red)' : p >= alert ? 'var(--warn)' : 'var(--ok)';
      return `<div style="padding:6px"><div style="display:flex;gap:8px"><span class="grow">${cat(c).e} ${esc(c)}</span><span class="num hint" style="color:${col}">${compact(g)} de ${compact(l)} · ${p}%</span></div><div class="track"><i style="width:${Math.min(100, p)}%;background:${col}"></i></div></div>`; }).join('') : `<p class="hint">Nenhum limite definido.</p><button class="btn o" data-v="lim">Definir limites</button>`}</section>
  </div>
  <section class="card" style="margin-top:16px"><h2>Últimos lançamentos</h2>${lista.length ? lista.slice(0, 8).map(expRow).join('') + `<button class="btn g" data-v="lanc" style="margin-top:8px">Ver todos</button>` : '<p class="empty">Nenhum gasto neste mês. Use “+ Novo gasto” ou importe a planilha do celular.</p>'}</section>`;
}

/* ================================================================ Lançamentos */
function vLanc() {
  const f = S.filt, ym = S.ym;
  let lista = f.all ? all('g').slice().sort((a, b) => b.d.localeCompare(a.d)) : gastosMes(ym);
  if (f.q) lista = lista.filter(g => norm(g.n).includes(norm(f.q)));
  if (f.c) lista = lista.filter(g => (f.c === '__p' ? g.c == null : g.c === f.c));
  if (f.p) lista = lista.filter(g => g.pay === f.p);
  if (f.k) lista = lista.filter(g => g.card === f.k);
  const tot = lista.reduce((s, g) => s + g.v, 0);
  const cards = [...new Set(all('g').map(g => g.card).filter(Boolean))];
  return `<div class="top"><h1>Lançamentos</h1><span class="sp"></span><button class="btn" data-act="novo">+ Novo gasto</button></div>
  ${f.all ? '' : monthStrip()}
  <div class="card" style="margin-top:14px">
    <div class="filters">
      <input type="search" id="fq" placeholder="Buscar pelo nome…" value="${esc(f.q)}" style="flex:2">
      <select id="fc"><option value="">Todas as categorias</option><option value="__p" ${f.c === '__p' ? 'selected' : ''}>❓ Sem categoria</option>${cats().map(c => `<option ${f.c === c.n ? 'selected' : ''}>${esc(c.n)}</option>`).join('')}</select>
      <select id="fp"><option value="">Toda forma de pagamento</option>${PAYS.map(p => `<option ${f.p === p[0] ? 'selected' : ''}>${p[0]}</option>`).join('')}</select>
      ${cards.length ? `<select id="fk"><option value="">Todos os cartões</option>${cards.map(c => `<option ${f.k === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : ''}
      <button class="chip" id="fall" aria-pressed="${!!f.all}">Todos os meses</button>
    </div>
    <p class="hint">${lista.length} lançamento(s) · <b class="num" style="color:var(--ink)">${money(tot)}</b></p>
    ${lista.length ? `<div class="scroll"><table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Pagamento</th><th>Parcela</th><th class="r">Valor</th></tr></thead><tbody>
    ${lista.slice(0, 400).map(g => `<tr data-edit="${esc(g.id)}"><td class="num">${dBR(g.d)}</td><td><b>${esc(g.n)}</b>${g.src === 'previsto' ? ' <span class="tag w">⏳ a vencer</span>' : g.fx ? ' <span class="tag">🔁 fixo</span>' : ''}</td><td>${cat(g.c).e} ${esc(cat(g.c).n)}</td><td>${g.pay ? payE(g.pay) + ' ' + esc(g.pay) : '—'}${g.card ? `<br><span class="hint">${esc(g.card)}</span>` : ''}</td><td>${g.pt > 1 ? g.pn + '/' + g.pt : ''}</td><td class="r num"><b>${money(g.v)}</b></td></tr>`).join('')}
    </tbody></table></div>${lista.length > 400 ? '<p class="hint">Mostrando os 400 mais recentes. Use os filtros.</p>' : ''}` : '<p class="empty">Nada encontrado.</p>'}
  </div>`;
}

/* ================================================================ Entradas */
function vEntradas() {
  const ym = S.ym, lista = entradasMes(ym).sort((a, b) => b.d.localeCompare(a.d)), s = saldo(ym);
  const por = k => lista.filter(e => e.k === k).reduce((a, e) => a + e.v, 0);
  return `<div class="top"><h1>Entradas</h1><span class="sp"></span><button class="btn" data-act="novaEntrada">+ Nova entrada</button></div>
  ${monthStrip()}
  <div class="grid g3" style="margin-top:14px">
    <div class="card"><span class="hint">Entrou (paga ${ymFull(ym)})</span><h2 class="num" style="font-size:26px;margin:4px 0 0;color:var(--ok)">${money(s.entrou)}</h2></div>
    <div class="card"><span class="hint">Gastos do mês</span><h2 class="num" style="font-size:26px;margin:4px 0 0;color:var(--red)">${money(s.saiu)}</h2></div>
    <div class="card"><span class="hint">Disponível</span><h2 class="num" style="font-size:26px;margin:4px 0 0;color:${s.entrou - s.saiu >= 0 ? 'var(--ok)' : 'var(--red)'}">${money(s.entrou - s.saiu)}</h2></div>
  </div>
  <div class="card" style="margin-top:16px">
    <p class="hint">💼 Salário ${money(por('Salário'))} · ✨ Extras ${money(por('Extra'))} · outras ${money(s.entrou - por('Salário') - por('Extra'))}. O salário que cai no começo do mês pode pagar o mês anterior: escolha o “mês que paga” ao lançar.</p>
    ${lista.length ? `<table><thead><tr><th>Caiu em</th><th>Descrição</th><th>Tipo</th><th class="r">Valor</th></tr></thead><tbody>${lista.map(e => `<tr data-ent="${esc(e.id)}"><td class="num">${dBR(e.d)}</td><td><b>${esc(e.n)}</b></td><td>${esc(e.k)}</td><td class="r num" style="color:var(--ok)"><b>+ ${money(e.v)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nenhuma entrada que pague este mês.</p>'}
  </div>`;
}

/* ================================================================ Fixos */
function vFixos() {
  const fx = all('f').sort((a, b) => a.day - b.day), tot = fx.filter(f => f.on).reduce((s, f) => s + f.v, 0);
  return `<div class="top"><h1>Gastos fixos</h1><span class="sp"></span><button class="btn" data-act="novoFixo">+ Novo gasto fixo</button></div>
  <div class="card"><p class="hint">Contas que se repetem todo mês. O app lança cada uma no dia do vencimento; antes disso ela aparece como ⏳ a vencer.</p>
  <p style="font-size:22px;font-weight:800;margin:6px 0 14px" class="num">${money(tot)} <span class="hint" style="font-size:14px;font-weight:500">por mês · ${fx.filter(f => f.on).length} ativa(s)</span></p>
  ${fx.length ? fx.map(f => `<button class="row btnr" data-fixo="${esc(f.id)}"><span class="ic" style="background:${cat(f.c).c}22">${cat(f.c).e}</span><span class="grow"><b style="${f.on ? '' : 'color:var(--mut)'}">${esc(f.n)}</b><br><span class="hint">${f.on ? 'Todo dia ' + f.day : '⏸ Parado'} · ${esc(cat(f.c).n)}${f.pay ? ' · ' + payE(f.pay) + ' ' + esc(f.pay) : ''}</span></span><b class="num">${money(f.v)}</b></button>`).join('') : '<p class="empty">Nenhum gasto fixo. Ex.: aluguel, internet, plano de celular.</p>'}</div>`;
}

/* ================================================================ Relatórios */
function insights(ym) {
  const l = gastosMes(ym), p = gastosMes(ym - 1), t = l.reduce((s, g) => s + g.v, 0), pt = p.reduce((s, g) => s + g.v, 0), out = [];
  if (!l.length) return [['ℹ️', 'Ainda não há gastos neste mês.']];
  const by = arr => arr.reduce((a, g) => (a[g.c ?? 'Pendente'] = (a[g.c ?? 'Pendente'] || 0) + g.v, a), {});
  const cur = by(l), ant = by(p), A = ABBR[(ym + 11) % 12];
  if (pt) { const d = t - pt; out.push([d > 0 ? '📈' : '📉', d > 0 ? `Você gastou ${money(d)} a mais que em ${A} (+${Math.round(d * 100 / pt)}%).` : `Você gastou ${money(-d)} a menos que em ${A}.`]);
    const ds = [...new Set([...Object.keys(cur), ...Object.keys(ant)])].map(k => [k, (cur[k] || 0) - (ant[k] || 0)]).sort((a, b) => b[1] - a[1]);
    if (ds[0]?.[1] > 0) out.push([cat(ds[0][0] === 'Pendente' ? null : ds[0][0]).e, `O que mais aumentou: ${ds[0][0]}, +${money(ds[0][1])}.`]);
    const lo = ds[ds.length - 1]; if (lo?.[1] < 0) out.push(['💚', `Você economizou em ${lo[0]}: ${money(-lo[1])} a menos.`]); }
  const top = Object.entries(cur).sort((a, b) => b[1] - a[1])[0]; out.push(['🎯', `${top[0]} é a maior parte: ${Math.round(top[1] * 100 / t)}% do mês (${money(top[1])}).`]);
  const mx = l.reduce((a, g) => g.v > a.v ? g : a); out.push(['🏷️', `Maior gasto: ${money(mx.v)} em ${mx.n} (${dBR(mx.d).slice(0, 5)}).`]);
  const fx = l.filter(g => g.fx).reduce((s, g) => s + g.v, 0); if (fx) out.push(['🔁', `Contas fixas: ${money(fx)} (${Math.round(fx * 100 / t)}%).`]);
  const pc = l.filter(g => g.pt > 1).reduce((s, g) => s + g.v, 0); if (pc) out.push(['💳', `Parcelas ocupam ${money(pc)} deste mês.`]);
  const em = l.filter(g => g.pay === 'Empréstimo').reduce((s, g) => s + g.v, 0); if (em) out.push(['🏦', `Empréstimos: ${money(em)} (${Math.round(em * 100 / t)}%).`]);
  const pq = l.filter(g => g.v <= 3000); if (pq.length >= 5) out.push(['☕', `Gastos pequenos (até R$ 30) somaram ${money(pq.reduce((s, g) => s + g.v, 0))} em ${pq.length} compras.`]);
  const s = saldo(ym); if (s.proj) out.push(['🔮', `No ritmo atual o mês fecha com cerca de ${money(s.proj)} em gastos${s.renda ? `, sobrando ${money(s.renda - s.proj)}` : ''}.`]);
  return out;
}
function vRel() {
  const ym = S.ym, l = gastosMes(ym), t = l.reduce((s, g) => s + g.v, 0), now = ymNow(), tab = S.rep;
  const tabs = [['mes','Por mês'],['dia','Por dia'],['cat','Categorias'],['pay','Pagamento'],['card','Cartões'],['sobra','Sobra']];
  let body = '';
  const group = (key, lbl) => Object.entries(l.reduce((a, g) => { const k = key(g); a[k] = (a[k] || 0) + g.v; return a; }, {})).sort((a, b) => b[1] - a[1]);
  const detail = arr => `<div style="border:1.5px solid color-mix(in srgb,var(--p) 50%,transparent);border-radius:14px;padding:8px;margin:4px 0 10px">${arr.length ? arr.map(expRow).join('') : '<p class="hint">Nada aqui.</p>'}</div>`;
  if (tab === 'mes') { const ms = [-3,-2,-1,0,1].map(k => ym + k);
    body = `<h2>Quanto você gastou por mês</h2><p class="hint">Toque em uma barra: o gráfico anda e sempre deixa um mês à frente.</p>${bars(ms.map(totalMes), ms.map(m => ABBR[m % 12] + '/' + String(Math.floor(m / 12)).slice(2)), 3, ms, ms.map(m => m > now))}<h2 style="margin-top:14px">Gastos de ${ymFull(ym)} · ${money(t)}</h2>${detail(l)}`; }
  else if (tab === 'dia') { const dim = daysIn(ym), v = Array(dim).fill(0); l.forEach(g => v[+g.d.slice(8) - 1] += g.v); const sd = S.daySel ?? (ym === now ? +hojeD().slice(8) - 1 : 0);
    body = `<h2>Gastos por dia</h2>${bars(v, v.map((_, i) => (i === 0 || (i + 1) % 5 === 0) ? String(i + 1) : ''), sd, v.map((_, i) => 'd' + i))}<h2 style="margin-top:14px">Dia ${sd + 1} · ${money(v[sd])}</h2>${detail(l.filter(g => +g.d.slice(8) === sd + 1))}`; }
  else if (tab === 'cat') { const g = group(x => x.c ?? '∅'); let acc = 0;
    const grad = g.map(([c, v]) => { const a = acc; acc += v * 360 / (t || 1); return `${cat(c === '∅' ? null : c).c} ${a}deg ${acc}deg`; }).join(',');
    body = `<h2>Para onde foi o dinheiro</h2><div class="grid g2" style="align-items:center"><div class="donut" style="background:${t ? `conic-gradient(${grad})` : 'var(--line)'}"><div><span class="hint">Total</span><b class="num" style="font-size:18px">${compact(t)}</b></div></div><div>${g.map(([c, v]) => { const n = c === '∅' ? null : c; return catRow(n, v, t, `data-rsel="${esc(c)}"`) + (S.sel === c ? detail(l.filter(x => (x.c ?? '∅') === c)) : ''); }).join('') || '<p class="hint">Sem gastos.</p>'}</div></div>`; }
  else if (tab === 'pay') { const g = group(x => x.pay || 'Não informado');
    body = `<h2>Como você pagou</h2><p class="hint">Toque em uma forma de pagamento para ver o demonstrativo.</p>${g.map(([p, v]) => catRowRaw(payE(p) || '❔', p, v, t, 'var(--p)', `data-rsel="${esc(p)}"`) + (S.sel === p ? detail(l.filter(x => (x.pay || 'Não informado') === p)) : '')).join('') || '<p class="hint">Sem gastos.</p>'}`; }
  else if (tab === 'card') { const g = group(x => x.card || '').filter(x => x[0]); const sc = g.reduce((s, x) => s + x[1], 0); const cols = ['var(--p)','var(--warn)','#7E57C2','#00897B','#D81B60','#5D4037'];
    body = `<h2>Por cartão</h2>${g.length ? g.map(([c, v], i) => catRowRaw('💳', c, v, sc, cols[i % 6], `data-rsel="${esc(c)}"`) + (S.sel === c ? detail(l.filter(x => x.card === c)) : '')).join('') + `<div class="row" style="border-top:1px solid var(--line);margin-top:6px"><b class="grow">Somatório dos cartões</b><b class="num" style="color:var(--p)">${money(sc)}</b></div>` : '<p class="hint">Nenhum gasto com cartão identificado neste mês. Informe o cartão ao lançar.</p>'}`; }
  else { const ms = [-4,-3,-2,-1,0].map(k => ym + k), mx = Math.max(1, ...ms.map(m => Math.max(totalMes(m), entradasMes(m).reduce((s, e) => s + e.v, 0))));
    body = `<h2>Entradas × gastos</h2>${ms.map(m => { const e = entradasMes(m).reduce((s, x) => s + x.v, 0), g = totalMes(m); return `<button class="row btnr" data-ym="${m}"><b style="width:52px">${ABBR[m % 12]}</b><span class="grow"><span class="track" style="height:10px"><i style="width:${e * 100 / mx}%;background:var(--ok)"></i></span><span class="track" style="height:10px"><i style="width:${g * 100 / mx}%;background:var(--red)"></i></span></span><b class="num" style="width:96px;text-align:right;color:${e - g >= 0 ? 'var(--ok)' : 'var(--red)'}">${e ? compact(e - g) : '—'}</b></button>`; }).join('')}<p class="hint">Verde = entrou · vermelho = saiu · número = sobra.</p>`; }
  return `<div class="top"><h1>Relatórios</h1></div>${monthStrip()}
  <div class="seg" style="margin:14px 0" id="reptabs">${tabs.map(([k, n]) => `<button data-rep="${k}" aria-pressed="${tab === k}">${n}</button>`).join('')}</div>
  <div class="grid" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)"><section class="card">${body}</section>
  <section class="card"><h2>Entenda seus gastos</h2>${insights(ym).map(([e, s]) => `<div class="row" style="align-items:flex-start"><span style="font-size:18px">${e}</span><span>${esc(s)}</span></div>`).join('')}</section></div>`;
}
const catRowRaw = (emoji, name, v, tot, color, attrs) => { const pct = tot ? Math.round(v * 100 / tot) : 0;
  return `<button class="row btnr" ${attrs}><span class="ic" style="background:var(--soft)">${emoji}</span><span class="grow"><span style="display:flex;gap:8px"><b class="grow">${esc(name)}</b><b class="num">${money(v)}</b></span><span style="display:flex;gap:8px;align-items:center"><span class="track grow"><i style="width:${pct}%;background:${color}"></i></span><span class="hint num" style="width:38px;text-align:right">${pct}%</span></span></span></button>`; };

/* ================================================================ Calendário */
function vCal() {
  const ym = S.ym, l = gastosMes(ym), dim = daysIn(ym), v = Array(dim).fill(0); l.forEach(g => v[+g.d.slice(8) - 1] += g.v);
  const mx = Math.max(1, ...v), first = new Date(Math.floor(ym / 12), ym % 12, 1).getDay();
  const sel = S.daySel ?? (ym === ymNow() ? +hojeD().slice(8) - 1 : 0);
  return `<div class="top"><h1>Calendário</h1></div>${monthStrip()}
  <div class="grid g2" style="margin-top:14px"><section class="card"><h2>${ymFull(ym)}</h2><p class="hint" style="margin-top:-6px">Quanto mais escuro, mais você gastou no dia.</p>
  <div class="cal">${['D','S','T','Q','Q','S','S'].map(d => `<span class="h">${d}</span>`).join('')}${'<span></span>'.repeat(first)}${v.map((x, i) => { const a = x ? .2 + .8 * x / mx : 0; return `<button class="day" data-day="${i}" aria-pressed="${i === sel}" style="${x ? `background:color-mix(in srgb,var(--p) ${Math.round(a * 100)}%,var(--card));color:${a > .55 ? '#fff' : 'inherit'}` : ''}"><b>${i + 1}</b><em class="num">${x ? compact(x).replace('R$ ', '') : ''}</em></button>`; }).join('')}</div></section>
  <section class="card"><h2>Dia ${sel + 1} · ${money(v[sel])}</h2>${l.filter(g => +g.d.slice(8) === sel + 1).map(expRow).join('') || '<p class="hint">Nenhum gasto neste dia.</p>'}</section></div>`;
}

/* ================================================================ Limites */
function vLim() {
  const lim = cfg().lim || {}, alert = cfg().alert || 80, l = gastosMes(ymNow());
  return `<div class="top"><h1>Limites por categoria</h1></div>
  <div class="card"><h2>Quando avisar</h2><div class="chips">${[50,60,70,80,90].map(p => `<button class="chip" data-alert="${p}" aria-pressed="${alert === p}">${p}%</button>`).join('')}</div><p class="hint">A barra fica laranja nessa porcentagem e vermelha ao passar de 100%.</p></div>
  <div class="grid g2" style="margin-top:16px">${cats().map(c => { const g = l.filter(x => x.c === c.n).reduce((s, x) => s + x.v, 0), L = lim[c.n] || 0, p = L ? Math.round(g * 100 / L) : 0, col = p >= 100 ? 'var(--red)' : p >= alert ? 'var(--warn)' : 'var(--ok)';
    return `<div class="card"><div class="row" style="padding:0"><span class="ic" style="background:${c.c}22">${c.e}</span><span class="grow"><b>${esc(c.n)}</b><br><span class="hint">Gasto neste mês: ${money(g)}${L ? ` · ${p}%` : ''}</span></span></div>
    <label for="lim-${esc(c.n)}">Limite do mês</label><input type="text" inputmode="numeric" class="moneyIn num" id="lim-${esc(c.n)}" data-lim="${esc(c.n)}" value="${L ? money(L) : ''}" placeholder="Sem limite">
    ${L ? `<div class="track"><i style="width:${Math.min(100, p)}%;background:${col}"></i></div>` : ''}</div>`; }).join('')}</div>`;
}

/* ================================================================ Planilha */
const HEAD = ['Tipo','Data','Hora','Descrição','Categoria','Valor (R$)','Parcela atual','Total de parcelas','Criar próximas parcelas?','Forma de pagamento','Fixo?','Cartão','Mês de referência'];
function vPlanilha() {
  return `<div class="top"><h1>Planilha Excel</h1></div>
  <div class="grid g2">
    <section class="card"><h2>Exportar</h2><p class="hint">Gera um .xlsx com os lançamentos (gastos e entradas) e uma aba de resumo. Abre no Excel, no Google Planilhas e importa no app do celular.</p>
      <label for="exDe">De</label><input type="date" id="exDe" value="${dateIn(S.ym, 1)}"><label for="exAte">Até</label><input type="date" id="exAte" value="${dateIn(S.ym, 31)}">
      <div class="acts" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn" data-act="exportar">Exportar período</button><button class="btn o" data-act="exportarTudo">Exportar tudo</button></div></section>
    <section class="card"><h2>Importar do celular ou de uma planilha</h2><p class="hint">No celular: Menu → Exportar / Backup → Tudo → Excel. Depois escolha o arquivo aqui. Também aceita o modelo preenchido à mão.</p>
      <div class="seg" style="margin-top:12px" id="impMode"><button data-imp="add" aria-pressed="${S.imp !== 'rep'}">Só adicionar o que falta</button><button data-imp="rep" aria-pressed="${S.imp === 'rep'}">Substituir importação anterior</button></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn" data-act="importar">Escolher arquivo</button><button class="btn g" data-act="modelo">Baixar modelo</button></div>
      <p class="hint" id="impRes"></p></section>
  </div>
  <section class="card" style="margin-top:16px"><h2>Colunas</h2><p class="hint">São as mesmas do app do celular. Obrigatórias: Data e Valor.</p><div class="chips">${HEAD.map(h => `<span class="tag" style="font-size:13px">${h}</span>`).join('')}</div></section>`;
}
function linhasExport(de, ate) {
  const rows = [HEAD];
  all('g').filter(g => g.d >= de && g.d <= ate).sort((a, b) => a.d.localeCompare(b.d)).forEach(g => rows.push(['Gasto', dBR(g.d), g.h || '', g.n, g.c || '', g.v / 100, g.pt > 1 ? g.pn : '', g.pt > 1 ? g.pt : '', g.pt > 1 ? 'Não' : '', g.pay || '', g.fx ? 'Sim' : 'Não', g.card || '', '']));
  all('e').filter(e => e.d >= de && e.d <= ate).sort((a, b) => a.d.localeCompare(b.d)).forEach(e => { const r = e.ref || ymOf(e.d); rows.push(['Entrada', dBR(e.d), '', e.n, e.k, e.v / 100, '', '', '', '', '', '', `${pad(r % 12 + 1)}/${Math.floor(r / 12)}`]); });
  return rows;
}
async function exportar(de, ate, nome) {
  if (!window.XLSX) return toast('A biblioteca de planilha não carregou. Verifique a internet.');
  const rows = linhasExport(de, ate);
  if (rows.length <= 1) return toast('Não há registros nesse período.');
  const g = rows.filter(r => r[0] === 'Gasto'), tot = g.reduce((s, r) => s + r[5], 0), ent = rows.filter(r => r[0] === 'Entrada').reduce((s, r) => s + r[5], 0);
  const bc = {}; g.forEach(r => bc[r[4] || 'Pendente'] = (bc[r[4] || 'Pendente'] || 0) + r[5]);
  const res = [['Resumo', ''], ['Período', `${dBR(de)} a ${dBR(ate)}`], ['Total gasto', tot], ['Total de entradas', ent], ['Sobra', ent - tot], [], ['Categoria', 'Total (R$)', '% do total'], ...Object.entries(bc).sort((a, b) => b[1] - a[1]).map(([c, v]) => [c, v, tot ? Math.round(v * 100 / tot) + '%' : '0%'])];
  const wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [10,12,8,30,18,14,13,17,24,19,8,22,18].map(w => ({wch: w}));
  XLSX.utils.book_append_sheet(wb, ws, 'Lançamentos'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(res), 'Resumo');
  await salvarArquivo(nome, XLSX.write(wb, {type: 'array', bookType: 'xlsx'}));
}
async function salvarArquivo(nome, data) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); toast('Arquivo salvo ✓');
}
function modelo() {
  if (!window.XLSX) return toast('A biblioteca de planilha não carregou.');
  const h = hojeD(), ex = [HEAD, ['Gasto', dBR(h), '12:30', 'Restaurante do Zé', 'Alimentação', 35.9, '', '', '', 'Débito', 'Não', '', ''], ['Gasto', dBR(h), '', 'Geladeira', 'Casa e contas', 250, 4, 10, 'Sim', 'Crédito', 'Não', 'Banco do Brasil 2332', ''], ['Gasto', dBR(h), '', 'Aluguel', 'Casa e contas', 1200, '', '', '', 'Boleto', 'Sim', '', ''], ['Entrada', dBR(h), '', 'Salário da empresa', 'Salário', 3200, '', '', '', '', '', '', `${pad(ymNow() % 12)}/${Math.floor((ymNow() - 1) / 12)}`]];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ex), 'Lançamentos');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Coluna', 'O que colocar'], ['Tipo', 'Gasto ou Entrada (vazio = Gasto)'], ['Data', 'Obrigatória. Parcelado: data da COMPRA (1ª parcela)'], ['Valor (R$)', 'Obrigatório. Parcelado: valor de UMA parcela'], ['Parcela atual / Total', 'Só para parcelado'], ['Criar próximas parcelas?', 'Sim = cria as que faltam'], ['Forma de pagamento', PAYS.map(p => p[0]).join(', ')], ['Fixo?', 'Sim = repete todo mês'], ['Cartão', 'Banco e final, ex.: Nubank 1234'], ['Mês de referência', 'Só entradas: mês que o dinheiro paga, ex.: 10/2026'], ['Categorias', cats().map(c => c.n).join(', ')]]), 'Como preencher');
  salvarArquivo('modelo_meus_gastos.xlsx', XLSX.write(wb, {type: 'array', bookType: 'xlsx'}));
}
function lerData(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
  if (v instanceof Date) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/))) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}
function lerValor(v) {
  if (typeof v === 'number') return Math.round(Math.abs(v) * 100) || null;
  let s = String(v ?? '').replace(/R\$|\s|\u00a0|-|−/g, ''); if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s); return isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}
const normPay = s => { const x = norm(s); return !x ? '' : /empr|financ|consig/.test(x) ? 'Empréstimo' : x.includes('cred') ? 'Crédito' : x.includes('deb') ? 'Débito' : x.includes('pix') ? 'Pix' : /dinheiro|especie/.test(x) ? 'Dinheiro' : x.includes('boleto') ? 'Boleto' : ''; };
const normCard = c => { c = String(c || '').trim(); const d = c.match(/(\d{4})\s*$/)?.[1]; if (!c || c.includes('•') || !d) return c; const b = c.slice(0, -4).trim().replace(/final$/i, '').trim(); return b ? `${b} •${d}` : `•${d}`; };
async function importar(file) {
  const res = $('#impRes'); res.textContent = 'Lendo o arquivo…';
  if (!window.XLSX) { res.textContent = 'A biblioteca de planilha não carregou.'; return; }
  if (file.size > 10 * 1024 * 1024) { res.textContent = 'Arquivo grande demais (o limite é 10 MB).'; return; }
  let rows;
  try { const wb = XLSX.read(await file.arrayBuffer(), {type: 'array', cellDates: false}); rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {header: 1, raw: true, defval: ''}); }
  catch { res.textContent = 'Esse arquivo não é uma planilha válida.'; return; }
  let map = null; const novos = [], erros = []; let fixosN = 0;
  rows.forEach((r, i) => {
    const cells = r.map(c => typeof c === 'string' ? c.trim() : c);
    if (cells.every(c => c === '')) return;
    const n0 = norm(cells[0]);
    if (n0 === 'resumo' || n0 === 'entradas') { map = null; return; }
    const ns = cells.map(c => norm(c));
    if (ns.some(c => c.startsWith('data')) && ns.some(c => c.startsWith('valor'))) {
      map = {}; ns.forEach((h, j) => { const k = h.startsWith('tipo') ? 'tipo' : h.startsWith('data') ? 'data' : h.startsWith('hora') ? 'hora' : /^(descri|estabelec|origem)/.test(h) ? 'desc' : h.startsWith('categoria') ? 'cat' : h.startsWith('valor') ? 'valor' : h.startsWith('parcela atual') ? 'atual' : h.startsWith('total de parcelas') ? 'total' : /^(criar|gerar)/.test(h) ? 'criar' : /^(forma|pagamento|meio)/.test(h) ? 'pay' : /^(fixo|recorrente)/.test(h) ? 'fixo' : h.startsWith('cartao') ? 'card' : /^(mes de ref|referen)/.test(h) ? 'ref' : null; if (k && !(k in map)) map[k] = j; });
      return;
    }
    if (!map) return;
    const c = k => map[k] != null ? cells[map[k]] : '';
    const d = lerData(c('data')), v = lerValor(c('valor'));
    if (!d) return erros.push(`Linha ${i + 1}: data inválida`); if (!v) return erros.push(`Linha ${i + 1}: valor inválido`);
    const tipo = norm(c('tipo'));
    if (/^(entrada|receita)/.test(tipo)) { const rm = String(c('ref')).match(/(\d{1,2})\s*\/\s*(\d{4})/); const kraw = norm(c('cat'));
      const k = kraw.startsWith('salar') ? 'Salário' : kraw.startsWith('extra') ? 'Extra' : kraw.startsWith('pix') ? 'Pix recebido' : kraw.startsWith('deposit') ? 'Depósito' : kraw.startsWith('transf') ? 'Transferência' : 'Outros';
      novos.push({t:'e', v, n: String(c('desc') || k), k, d, ref: rm ? +rm[2] * 12 + +rm[1] - 1 : ymOf(d), src:'importado'}); return; }
    const desc = String(c('desc') || c('cat') || 'Gasto'), ct = String(c('cat') || '').trim();
    const categoria = !ct ? categorize(desc) : norm(ct) === 'pendente' ? null : (cats().find(x => norm(x.n) === norm(ct))?.n || ct);
    const base = {t:'g', v, n: desc, c: categoria, d, h: String(c('hora') || ''), pay: normPay(c('pay')), card: normCard(c('card')), src:'importado'};
    let atual = parseInt(c('atual')) || 0, total = parseInt(c('total')) || 0; const bm = String(c('atual')).match(/(\d+)\s*\/\s*(\d+)/); if (bm) { atual = +bm[1]; total = +bm[2]; }
    if (norm(c('fixo')).startsWith('s')) { fixosN++; novos.push({...base, _fixo: true}); return; }
    if (total >= 2 && total <= 48) { atual = Math.min(Math.max(atual, 1), total); const plan = uid();
      if (norm(c('criar')).startsWith('s')) { const pAtual = addMonths(d, atual - 1); for (let k = atual; k <= total; k++) novos.push({...base, d: addMonths(pAtual, k - atual), plan, pn: k, pt: total}); }
      else novos.push({...base, plan, pn: atual, pt: total}); return; }
    novos.push(base);
  });
  if (!map && !novos.length) { res.textContent = 'Não encontrei o cabeçalho (precisa ter as colunas Data e Valor). Baixe o modelo.'; return; }
  if (!novos.length) { res.textContent = 'Nenhuma linha válida. ' + erros.slice(0, 3).join(' · '); return; }
  let removidos = 0;
  if (S.imp === 'rep') { const velhos = [...S.items.values()].filter(x => x.src === 'importado'); const fxIds = new Set(velhos.filter(x => x.t === 'f').map(x => x.id));
    const alvo = velhos.concat(all('g').filter(g => fxIds.has(g.fx) && g.src === 'fixo'));
    for (const x of alvo) { res.textContent = `Removendo importação anterior… ${++removidos}/${alvo.length}`; await del(x.id); } }
  const existe = o => o.t === 'e' ? all('e').some(e => e.v === o.v && e.n === o.n && e.d === o.d) : all('g').some(g => g.v === o.v && g.n === o.n && g.d === o.d);
  let add = 0, rep = 0, i = 0;
  for (const o of novos) {
    res.textContent = `Importando… ${++i}/${novos.length}`;
    if (existe(o)) { rep++; continue; }
    if (o._fixo) { delete o._fixo; let f = all('f').find(x => norm(x.n) === norm(o.n) && x.v === o.v);
      if (!f) { f = {t:'f', id:'f' + uid(), v:o.v, n:o.n, c:o.c, day:+o.d.slice(8), pay:o.pay, card:o.card, on:true, start:o.d, last:ymOf(o.d), src:'importado'}; await put(f.id, f); }
      else if (ymOf(o.d) > (f.last || 0)) await put(f.id, {...f, last: ymOf(o.d)});
      o.fx = f.id; }
    const id = (o.t === 'e' ? 'e' : 'g') + uid(); await put(id, {...o, id}); add++;
  }
  res.textContent = `✓ ${add} registro(s) importado(s)${rep ? `, ${rep} já existia(m)` : ''}${removidos ? `, ${removidos} da importação anterior removido(s)` : ''}${fixosN ? `, ${fixosN} fixo(s)` : ''}.${erros.length ? ` ${erros.length} linha(s) com problema: ${erros.slice(0, 3).join(' · ')}` : ''}`;
  gerarFixos();
}

/* ================================================================ Ajustes */
function vAjustes() {
  const c = cfg();
  return `<div class="top"><h1>Ajustes</h1></div>
  <div class="grid g2">
  <section class="card"><h2>Cores</h2><div class="chips">${PALS.map((p, i) => `<button class="chip" data-pal="${i}" aria-pressed="${(c.pal || 0) === i}"><span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:linear-gradient(135deg,${p[1]},${p[2]});vertical-align:-2px;margin-right:6px"></span>${p[0]}</button>`).join('')}</div></section>
  <section class="card" id="installCard"><h2>App no computador</h2><p class="hint" id="installTxt">Verificando…</p><button class="btn" id="installBtn" hidden>Instalar como app</button></section>
  <section class="card"><h2>Categorias</h2>${cats().map((x, i) => `<div class="row"><span class="ic" style="background:${x.c}22">${x.e}</span><b class="grow">${esc(x.n)}</b>${x.n !== 'Outros' ? `<button class="btn g" data-delcat="${i}" style="min-height:36px;padding:6px 12px">Apagar</button>` : ''}</div>`).join('')}
    <label for="ncN">Nova categoria</label><div style="display:flex;gap:8px"><input type="text" id="ncE" value="🐶" style="width:64px;text-align:center"><input type="text" id="ncN" placeholder="Nome" style="flex:1"><button class="btn" data-act="addCat">Criar</button></div>
    <p class="hint">Ao apagar, os gastos vão para “Outros”.</p></section>
  <section class="card"><h2>Seus dados</h2><p class="hint">Conta: <b>${esc(conta?.email || '')}</b>. Os gastos ficam no seu projeto do Firebase, protegidos pelo seu login, e são os mesmos do app do celular.</p>
    <p><b class="num">${all('g').length}</b> gastos · <b class="num">${all('e').length}</b> entradas · <b class="num">${all('f').length}</b> fixos</p>
    <button class="btn g" id="sairBtn">Sair desta conta</button></section>
  <section class="card"><h2>Segurança</h2>
    <p>${conta?.mfa ? '✓ Verificação em duas etapas ativada' : '⚠️ Verificação em duas etapas desativada'}</p><p>✓ E-mail confirmado</p>
    <p class="hint">${manter() ? 'Você escolheu manter este computador conectado. O app sai sozinho se ficar 7 dias sem uso.' : 'O app sai sozinho depois de 15 minutos parado.'} Ao sair, os gastos guardados neste navegador são apagados; eles continuam na nuvem.</p>
    <button class="btn g" id="trocaBtn">Trocar a senha</button>
    <p class="hint">Enviamos um link para o seu e-mail. A troca desconecta todos os aparelhos.</p></section>
  </div>`;
}

/* ================================================================ Formulários (painel lateral) */
const openPanel = html => { $('#panel').innerHTML = html; $('#drawer').classList.add('open'); setTimeout(() => $('#panel').querySelector('input,select,button')?.focus(), 30); };
const closePanel = () => $('#drawer').classList.remove('open');
const centsFromInput = el => parseInt(el.value.replace(/\D/g, '') || '0', 10);
const payChips = (sel, id) => `<div class="chips" id="${id}">${PAYS.map(([p, e]) => `<button type="button" class="chip" data-pay="${p}" aria-pressed="${sel === p}">${e} ${p}</button>`).join('')}</div>`;
const catSelect = (sel, id) => `<select id="${id}" style="width:100%"><option value="">❓ Sem categoria</option>${cats().map(c => `<option value="${esc(c.n)}" ${sel === c.n ? 'selected' : ''}>${c.e} ${esc(c.n)}</option>`).join('')}</select>`;
const cardList = () => `<datalist id="cardsDL">${[...new Set(all('g').map(g => g.card).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
const nameList = () => { const cnt = {}; all('g').forEach(g => { if (g.src !== 'fixo') cnt[g.n] = (cnt[g.n] || 0) + 1; }); return `<datalist id="namesDL">${Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([n]) => `<option value="${esc(n)}">`).join('')}</datalist>`; };

function formGasto(g, fixoInicial = false) {
  const ed = !!g; g = g || {v: 0, n: '', c: null, d: hojeD(), pay: '', card: ''};
  openPanel(`<form id="fg"><h2>${ed ? 'Editar gasto' : 'Novo gasto'}</h2>
  ${ed && g.pt > 1 ? `<p class="hint">Parcela ${g.pn} de ${g.pt}. A categoria vale para todas as parcelas.</p>` : ''}
  <label for="gV">Valor</label><input id="gV" class="money moneyIn num" type="text" inputmode="numeric" value="${g.v ? money(g.v) : ''}" placeholder="R$ 0,00" autocomplete="off">
  <label for="gN">Descrição</label><input id="gN" type="text" list="namesDL" value="${esc(g.n)}" placeholder="Ex.: mercado, padaria" style="width:100%">${nameList()}
  <label for="gC">Categoria <span id="gCh" class="hint"></span></label>${catSelect(g.c, 'gC')}
  <label for="gD">${ed ? 'Data' : '<span id="gDl">Data</span>'}</label><input id="gD" type="date" value="${g.d}" style="width:100%">
  ${ed ? '' : `<label>Tipo</label><div class="seg" id="gT"><button type="button" data-t="c" aria-pressed="${!fixoInicial}">🛒 Compra</button><button type="button" data-t="f" aria-pressed="${fixoInicial}">🔁 Fixo (todo mês)</button></div>`}
  <label>Como pagou</label>${payChips(g.pay, 'gP')}
  <label for="gK">Cartão (opcional)</label><input id="gK" type="text" list="cardsDL" value="${esc(g.card || '')}" placeholder="Ex.: Nubank 1234" style="width:100%">${cardList()}
  ${ed ? '' : `<div id="gParc" ${fixoInicial ? 'hidden' : ''}><label style="display:flex;align-items:center;gap:8px;color:var(--ink)"><input type="checkbox" id="gPc"> Compra parcelada / empréstimo</label>
    <div id="gPx" hidden><div class="seg" id="gMode"><button type="button" data-m="p" aria-pressed="true">Valor da parcela</button><button type="button" data-m="t" aria-pressed="false">Valor total</button></div>
    <div style="display:flex;gap:10px"><div style="flex:1"><label for="gTot">Parcelas</label><input id="gTot" type="number" min="2" max="48" value="6" style="width:100%"></div><div style="flex:1"><label for="gAt">Última paga</label><input id="gAt" type="number" min="1" max="48" value="1" style="width:100%"></div></div>
    <label style="display:flex;align-items:center;gap:8px;color:var(--ink)"><input type="checkbox" id="gInc" checked> Lançar também as parcelas já pagas</label>
    <p class="hint" id="gRes"></p></div></div>`}
  <p class="hint" id="gErr" style="color:var(--red)"></p>
  <div class="acts"><button class="btn" type="submit">Salvar</button>${ed ? '' : '<button class="btn o" type="button" id="gMais">Salvar e lançar outro</button>'}<button class="btn g" type="button" data-act="fechar">Cancelar</button>${ed && g.src !== 'previsto' ? '<button class="btn r" type="button" id="gDel">Apagar</button>' : ''}</div></form>`);
  const P = $('#panel'); let pay = g.pay || '', catManual = ed, fixo = fixoInicial, mode = 'p';
  const upd = () => { if (ed) return; const pc = $('#gPc').checked; $('#gPx').hidden = !pc; $('#gParc').hidden = fixo; $('#gDl').textContent = fixo ? 'Vencimento (dia que repete)' : pc ? 'Data da 1ª parcela' : 'Data';
    if (pc) { const v = centsFromInput($('#gV')), T = Math.min(48, Math.max(2, +$('#gTot').value || 2)), A = Math.min(T, Math.max(1, +$('#gAt').value || 1)), vp = mode === 't' ? Math.floor(v / T) : v, ini = $('#gInc').checked ? 1 : A, d = $('#gD').value || hojeD();
      $('#gRes').textContent = v ? `Lança as parcelas ${ini} a ${T} de ${money(vp)}, de ${ymLabel(ymOf(addMonths(d, ini - 1)))} até ${ymLabel(ymOf(addMonths(d, T - 1)))}. Total: ${money(mode === 't' ? v : v * T)}.` : ''; } };
  P.querySelector('#gN').addEventListener('input', e => { if (catManual) return; const c = categorize(e.target.value); $('#gC').value = c || ''; $('#gCh').textContent = c ? '· sugerida' : ''; });
  P.querySelector('#gC').addEventListener('change', () => { catManual = true; $('#gCh').textContent = ''; });
  P.querySelector('#gP').addEventListener('click', e => { const b = e.target.closest('[data-pay]'); if (!b) return; pay = pay === b.dataset.pay ? '' : b.dataset.pay; P.querySelectorAll('[data-pay]').forEach(x => x.setAttribute('aria-pressed', x.dataset.pay === pay)); if (pay === 'Empréstimo' && !ed && !fixo) { $('#gPc').checked = true; $('#gTot').value = 12; upd(); } });
  if (!ed) {
    P.querySelector('#gT').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; fixo = b.dataset.t === 'f'; P.querySelectorAll('[data-t]').forEach(x => x.setAttribute('aria-pressed', x === b)); upd(); });
    P.querySelector('#gMode').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; mode = b.dataset.m; P.querySelectorAll('[data-m]').forEach(x => x.setAttribute('aria-pressed', x === b)); upd(); });
    ['gPc','gTot','gAt','gInc','gD','gV'].forEach(id => P.querySelector('#' + id).addEventListener('input', upd));
    upd();
  }
  const salvar = async (continuar) => {
    const v = centsFromInput($('#gV')); if (!v) { $('#gErr').textContent = 'Digite o valor.'; return; }
    const d = $('#gD').value || hojeD(), c = $('#gC').value || null, n = $('#gN').value.trim() || c || 'Gasto', card = normCard($('#gK').value);
    if (ed) {
      if (g.src === 'previsto') { const f = S.items.get(g.fx); if (f) await put(f.id, {...f, v, n, c, pay, card}); }
      else { await put(g.id, {...g, v, n, c, d, pay, card}); if (g.plan && c !== g.c) for (const x of all('g').filter(x => x.plan === g.plan && x.id !== g.id)) await put(x.id, {...x, c}); }
      learn(n, c); closePanel(); toast('Gasto atualizado ✓'); return;
    }
    if (fixo) { const f = {t:'f', id:'f' + uid(), v, n, c, day:+d.slice(8), pay, card, on:true, start:d, last:ymOf(d) - 1, src:'manual'}; await put(f.id, f); await gerarFixos(); }
    else if ($('#gPc').checked) { const T = Math.min(48, Math.max(2, +$('#gTot').value || 2)), A = Math.min(T, Math.max(1, +$('#gAt').value || 1)), vp = mode === 't' ? Math.floor(v / T) : v, extra = mode === 't' ? v - vp * T : 0, ini = $('#gInc').checked ? 1 : A, plan = uid();
      for (let k = ini; k <= T; k++) { const id = 'g' + uid(); await put(id, {t:'g', id, v: vp + (k === 1 ? extra : 0), n, c, d: addMonths(d, k - 1), h:'', pay, card, plan, pn:k, pt:T, src:'manual'}); } }
    else { const id = 'g' + uid(); await put(id, {t:'g', id, v, n, c, d, h:'', pay, card, src:'manual'}); }
    learn(n, c); toast(`Salvo: ${money(v)} ✓`);
    if (continuar) { $('#gV').value = ''; $('#gN').value = ''; $('#gC').value = ''; catManual = false; $('#gV').focus(); upd(); } else closePanel();
  };
  P.querySelector('#fg').addEventListener('submit', e => { e.preventDefault(); salvar(false); });
  P.querySelector('#gMais')?.addEventListener('click', () => salvar(true));
  P.querySelector('#gDel')?.addEventListener('click', () => {
    const acts = P.querySelector('.acts');
    acts.innerHTML = `<span class="hint" style="width:100%">Apagar “${esc(g.n)}”? Não dá para desfazer.</span><button class="btn r" type="button" id="dOne">Apagar ${g.pt > 1 ? 'só esta parcela' : ''}</button>${g.plan ? `<button class="btn r" type="button" id="dAll">Todas as ${g.pt} parcelas</button>` : ''}<button class="btn g" type="button" data-act="fechar">Cancelar</button>`;
    $('#dOne').onclick = async () => { await del(g.id); closePanel(); toast('Apagado'); };
    if (g.plan) $('#dAll').onclick = async () => { for (const x of all('g').filter(x => x.plan === g.plan)) await del(x.id); closePanel(); toast('Compra apagada'); };
  });
}
function formEntrada(e) {
  const ed = !!e; e = e || {v: 0, n: '', k: 'Salário', d: hojeD()};
  const refAnt = ed ? (e.ref || ymOf(e.d)) < ymOf(e.d) : +hojeD().slice(8) <= 10;
  openPanel(`<form id="fe"><h2>${ed ? 'Editar entrada' : 'Nova entrada'}</h2>
  <label for="eV">Valor</label><input id="eV" class="money moneyIn num" type="text" inputmode="numeric" value="${e.v ? money(e.v) : ''}" placeholder="R$ 0,00">
  <label>Tipo</label><div class="chips" id="eK">${TIPOS_E.map(k => `<button type="button" class="chip" data-k="${k}" aria-pressed="${e.k === k}">${k}</button>`).join('')}</div>
  <label for="eN">Descrição</label><input id="eN" type="text" value="${esc(e.n)}" placeholder="Ex.: salário da empresa" style="width:100%">
  <label for="eD">Caiu em</label><input id="eD" type="date" value="${e.d}" style="width:100%">
  <label>Esse dinheiro paga as contas de qual mês?</label><div class="seg" id="eR"><button type="button" data-r="-1" aria-pressed="${refAnt}">Mês anterior</button><button type="button" data-r="0" aria-pressed="${!refAnt}">Mesmo mês</button></div>
  <p class="hint">Ex.: salário que cai em 3 de novembro e paga outubro → “Mês anterior”.</p>
  <div class="acts"><button class="btn" type="submit">Salvar</button><button class="btn g" type="button" data-act="fechar">Cancelar</button>${ed ? '<button class="btn r" type="button" id="eDel">Apagar</button>' : ''}</div></form>`);
  const P = $('#panel'); let k = e.k, off = refAnt ? -1 : 0;
  P.querySelector('#eK').onclick = ev => { const b = ev.target.closest('[data-k]'); if (!b) return; k = b.dataset.k; P.querySelectorAll('[data-k]').forEach(x => x.setAttribute('aria-pressed', x === b)); };
  P.querySelector('#eR').onclick = ev => { const b = ev.target.closest('[data-r]'); if (!b) return; off = +b.dataset.r; P.querySelectorAll('[data-r]').forEach(x => x.setAttribute('aria-pressed', x === b)); };
  P.querySelector('#fe').onsubmit = async ev => { ev.preventDefault(); const v = centsFromInput($('#eV')); if (!v) return toast('Digite o valor');
    const d = $('#eD').value || hojeD(), id = e.id || 'e' + uid(); await put(id, {...e, t:'e', id, v, k, n: $('#eN').value.trim() || k, d, ref: ymOf(d) + off, src: e.src || 'manual'}); closePanel(); toast('Entrada salva ✓'); };
  P.querySelector('#eDel')?.addEventListener('click', async () => { await del(e.id); closePanel(); toast('Entrada apagada'); });
}
function formFixo(f) {
  openPanel(`<form id="ff"><h2>Gasto fixo</h2>
  <label for="fN">Nome</label><input id="fN" type="text" value="${esc(f.n)}" style="width:100%">
  <label for="fV">Valor por mês</label><input id="fV" class="money moneyIn num" type="text" inputmode="numeric" value="${money(f.v)}"><p class="hint">O novo valor vale para os próximos meses.</p>
  <label for="fD">Dia do vencimento</label><input id="fD" type="number" min="1" max="31" value="${f.day}" style="width:120px">
  <label for="fC">Categoria</label>${catSelect(f.c, 'fC')}
  <label>Como paga</label>${payChips(f.pay, 'fP')}
  <label style="display:flex;align-items:center;gap:8px;color:var(--ink)"><input type="checkbox" id="fOn" ${f.on ? 'checked' : ''}> Repetindo todo mês</label>
  <div class="acts"><button class="btn" type="submit">Salvar</button><button class="btn g" type="button" data-act="fechar">Cancelar</button><button class="btn r" type="button" id="fDel">Apagar</button></div></form>`);
  const P = $('#panel'); let pay = f.pay || '';
  P.querySelector('#fP').onclick = e => { const b = e.target.closest('[data-pay]'); if (!b) return; pay = pay === b.dataset.pay ? '' : b.dataset.pay; P.querySelectorAll('[data-pay]').forEach(x => x.setAttribute('aria-pressed', x.dataset.pay === pay)); };
  P.querySelector('#ff').onsubmit = async e => { e.preventDefault(); const on = $('#fOn').checked; const last = on && !f.on ? ymNow() - 1 : f.last;
    await put(f.id, {...f, n: $('#fN').value.trim() || f.n, v: centsFromInput($('#fV')) || f.v, day: Math.min(31, Math.max(1, +$('#fD').value || f.day)), c: $('#fC').value || null, pay, on, last}); await gerarFixos(); closePanel(); toast('Gasto fixo salvo ✓'); };
  P.querySelector('#fDel').onclick = async () => { await del(f.id); closePanel(); toast('Gasto fixo apagado. Os já lançados continuam no histórico.'); };
}

/* ================================================================ Render e eventos */
function render() {
  if (!store) return;
  const p = PALS[cfg().pal || 0] || PALS[0]; document.documentElement.style.setProperty('--p', p[1]); document.documentElement.style.setProperty('--p2', p[2]);
  renderNav();
  if (!S.ready) return;
  const focus = document.activeElement?.id, caret = document.activeElement?.selectionStart;
  if (focus && $('#main').contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && document.activeElement.type !== 'checkbox') return; // não atrapalha quem está digitando
  const V = {painel: vPainel, lanc: vLanc, entradas: vEntradas, fixos: vFixos, rel: vRel, cal: vCal, lim: vLim, planilha: vPlanilha, ajustes: vAjustes};
  $('#main').innerHTML = (V[S.view] || vPainel)();
  const sel = $('#months [aria-pressed=true]'); if (sel) sel.parentElement.scrollLeft = sel.offsetLeft - sel.parentElement.offsetLeft - 160;
  if (S.view === 'ajustes') installUI();
  if (focus && $('#' + focus)) { const el = $('#' + focus); el.focus(); try { el.setSelectionRange(caret, caret); } catch {} }
}

document.addEventListener('click', e => {
  const t = e.target.closest('button,tr'); if (!t) return;
  const d = t.dataset;
  if (d.v) return go(d.v);
  if (d.ym) { S.ym = +d.ym; S.sel = null; S.daySel = null; return render(); }
  if (d.bar != null && d.bar !== '') { if (d.bar.startsWith('d')) { S.daySel = +d.bar.slice(1); } else { S.ym = +d.bar; S.sel = null; if (S.view === 'painel') S.view = 'rel', S.rep = 'mes'; } return render(); }
  if (d.rep) { S.rep = d.rep; S.sel = null; return render(); }
  if (d.rsel != null) { S.sel = S.sel === d.rsel ? null : d.rsel; return render(); }
  if (d.gocat != null) { S.view = 'rel'; S.rep = 'cat'; S.sel = d.gocat || '∅'; return render(); }
  if (d.day) { S.daySel = +d.day; return render(); }
  if (d.edit) { const g = S.items.get(d.edit) || gastosMes(S.ym).find(x => x.id === d.edit); if (g) formGasto(g); return; }
  if (d.ent) { const x = S.items.get(d.ent); if (x) formEntrada(x); return; }
  if (d.fixo) { const x = S.items.get(d.fixo); if (x) formFixo(x); return; }
  if (d.pal) return saveCfg({pal: +d.pal});
  if (d.alert) return saveCfg({alert: +d.alert});
  if (d.imp) { S.imp = d.imp; return render(); }
  if (d.delcat) { const i = +d.delcat, nome = cats()[i].n; const cs = cats().filter((_, j) => j !== i); const lim = {...(cfg().lim || {})}; delete lim[nome];
    saveCfg({cats: cs, lim}); all('g').filter(g => g.c === nome).forEach(g => put(g.id, {...g, c: 'Outros'})); all('f').filter(f => f.c === nome).forEach(f => put(f.id, {...f, c: 'Outros'})); return toast(`“${nome}” apagada`); }
  if (t.id === 'fall') { S.filt.all = !S.filt.all; return render(); }
  const a = d.act; if (!a) return;
  if (a === 'novo') formGasto(null);
  else if (a === 'novoFixo') formGasto(null, true);
  else if (a === 'novaEntrada') formEntrada(null);
  else if (a === 'fechar') closePanel();
  else if (a === 'pendentes') { S.view = 'lanc'; S.filt = {q:'', c:'__p', p:'', k:'', all:true}; render(); }
  else if (a === 'exportar') { const de = $('#exDe').value, ate = $('#exAte').value; if (de && ate) exportar(de <= ate ? de : ate, de <= ate ? ate : de, `gastos_${de}_a_${ate}.xlsx`); }
  else if (a === 'exportarTudo') exportar('0000-01-01', '9999-12-31', `gastos_todos_${hojeD()}.xlsx`);
  else if (a === 'importar') $('#fileIn').click();
  else if (a === 'modelo') modelo();
  else if (a === 'addCat') { const n = $('#ncN').value.trim(); if (!n) return toast('Digite o nome'); if (cats().some(c => norm(c.n) === norm(n))) return toast('Já existe');
    const cores = ['#43A047','#FFB300','#5C6BC0','#EC407A','#26A69A','#8D6E63']; saveCfg({cats: [...cats(), {n, e: $('#ncE').value.trim() || '📦', c: cores[cats().length % cores.length]}]}); toast('Categoria criada ✓'); }
});
$('#drawer').addEventListener('click', e => { if (e.target.id === 'drawer') closePanel(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closePanel();
  if ((e.key === 'n' || e.key === 'N') && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) && !$('#drawer').classList.contains('open') && S.ready) { e.preventDefault(); formGasto(null); }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) && !$('#drawer').classList.contains('open') && ['painel','lanc','entradas','rel','cal'].includes(S.view)) { S.ym += e.key === 'ArrowLeft' ? -1 : 1; S.sel = null; S.daySel = null; render(); }
});
/* Campo de dinheiro: números entram da direita (3 → 0,03 · 333 → 3,33) */
document.addEventListener('input', e => {
  const el = e.target;
  if (el.classList?.contains('moneyIn')) { const c = parseInt(el.value.replace(/\D/g, '').slice(0, 11) || '0', 10); el.value = c ? money(c) : ''; el.setSelectionRange(el.value.length, el.value.length); }
  if (el.id === 'fq') { S.filt.q = el.value; clearTimeout(render.t); render.t = setTimeout(() => { const a = document.activeElement; a?.blur(); render(); $('#fq')?.focus(); const q = $('#fq'); if (q) q.setSelectionRange(q.value.length, q.value.length); }, 250); }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'fc') { S.filt.c = el.value; render(); } if (el.id === 'fp') { S.filt.p = el.value; render(); } if (el.id === 'fk') { S.filt.k = el.value; render(); }
  if (el.dataset?.lim) { const lim = {...(cfg().lim || {})}, v = centsFromInput(el); if (v) lim[el.dataset.lim] = v; else delete lim[el.dataset.lim]; el.blur(); saveCfg({lim}); }
  if (el.id === 'fileIn' && el.files[0]) { const f = el.files[0]; el.value = ''; importar(f); }
});
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (VIEWS.some(x => x && x[0] === v) && v !== S.view) { S.view = v; render(); } });

/* ================================================================ Instalar no computador */
let instalar = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalar = e; if (S.view === 'ajustes') installUI(); });
function installUI() {
  $('#sairBtn').onclick = () => sair();
  $('#trocaBtn').onclick = () => trocarSenha();
  const txt = $('#installTxt'), btn = $('#installBtn'); if (!txt) return;
  if (matchMedia('(display-mode: standalone)').matches) txt.textContent = 'Você já está usando o app instalado no computador.';
  else if (instalar) { txt.textContent = 'Instale para abrir em janela própria, com ícone no menu Iniciar.'; btn.hidden = false; btn.onclick = async () => { await instalar.prompt(); instalar = null; btn.hidden = true; }; }
  else txt.textContent = 'No Chrome ou no Edge, use o ícone de instalar no fim da barra de endereço.';
}

/* ================================================================ Conta */
const FB = /*CONFIG*/{apiKey: 'AIzaSyBxzrTV_uJRLie-o08qlFnVZ6bUxccAiwQ', authDomain: 'meus-gastos-d9d8c.firebaseapp.com', projectId: 'meus-gastos-d9d8c', appId: '1:107694710664:web:2ee92ec296cb4cc12aa43d'}/*FIM*/;
let conta = null, sair = () => {}, trocarSenha = () => {};
/** Exige o código do autenticador. As regras do banco (firestore.rules) exigem o mesmo no servidor. */
const MFA = true;
const LIM_PARADO = 15 * 60e3, LIM_MANTER = 7 * 86400e3;
const guardado = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { return null; } };
const manter = () => guardado('mg_manter') === '1';
const ERROS = {'auth/invalid-credential': 'E-mail ou senha incorretos.', 'auth/wrong-password': 'E-mail ou senha incorretos.', 'auth/user-not-found': 'E-mail ou senha incorretos.', 'auth/email-already-in-use': 'Não foi possível criar a conta. Se ela já existe, clique em Entrar.',
  'auth/weak-password': 'Essa senha é fraca demais.', 'auth/password-does-not-meet-requirements': 'A senha não cumpre as exigências abaixo.', 'auth/invalid-email': 'Esse e-mail não é válido.', 'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos.', 'auth/network-request-failed': 'Sem internet.',
  'auth/admin-restricted-operation': 'Este app não está aceitando contas novas.', 'auth/user-disabled': 'Essa conta foi desativada.', 'auth/invalid-verification-code': 'Código errado. Confira os 6 números e se o relógio do celular está no automático.', 'auth/missing-code': 'Digite os 6 números do código.',
  'auth/code-expired': 'O código venceu. Digite o próximo.', 'auth/totp-challenge-timeout': 'O tempo acabou. Entre de novo.', 'auth/invalid-multi-factor-session': 'O tempo acabou. Entre de novo.', 'auth/requires-recent-login': 'Por segurança, entre de novo.', 'auth/user-token-expired': 'Entre de novo.',
  'auth/operation-not-allowed': 'A verificação em duas etapas ainda não foi ativada no Firebase.'};
/* ================================================================ Início */
const h0 = location.hash.slice(1); if (VIEWS.some(x => x && x[0] === h0)) S.view = h0;
(async () => {
  const F = await import('./firebase.js');
  const app = F.initializeApp(FB);
  const auth = F.initializeAuth(app, {persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence, F.browserSessionPersistence]});
  auth.languageCode = 'pt-BR';
  const EMULADOR = window.EMULADOR && location.hostname === '127.0.0.1';
  if (EMULADOR) F.connectAuthEmulator(auth, 'http://127.0.0.1:9199', {disableWarnings: true});
  let db = null;

  /* ---------- Passos do login ---------- */
  let resolver = null, segredo = null, senhaAtual = '', concluido = null;
  const passo = (id, aviso = '') => {
    for (const f of document.querySelectorAll('#login form')) { f.hidden = f.id !== id; f.querySelector('.erro').textContent = f.id === id ? aviso : ''; }
    $('#login').classList.add('open'); if (id !== 'pMfa') $('#' + id).querySelector('input:not([type=checkbox]):not([hidden])')?.focus();
  };
  const tentar = async (id, msg, f) => {
    const form = $('#' + id), erro = form.querySelector('.erro'), bs = form.querySelectorAll('button');
    erro.textContent = msg; for (const b of bs) b.disabled = true;
    try { const r = await f(); if (!form.hidden) erro.textContent = r || ''; }
    catch (e) {
      const t = ERROS[e.code] || (e.code ? `Não deu certo (${e.code}).` : e.message);
      if (['auth/totp-challenge-timeout', 'auth/invalid-multi-factor-session', 'auth/requires-recent-login', 'auth/user-token-expired'].includes(e.code)) await cancelar(t); else erro.textContent = t;
    }
    for (const b of bs) b.disabled = false;
  };
  const limparCampos = () => { for (const i of document.querySelectorAll('#login input[type=password], #login .cod')) i.value = ''; $('#mQ').textContent = ''; $('#mK').textContent = ''; $('#mG').checked = false; resolver = segredo = null; senhaAtual = ''; };
  const cancelar = async (aviso = '') => { limparCampos(); if (auth.currentUser) await F.signOut(auth); passo('pEntrar', aviso); };
  const codigo = el => { const c = el.value.replace(/\D/g, ''); if (c.length !== 6) throw new Error('Digite os 6 números do código.'); return c; };

  async function entrar(email, senha) {
    await F.setPersistence(auth, manter() ? F.indexedDBLocalPersistence : F.browserSessionPersistence);
    senhaAtual = senha;
    try { await avancar((await F.signInWithEmailAndPassword(auth, email, senha)).user); }
    catch (e) {
      if (e.code !== 'auth/multi-factor-auth-required') throw e;
      resolver = F.getMultiFactorResolver(auth, e); $('#cC').value = ''; passo('pCodigo');
    }
  }
  /** Leva a conta até o próximo requisito que falta; quando não falta nenhum, abre o app. */
  async function avancar(u) {
    if (senhaAtual) {
      const falta = RegrasLogin.senha(senhaAtual, u.email) || (await RegrasLogin.vazada(senhaAtual) ? 'Sua senha atual apareceu em vazamentos de outros sites.' : '');
      if (falta) { $('#nE').value = u.email; $('#nMot').textContent = 'Sua senha atual não é segura. ' + falta; return passo('pSenha'); }
    }
    if (!u.emailVerified) { await F.sendEmailVerification(u); $('#eE').textContent = u.email; return passo('pEmail'); }
    const mf = F.multiFactor(u);
    if (MFA && !mf.enrolledFactors.length) {
      segredo = await F.TotpMultiFactorGenerator.generateSecret(await mf.getSession());
      const q = F.qrcode(0, 'M'); q.addData(segredo.generateQrCodeUrl(u.email, 'Meus Gastos')); q.make();
      $('#mQ').innerHTML = q.createSvgTag({cellSize: 4, margin: 0, scalable: true}); $('#mK').textContent = segredo.secretKey.replace(/(.{4})(?=.)/g, '$1 ');
      return passo('pMfa');
    }
    if (MFA && !(await u.getIdTokenResult()).signInSecondFactor) {
      // A conta tem o segundo fator, mas esta entrada foi só com a senha: pede o código.
      const s = senhaAtual; await F.signOut(auth); if (s) { await entrar(u.email, s); return; }
      return passo('pEntrar', 'Entre de novo para confirmar o código.');
    }
    abrir(u);
  }
  function abrir(u) {
    limparCampos(); marcarUso(true); guardado('mg_2f', u.uid);
    conta = {uid: u.uid, email: u.email, mfa: F.multiFactor(u).enrolledFactors.length > 0}; S.items.clear(); S.ready = false;
    // Computador compartilhado: os gastos ficam só na memória, sem cópia no disco.
    db = F.initializeFirestore(app, {localCache: manter() ? F.persistentLocalCache({tabManager: F.persistentMultipleTabManager()}) : F.memoryLocalCache()});
    if (EMULADOR) F.connectFirestoreEmulator(db, '127.0.0.1', 8085);
    $('#login').classList.remove('open');
    store = nuvemStore(F, db, u.uid); setSync('Carregando…'); renderNav(); store.sub();
  }
  $('#lM').checked = manter();
  $('#pEntrar').onsubmit = ev => { ev.preventDefault(); tentar('pEntrar', 'Entrando…', async () => {
    const e = $('#lE').value.trim(), s = $('#lS').value; if (!e || !s) return 'Preencha o e-mail e a senha.';
    guardado('mg_manter', $('#lM').checked ? '1' : null); await entrar(e, s); }); };
  $('#lNew').onclick = () => tentar('pEntrar', 'Criando a conta…', async () => {
    const e = $('#lE').value.trim(), s = $('#lS').value, falta = RegrasLogin.email(e) || RegrasLogin.senha(s, e); if (falta) return falta;
    if (await RegrasLogin.vazada(s)) return 'Essa senha já apareceu em vazamentos de outros sites. Escolha outra.';
    guardado('mg_manter', $('#lM').checked ? '1' : null); await F.setPersistence(auth, manter() ? F.indexedDBLocalPersistence : F.browserSessionPersistence);
    const {user} = await F.createUserWithEmailAndPassword(auth, e, s); senhaAtual = s; await avancar(user); });
  $('#lRec').onclick = () => tentar('pEntrar', 'Enviando…', async () => { const e = $('#lE').value.trim(); if (!e) return 'Digite o e-mail primeiro.'; await F.sendPasswordResetEmail(auth, e); return 'Se existir uma conta com esse e-mail, enviamos um link para criar outra senha.'; });
  $('#pCodigo').onsubmit = ev => { ev.preventDefault(); tentar('pCodigo', 'Conferindo…', async () => {
    const c = codigo($('#cC')), h = resolver.hints.find(x => x.factorId === 'totp'); $('#cC').value = '';
    const {user} = await resolver.resolveSignIn(F.TotpMultiFactorGenerator.assertionForSignIn(h.uid, c)); await avancar(user); }); };
  $('#pSenha').onsubmit = ev => { ev.preventDefault(); tentar('pSenha', 'Salvando…', async () => {
    const u = auth.currentUser, s = $('#nS').value; if (s !== $('#nR').value) return 'As duas senhas estão diferentes.';
    const falta = RegrasLogin.senha(s, u.email); if (falta) return falta;
    if (await RegrasLogin.vazada(s)) return 'Essa senha já apareceu em vazamentos de outros sites. Escolha outra.';
    await F.updatePassword(u, s); senhaAtual = s; await avancar(auth.currentUser); }); };
  $('#pEmail').onsubmit = ev => { ev.preventDefault(); tentar('pEmail', 'Conferindo…', async () => {
    await auth.currentUser.reload(); if (!auth.currentUser.emailVerified) return 'Ainda não recebemos a confirmação. Abra o link do e-mail e tente de novo.';
    await auth.currentUser.getIdToken(true); await avancar(auth.currentUser); }); };
  $('#eNovo').onclick = () => tentar('pEmail', 'Enviando…', async () => { await F.sendEmailVerification(auth.currentUser); return 'Enviado.'; });
  $('#pMfa').onsubmit = ev => { ev.preventDefault(); tentar('pMfa', 'Ativando…', async () => {
    if (!$('#mG').checked) return 'Guarde a chave de reserva e marque a caixa antes de continuar.';
    const u = auth.currentUser; await F.multiFactor(u).enroll(F.TotpMultiFactorGenerator.assertionForEnrollment(segredo, codigo($('#mC'))), 'Autenticador'); await avancar(auth.currentUser); }); };
  for (const b of document.querySelectorAll('[data-sair]')) b.onclick = () => cancelar();
  trocarSenha = async () => { try { await F.sendPasswordResetEmail(auth, conta.email); toast('Enviamos o link para o seu e-mail.'); } catch (e) { toast(ERROS[e.code] || 'Não foi possível enviar.'); } };

  /* ---------- Sair e tempo parado ---------- */
  /** Apaga a cópia dos gastos que fica no navegador. */
  const apagarCopia = async () => { try { for (const b of await indexedDB.databases()) if (b.name?.startsWith('firestore/')) indexedDB.deleteDatabase(b.name); } catch (e) { console.error(e); } };
  sair = async (sozinho = false) => {
    if (concluido) return;
    const enviado = await Promise.race([F.waitForPendingWrites(db).then(() => true, () => true), sleep(4000).then(() => false)]);
    if (!enviado) { if (!sozinho) toast('Há gastos ainda não enviados. Conecte a internet antes de sair.'); return; }
    concluido = true; store?.parar();
    if (sozinho) try { sessionStorage.setItem('mg_aviso', 'Você ficou um tempo sem usar o app. Entre de novo.'); } catch {}
    await F.signOut(auth); await F.terminate(db); await apagarCopia(); guardado('mg_uso', null); guardado('mg_2f', null); location.reload();
  };
  let ultimoUso = 0;
  function marcarUso(ja = false) { const t = Date.now(); if (ja || t - ultimoUso > 15e3) { ultimoUso = t; guardado('mg_uso', String(t)); } }
  const venceu = () => Date.now() - (+guardado('mg_uso') || ultimoUso) > (manter() ? LIM_MANTER : LIM_PARADO);
  // Confere antes de contar o toque como uso: voltar depois do prazo não reabre os gastos.
  const conferir = () => { if (!conta) return false; if (venceu()) { sair(true); return false; } return true; };
  for (const ev of ['pointerdown', 'keydown', 'scroll']) window.addEventListener(ev, () => { if (conferir()) marcarUso(); }, {capture: true, passive: true});
  document.addEventListener('visibilitychange', conferir); setInterval(conferir, 30e3);

  /* ---------- Abrir ---------- */
  await auth.authStateReady();
  const u = auth.currentUser, aviso = (() => { try { const a = sessionStorage.getItem('mg_aviso'); sessionStorage.removeItem('mg_aviso'); return a || ''; } catch { return ''; } })();
  // Fechar o login em outra aba fecha nesta também.
  F.onAuthStateChanged(auth, x => { if (conta && x?.uid !== conta.uid && !concluido) { concluido = true; location.reload(); } });
  if (!u) { passo('pEntrar', aviso); return; }
  // Sem internet não dá para renovar a entrada: vale se esta mesma conta já abriu o app aqui com o código.
  const comCodigo = async () => { try { return !!(await u.getIdTokenResult()).signInSecondFactor; } catch (e) { if (e.code !== 'auth/network-request-failed') return false; return guardado('mg_2f') === u.uid; } };
  const completo = u.emailVerified && (!MFA || await comCodigo());
  if (!completo) await cancelar('Reforçamos a segurança. Entre de novo para ativar a verificação em duas etapas.');
  else if (venceu()) { await F.signOut(auth); await apagarCopia(); passo('pEntrar', 'Você ficou um tempo sem usar o app. Entre de novo.'); }
  else abrir(u);
})().catch(e => { console.error(e); setSync('Não foi possível abrir o app. Recarregue a página.'); });
if ('serviceWorker' in navigator && !window.EMULADOR) navigator.serviceWorker.register('sw.js');
}
