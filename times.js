/* Etapa 2: times, sugestões, voz, cadastro e consulta. Não altera cálculos. */
(() => {
'use strict';
const App = window.SportfyApp, el = (id) => document.getElementById(id);
// "Nome|apelido|apelido"; times separados por ";". Para atualizar, edite a liga.
const LIGAS = {
'Portugal — Primeira Liga':'FC Porto|porto;Benfica;Sporting CP|sporting;SC Braga|braga;Vitória de Guimarães|guimarães;Famalicão;Gil Vicente;Moreirense;Estoril;Casa Pia;Rio Ave;Santa Clara;Nacional;Arouca;Estrela da Amadora;Alverca;Marítimo;Académico de Viseu',
'Inglaterra — Premier League':'Arsenal;Aston Villa;Bournemouth;Brentford;Brighton;Chelsea;Coventry City;Crystal Palace;Everton;Fulham;Hull City;Ipswich Town;Leeds United;Liverpool;Manchester City|city;Manchester United|united;Newcastle;Nottingham Forest;Sunderland;Tottenham',
'Inglaterra — Championship':'Birmingham;Blackburn;Bolton;Bristol City;Burnley;Cardiff;Charlton;Derby County;Lincoln City;Middlesbrough;Millwall;Norwich;Portsmouth;Preston;QPR;Sheffield United;Southampton;Stoke City;Swansea;Watford;West Bromwich;West Ham;Wolverhampton|wolves;Wrexham',
'Espanha — La Liga':'Real Madrid;Barcelona;Atlético de Madrid;Athletic Bilbao;Real Sociedad;Real Betis|betis;Villarreal;Valencia;Sevilla|sevilha;Celta de Vigo;Osasuna;Getafe;Rayo Vallecano;Espanyol;Alavés;Elche;Levante;Racing Santander;Deportivo La Coruña;Málaga',
'Alemanha — Bundesliga':'Bayern de Munique|bayern;Borussia Dortmund|dortmund;Bayer Leverkusen|leverkusen;RB Leipzig|leipzig;Eintracht Frankfurt;Stuttgart;Freiburg;Hoffenheim;Mainz;Augsburg;Werder Bremen;Borussia Mönchengladbach;Union Berlin;Köln|colônia;Hamburgo;Schalke 04;Elversberg;Paderborn',
'Itália — Serie A':'Inter de Milão|inter;Milan;Juventus;Napoli;Roma;Lazio;Atalanta;Fiorentina;Bologna;Torino;Udinese;Genoa;Cagliari;Parma;Como;Lecce;Sassuolo;Venezia;Frosinone;Monza',
'França — Ligue 1':'Paris Saint-Germain|psg;Olympique de Marseille|marselha;Lyon;Monaco;Lille;Nice;Lens;Rennes;Strasbourg;Toulouse;Brest;Auxerre;Angers;Le Havre;Lorient;Paris FC;Troyes;Le Mans',
'Brasil — Série A':'Athletico-PR;Atlético-MG|galo;Bahia;Botafogo;Bragantino;Chapecoense;Corinthians;Coritiba;Cruzeiro;Flamengo;Fluminense;Grêmio;Internacional;Mirassol;Palmeiras;Remo;Santos;São Paulo;Vasco;Vitória',
'Brasil — Série B':'América-MG;Athletic Club-MG;Atlético-GO;Avaí;Botafogo-SP;Ceará;CRB;Criciúma;Cuiabá;Fortaleza;Goiás;Juventude;Londrina;Náutico;Novorizontino;Operário-PR;Ponte Preta;São Bernardo;Sport Recife;Vila Nova',
'Holanda — Eredivisie':'Ajax;PSV;Feyenoord;AZ Alkmaar;Twente;Utrecht;Heerenveen;Groningen;Sparta Rotterdam;NEC Nijmegen;Go Ahead Eagles;Fortuna Sittard;PEC Zwolle;Excelsior;Telstar;ADO Den Haag;Cambuur;Willem II',
'Turquia — Super Lig':'Galatasaray;Fenerbahçe;Beşiktaş;Trabzonspor;Başakşehir;Samsunspor;Göztepe;Kasımpaşa;Konyaspor;Alanyaspor;Antalyaspor;Gaziantep;Rizespor;Eyüpspor;Kocaelispor;Gençlerbirliği;Erzurumspor;Amedspor;Çorum',
'Arábia Saudita — Pro League':'Al-Hilal;Al-Nassr;Al-Ittihad;Al-Ahli;Al-Qadsiah;Al-Shabab;Al-Ettifaq;Al-Taawoun;Al-Fateh;Al-Fayha;Al-Khaleej;Al-Kholood;Al-Hazem;Neom;Damac;Abha;Al-Faisaly;Al-Diriyah',
'Outros':'Portimonense'
};
const chave = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, ' ').replace(/\b(fc|sc|cf)\b/g, '').replace(/\s+/g, ' ').trim();
const limpo = (s) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 40);
const BASE = Object.entries(LIGAS).flatMap(([l, t]) => t.split(';').map((x) => {
  const [n, ...a] = x.split('|'); return { n, l, a }; }));

function catalogo(estado = App.obterEstado()) {
  const lista = BASE.map((t) => ({ ...t, a: [...t.a] }));
  (estado.times?.extras || []).forEach((x) => {
    const t = lista.find((y) => chave(y.n) === chave(x.de || x.n));
    if (t) { if (t.n !== x.n) t.a.push(t.n); t.n = x.n; t.l = x.l; }
    else lista.push({ n: x.n, l: x.l, a: x.de ? [x.de] : [] });
  });
  return lista;
}
const achar = (texto, lista) => { const k = chave(texto);
  return k ? lista.find((t) => chave(t.n) === k) || lista.find((t) => t.a.some((a) => chave(a) === k)) : null; };

const operacoes = (e = App.obterEstado()) => [...e.ciclosEncerrados, e.cicloAtual]
  .flatMap((c) => c.entradas.map((o) => ({ ...o, c })));
function usos() {
  const m = new Map();
  operacoes().sort((a, b) => a.confirmadaEm.localeCompare(b.confirmadaEm)).forEach((o, i) =>
    [o.mandante, o.visitante].filter(Boolean).forEach((n) => m.set(n, { q: (m.get(n)?.q || 0) + 1, i })));
  return m;
}
function sugerir(texto) {
  const k = chave(texto), u = usos(), lista = catalogo();
  if (!k) return lista.filter((t) => u.has(t.n)).sort((a, b) => u.get(b.n).i - u.get(a.n).i).slice(0, 5);
  const nota = (t) => Math.min(...[t.n, ...t.a].map(chave).map((c) =>
    c.startsWith(k) ? 0 : (' ' + c).includes(' ' + k) ? 1 : c.includes(k) ? 2 : 9));
  return lista.filter((t) => nota(t) < 9)
    .sort((a, b) => nota(a) - nota(b) || (u.get(b.n)?.q || 0) - (u.get(a.n)?.q || 0) || a.n.localeCompare(b.n)).slice(0, 6);
}

/* ----- Campos da operação ----- */
const campos = [el('mandante'), el('visitante')];
function aplicar(alvo, estado) {
  const lista = catalogo(estado);
  const [m, v] = campos.map((c) => {
    const nome = limpo(c.value); if (!nome) return null;
    let t = achar(nome, lista);
    if (!t) { // cadastro manual
      t = { n: nome, l: 'Outros', a: [] }; lista.push(t);
      estado.times = { extras: [...(estado.times?.extras || []), { n: nome, l: 'Outros' }] };
    }
    return t;
  });
  delete alvo.mandante; delete alvo.visitante; delete alvo.campeonato;
  if (m) alvo.mandante = m.n;
  if (v) alvo.visitante = v.n;
  if (m || v) alvo.campeonato = m && v && m.l === v.l && m.l !== 'Outros' ? m.l : 'Outra / internacional';
}
const nomesAtuais = () => { const l = catalogo(); return campos.map((c) => achar(c.value, l)?.n || limpo(c.value)); };

campos.forEach((campo) => {
  const caixa = el('sug-' + campo.id);
  const fechar = () => { caixa.hidden = true; };
  const gravar = () => { if (App.obterEstado().pendente) App.atualizar((e) => aplicar(e.pendente, e)); };
  function mostrar() {
    const itens = sugerir(campo.value).map((t) => [t.n, t.n]);
    const nome = limpo(campo.value);
    if (nome.length > 2 && !achar(nome, catalogo())) itens.push([`+ Cadastrar “${nome}”`, nome, true]);
    caixa.replaceChildren(...itens.map(([rotulo, valor, novo]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = rotulo;
      b.addEventListener('pointerdown', (ev) => ev.preventDefault());
      b.addEventListener('click', () => {
        campo.value = valor; fechar();
        if (novo) App.atualizar((e) => { e.times = { extras: [...(e.times?.extras || []), { n: valor, l: 'Outros' }] }; });
        gravar();
      });
      return b;
    }));
    caixa.hidden = !itens.length;
  }
  campo.addEventListener('input', mostrar);
  campo.addEventListener('focus', () => { if (!campo.value) mostrar(); });
  campo.addEventListener('blur', () => setTimeout(fechar, 150));
  campo.addEventListener('change', gravar);
  campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); campo.blur(); } });
});

let tinhaPendente = false;
function sincronizar() {
  const p = App.obterEstado().pendente;
  if (p) { campos[0].value = p.mandante || ''; campos[1].value = p.visitante || ''; }
  else if (tinhaPendente) campos.forEach((c) => { c.value = ''; });
  if (!p) el('voz-info').textContent = tinhaPendente ? '' : el('voz-info').textContent;
  tinhaPendente = Boolean(p);
}

/* ----- Voz: preenche somente os dois nomes ----- */
function interpretar(frase) {
  const partes = frase.split(/\s+(?:contra|versus|vs\.?|x|×)\s+/i);
  if (partes.length !== 2) return null;
  const lista = catalogo();
  return partes.map((p) => {
    const nome = limpo(p.replace(/[.!?]+$/, ''));
    const exato = achar(nome, lista); if (exato) return { nome: exato.n, ok: true };
    const s = sugerir(nome);
    return s.length === 1 ? { nome: s[0].n, ok: true } : { nome, ok: false };
  });
}
const Fala = window.SpeechRecognition || window.webkitSpeechRecognition;
let ouvindo = null;
el('btn-voz').addEventListener('click', () => {
  const info = (t) => { el('voz-info').textContent = t; };
  if (ouvindo) return ouvindo.abort();
  if (!Fala) return info('Este navegador não tem reconhecimento de voz. Digite os nomes.');
  const r = new Fala(); r.lang = 'pt-BR'; r.maxAlternatives = 5; r.interimResults = false;
  let prazo;
  r.onresult = (ev) => {
    const opcoes = [...ev.results[0]].map((a) => a.transcript);
    const lidas = opcoes.map(interpretar).filter(Boolean);
    const melhor = lidas.sort((a, b) => b.filter((x) => x.ok).length - a.filter((x) => x.ok).length)[0];
    if (!melhor) return info(`Ouvi “${opcoes[0]}”. Fale “time contra time” ou digite.`);
    melhor.forEach((x, i) => { campos[i].value = x.nome; });
    info(`Reconhecido: ${melhor[0].nome} × ${melhor[1].nome}. ` + (melhor.every((x) => x.ok)
      ? 'Confira ou corrija antes de confirmar.' : 'Há nome fora da lista: toque no campo e corrija.'));
    if (App.obterEstado().pendente) {
      App.pedirConfirmacao('Usar estes times?', [['Mandante', melhor[0].nome], ['Visitante', melhor[1].nome]],
        () => App.atualizar((e) => aplicar(e.pendente, e)));
    }
  };
  r.onerror = (ev) => info({ 'not-allowed': 'Microfone bloqueado. Libere em Chrome → permissões do site.',
    'service-not-allowed': 'O serviço de voz está desativado neste aparelho.', network: 'A voz precisa de internet. Digite os nomes.',
    'no-speech': 'Não ouvi nada. Tente de novo.', 'audio-capture': 'Nenhum microfone encontrado.' }[ev.error] || 'Voz indisponível. Digite os nomes.');
  r.onend = () => { clearTimeout(prazo); ouvindo = null; el('btn-voz').textContent = '🎤 FALAR OS TIMES'; };
  try {
    r.start(); ouvindo = r; prazo = setTimeout(() => r.abort(), 10000);
    el('btn-voz').textContent = '■ PARAR'; info('Ouvindo… ex.: “Porto contra Benfica”.');
  } catch (_) { info('Não foi possível iniciar o microfone. Digite os nomes.'); }
});

/* ----- Corrigir nomes cadastrados ----- */
const ligas = () => Object.keys(LIGAS);
el('ed-liga').replaceChildren(...ligas().map((l) => new Option(l)));
el('btn-times').addEventListener('click', () => {
  el('ed-time').replaceChildren(...catalogo().map((t) => t.n).sort((a, b) => a.localeCompare(b)).map((n) => new Option(n)));
  el('ed-time').dispatchEvent(new Event('change'));
  el('editor').showModal();
});
el('ed-time').addEventListener('change', () => {
  const t = achar(el('ed-time').value, catalogo());
  el('ed-nome').value = t.n; el('ed-liga').value = t.l; el('ed-erro').textContent = '';
});
el('ed-fechar').addEventListener('click', () => el('editor').close());
el('ed-salvar').addEventListener('click', () => {
  const antigo = el('ed-time').value, novo = limpo(el('ed-nome').value), liga = el('ed-liga').value;
  if (!chave(novo)) { el('ed-erro').textContent = 'Informe o nome.'; return; }
  const outro = achar(novo, catalogo()), junta = outro && outro.n !== antigo;
  const salvar = () => App.atualizar((e) => {
    const extras = e.times?.extras || [];
    const x = extras.find((y) => y.n === antigo);
    const base = BASE.find((t) => t.n === (x?.de || antigo));
    const resto = extras.filter((y) => y !== x);
    if (!junta) resto.push({ n: novo, l: liga, ...(base || antigo !== novo ? { de: base?.n || antigo } : {}) });
    e.times = { extras: resto };
    const nome = junta ? outro.n : novo;
    [...e.ciclosEncerrados, e.cicloAtual].flatMap((c) => c.entradas).concat(e.pendente || []).forEach((o) => {
      if (o.mandante !== antigo && o.visitante !== antigo) return;
      if (o.mandante === antigo) o.mandante = nome;
      if (o.visitante === antigo) o.visitante = nome;
      const l = catalogo(e), m = achar(o.mandante, l), v = achar(o.visitante, l);
      o.campeonato = m && v && m.l === v.l && m.l !== 'Outros' ? m.l : 'Outra / internacional';
    });
  });
  el('editor').close();
  if (junta) App.pedirConfirmacao('Juntar times iguais?', [['De', antigo], ['Para', outro.n]], salvar); else salvar();
});

/* ----- Consulta de operações ----- */
const sinal = (v) => (v > 0 ? '+' : v < 0 ? '-' : '') + App.formatarMoeda(Math.abs(v));
const dia = (iso) => new Date(iso).toLocaleDateString('en-CA');
const no = (tag, texto = '') => { const n = document.createElement(tag); n.textContent = texto; return n; };
function tabela(titulo, ops, grupos) {
  const m = new Map();
  ops.forEach((o) => grupos(o).filter(Boolean).forEach((g) => m.set(g, [...(m.get(g) || []), o])));
  const t = no('table');
  [[titulo, 'G / R', 'Resultado'], ...[...m].sort((a, b) => b[1].length - a[1].length).map(([g, l]) => {
    const green = l.filter((o) => o.resultado === 'GREEN').length;
    return [g, `${green} / ${l.length - green}`, sinal(l.reduce((s, o) => s + o.valor, 0))];
  })].forEach((linha, i) => { const tr = no('tr'); tr.append(...linha.map((x) => no(i ? 'td' : 'th', x))); t.append(tr); });
  return t;
}
const f = (id) => el('f-' + id).value;
function opcoes(id, valores, rotulo = (x) => x) {
  const s = el('f-' + id), atual = s.value;
  s.replaceChildren(new Option(s.dataset.todos, ''), ...[...new Set(valores.filter(Boolean))].sort().map((v) => new Option(rotulo(v), v)));
  s.value = atual; if (s.selectedIndex < 0) s.value = '';
}
function consultar() {
  if (!el('consulta').open) return;
  const todas = operacoes();
  opcoes('mes', todas.map((o) => App.chaveMes(o.c)), (m) => m.split('-').reverse().join('/'));
  const times = todas.flatMap((o) => [o.mandante, o.visitante]);
  ['time', 'mandante', 'visitante'].forEach((id) => opcoes(id, times));
  opcoes('liga', todas.map((o) => o.campeonato));
  opcoes('estrategia', todas.map((o) => o.estrategia));
  const ops = todas.filter((o) => (!f('mes') || App.chaveMes(o.c) === f('mes'))
    && (!f('de') || dia(o.confirmadaEm) >= f('de')) && (!f('ate') || dia(o.confirmadaEm) <= f('ate'))
    && (!f('time') || [o.mandante, o.visitante].includes(f('time')))
    && (!f('mandante') || o.mandante === f('mandante')) && (!f('visitante') || o.visitante === f('visitante'))
    && (!f('liga') || o.campeonato === f('liga')) && (!f('estrategia') || o.estrategia === f('estrategia'))
    && (!f('res') || o.resultado === f('res')));
  const green = ops.filter((o) => o.resultado === 'GREEN').length;
  const ciclo = (o) => `A${o.c.alavancagem} · C${App.numeroNaAlavancagem(o.c)}${o.c.encerradoEm ? '' : ' (parcial)'}`;
  const resumo = no('p', `${ops.length} operações · ${green} GREEN · ${ops.length - green} RED · ${sinal(ops.reduce((s, o) => s + o.valor, 0))}`);
  const lista = ops.slice().reverse().map((o) => no('p',
    `${new Date(o.confirmadaEm).toLocaleDateString('pt-BR')} · ${ciclo(o)} · ${o.mandante || '?'} × ${o.visitante || '?'} · ${o.estrategia || 'Sem estratégia'} @ ${App.formatarOdd(o.odd)} · ${o.resultado} ${sinal(o.valor)}`));
  el('consulta-saida').replaceChildren(resumo, ...(ops.length ? [
    tabela('Estratégia', ops, (o) => [o.estrategia || 'Sem estratégia']),
    tabela('Campeonato', ops, (o) => [o.campeonato]),
    tabela('Time', ops, (o) => [o.mandante, o.visitante]),
    tabela('Alavancagem · Ciclo', ops, (o) => [ciclo(o)]), ...lista] : []));
}
el('consulta').addEventListener('toggle', consultar);
el('consulta').addEventListener('change', consultar);
document.addEventListener('sportfy:atualizado', () => { sincronizar(); consultar(); });
window.addEventListener('storage', () => { sincronizar(); consultar(); });

window.SportfyTimes = { aplicar, nomesAtuais, interpretar, sugerir };
sincronizar();
})();
