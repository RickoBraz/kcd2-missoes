import { STATUS, HISTORIA_CONCLUIDA, calcularStatus, principalAtual, perdidasAoConcluir, perdidasAoIniciar, iniciamSozinhas, trofeusGarantidos, lerBackup } from './logica.js';

const CHAVE = 'kcd2-missoes:progresso';
const MARCACOES_ATE_LEMBRETE = 15;
const LIMITE_AGORA = 8;

const $ = (sel) => document.querySelector(sel);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

let missoes = [];
let trofeus = [];
let porNumero = new Map();
let status = new Map();
let avisoTimer;
let avisoVisivel = false;
let ultimoAvanco = -Infinity;
let aberto = null; // { tipo: 'missao' | 'trofeu', n, revelado }
let origem = null; // de onde a folha foi aberta, para devolver o foco

const filtroMissoes = { busca: '', status: '', tipo: '', regiao: '', aviso: '' };
const filtroTrofeus = { situacao: 'pendentes', conteudo: 'Jogo base' };

/* ---------- Progresso salvo no aparelho ---------- */

const estado = carregar();

function carregar() {
  let salvo = {};
  try {
    salvo = JSON.parse(localStorage.getItem(CHAVE)) ?? {};
  } catch { /* sem dados ou dados ilegíveis: começa vazio */ }
  return {
    missoes: new Set(salvo.missoes), // concluídas
    iniciadas: new Set(salvo.iniciadas),
    trofeus: new Set(salvo.trofeus),
    semBackup: salvo.semBackup ?? 0,
    lembrarEm: salvo.lembrarEm ?? MARCACOES_ATE_LEMBRETE,
    ultimoBackup: salvo.ultimoBackup ?? null,
    ocultarSpoilers: salvo.ocultarSpoilers ?? false,
    autoAplicado: salvo.autoAplicado ?? false,
    inicioAplicado: salvo.inicioAplicado ?? false,
  };
}

function salvar() {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({
      ...estado, missoes: [...estado.missoes], iniciadas: [...estado.iniciadas], trofeus: [...estado.trofeus],
    }));
    return true;
  } catch {
    avisar('Não foi possível salvar neste navegador. Verifique se ele está em modo anônimo.');
    return false;
  }
}

/* ---------- Peças de tela ---------- */

const escondida = (m) => estado.ocultarSpoilers && status.get(m.n) === 'bloqueada' && !estado.iniciadas.has(m.n);
const nomeMissao = (m) => (escondida(m) ? `Missão #${m.n}` : m.pt);
const pendentesDa = (n) => trofeus.filter((t) => t.missao === n && !estado.trofeus.has(t.n));
const PROGRESSO = { pendente: 'Pendente', iniciada: 'Iniciada', concluida: 'Concluída' };
const ARIA = { pendente: 'false', iniciada: 'mixed', concluida: 'true' };
const progressoDe = (n) => (estado.missoes.has(n) ? 'concluida' : estado.iniciadas.has(n) ? 'iniciada' : 'pendente');
const RISCO = ['Muito perdível', 'Perdível'];
const risco = (m) => (RISCO.includes(m.aviso) ? RISCO.indexOf(m.aviso) : RISCO.length);
const porRisco = (a, b) => risco(a) - risco(b);
const contar = (k) => `${k} ${k === 1 ? 'missão' : 'missões'}`;

const prioridade = (m) => m.prioridade?.replace(/^\S+\s/, '');

const marca = (tipo, n, marcado, nome) =>
  `<button class="marca" role="checkbox" aria-checked="${marcado}" aria-label="${esc(nome)}" data-acao="marcar-${tipo}" data-n="${n}"></button>`;

const controleProgresso = (n) => `<div class="etapas" role="group" aria-label="Progresso da missão">${
  Object.entries(PROGRESSO).map(([k, r]) =>
    `<button data-acao="definir" data-n="${n}" data-valor="${k}" aria-pressed="${progressoDe(n) === k}">${r}</button>`).join('')}</div>`;

function itemMissao(m) {
  const s = status.get(m.n);
  const oculta = escondida(m);
  const progresso = progressoDe(m.n);
  const meta = [];
  if (progresso === 'iniciada') meta.push('<span class="s-iniciada">Iniciada</span>');
  // Em missão iniciada, só interessa o status que traz um alerta.
  if (progresso !== 'iniciada' || !['disponivel', 'bloqueada'].includes(s)) meta.push(`<span class="s-${s}">${STATUS[s]}</span>`);
  if (!oculta) {
    if (m.aviso && s !== 'feita') meta.push(`<span class="ambar">${esc(m.aviso)}</span>`);
    if (m.prazo && s !== 'feita') meta.push(`<span>Até #${m.prazo}</span>`);
    const nt = pendentesDa(m.n).length;
    if (nt) meta.push(`<span class="ambar">${nt} ${nt > 1 ? 'troféus' : 'troféu'}</span>`);
  }
  return `<li class="item ${s === 'feita' ? 'feito' : ''}">
    ${marca('missao', m.n, ARIA[progresso], nomeMissao(m))}
    <button class="abrir" data-acao="abrir-missao" data-n="${m.n}">
      <strong>${esc(nomeMissao(m))}</strong>
      ${oculta ? '' : `<span>#${m.n} · ${esc(m.local)}</span>`}
      <span class="meta">${meta.join('')}</span>
    </button></li>`;
}

function itemTrofeu(t) {
  const feito = estado.trofeus.has(t.n);
  const m = porNumero.get(t.missao);
  return `<li class="item ${feito ? 'feito' : ''}">
    ${marca('trofeu', t.n, feito, t.nome)}
    <button class="abrir" data-acao="abrir-trofeu" data-n="${t.n}">
      <strong>${esc(t.nome)}</strong>
      <span>${m ? `#${m.n} · ${esc(nomeMissao(m))}` : 'Sem missão específica'}</span>
      <span class="meta">${t.perdivel && !feito ? '<span class="ambar">Perdível</span>' : ''}<span>${esc(t.conteudo)}</span>
      ${m && !feito ? `<span class="s-${status.get(m.n)}">Missão: ${STATUS[status.get(m.n)]}</span>` : ''}</span>
    </button></li>`;
}

const lista = (itens, fn, vazio) =>
  itens.length ? `<ul class="lista">${itens.map(fn).join('')}</ul>` : `<p class="vazio">${vazio}</p>`;

const barra = (rotulo, feito, total, classe = '') =>
  `<div class="${classe}"><p><span>${rotulo}</span><span>${feito} de ${total}</span></p>
   <progress max="${total}" value="${feito}" aria-label="${rotulo}"></progress></div>`;

// Transforma "#119" em atalho para a missão.
const comAtalhos = (t) => esc(t).replace(/(?<!&)#(\d{1,3})\b/g, (tudo, n) =>
  porNumero.has(+n) ? `<button class="numero" data-acao="abrir-missao" data-n="${n}">#${n}</button>` : tudo);

const paragrafos = (texto) => String(texto ?? '')
  .replace(/\s*🏆\s*/gu, '\n🏆 ').split('\n').filter((l) => l.trim())
  .map((l) => `<p class="nota">${comAtalhos(l.replace(/^▶\s*/, '').trim())}</p>`).join('');


/* ---------- Telas ---------- */

function telaAgora() {
  const n = principalAtual(missoes, estado.missoes);
  const m = porNumero.get(n);
  const com = (s) => missoes.filter((x) => status.get(x.n) === s);
  const andamento = missoes.filter((x) => estado.iniciadas.has(x.n) && x.n !== n);
  const base = trofeus.filter((t) => t.conteudo === 'Jogo base');

  const aoIniciar = m && progressoDe(n) === 'pendente' ? perdidasAoIniciar(missoes, estado.missoes, n).length : 0;
  const aoConcluir = m ? perdidasAoConcluir(missoes, estado.missoes, n).length : 0;
  const alerta = aoIniciar || aoConcluir;

  const topo = m
    ? `<p class="s-atual">Missão principal #${m.n} · ${PROGRESSO[progressoDe(n)]}</p>
       <h1>${esc(m.pt)}</h1><p class="fraco">${esc(m.en)}</p>
       <p class="como">${esc(m.sinopse)}</p>
       ${alerta ? `<p class="como s-urgente">${contar(alerta)} ${alerta === 1 ? 'se perde' : 'se perdem'} ao ${aoIniciar ? 'iniciar' : 'concluir'} esta.</p>` : ''}
       <div class="botoes"><button class="botao forte" data-acao="avancar-principal" data-n="${m.n}">${progressoDe(n) === 'pendente' ? 'Iniciar' : 'Concluir'}</button>
       <button class="botao" data-acao="abrir-missao" data-n="${m.n}">Ver notas</button></div>`
    : `<h1>História concluída</h1><p class="fraco">Ainda dá para fazer o que está disponível abaixo.</p>`;

  const secao = (chave, titulo, texto) => {
    const itens = (chave === 'iniciada' ? andamento : com(chave).filter((x) => !estado.iniciadas.has(x.n))).sort(porRisco);
    if (!itens.length) return '';
    const resto = chave !== 'iniciada' && itens.length > LIMITE_AGORA;
    return `<section class="secao"><h2>${titulo} (${itens.length})</h2><p class="fraco">${texto}</p>
      ${lista(resto ? itens.slice(0, LIMITE_AGORA) : itens, itemMissao)}
      ${resto ? `<button class="link" data-acao="ver-status" data-status="${chave}">Ver todas</button>` : ''}</section>`;
  };

  const perdidas = com('perdida').length;
  return `<section class="atual">${topo}</section>
    <div class="progresso">${barra('Missões', estado.missoes.size, missoes.length)}
      ${barra('Platina', base.filter((t) => estado.trofeus.has(t.n)).length, base.length, 'trofeus-cor')}</div>
    ${lembrete()}
    ${secao('iniciada', 'Em andamento', 'Missões que você já começou.')}
    ${secao('urgente', 'Urgente', 'O prazo está acabando. Faça antes de avançar na história.')}
    ${secao('fazerja', 'Fazer já', 'Fáceis de perder. Melhor não deixar para depois.')}
    ${secao('disponivel', 'Disponíveis', 'Podem esperar um pouco.')}
    ${perdidas ? `<p class="secao"><button class="link" data-acao="ver-status" data-status="perdida">Ver missões perdidas (${perdidas})</button></p>` : ''}`;
}

function lembrete() {
  if (estado.semBackup < estado.lembrarEm) return '';
  return `<div class="lembrete"><p>Você fez ${estado.semBackup} marcações desde o último backup. O progresso só existe neste aparelho.</p>
    <div class="botoes"><button class="botao forte" data-acao="exportar">Exportar backup</button>
    <button class="botao" data-acao="adiar">Agora não</button></div></div>`;
}

// Cada par é [valor, rótulo]; { grupo, pares } vira um grupo com título.
const opcoes = (pares, atual) => pares.map((p) => (p.grupo
  ? `<optgroup label="${esc(p.grupo)}">${opcoes(p.pares, atual)}</optgroup>`
  : `<option value="${esc(p[0])}" ${p[0] === atual ? 'selected' : ''}>${esc(p[1])}</option>`)).join('');
const seletor = (grupo, campo, rotulo, pares, atual) =>
  `<label>${rotulo}<select data-filtro="${grupo}" data-campo="${campo}">${opcoes(pares, atual)}</select></label>`;
const distintos = (itens, campo) => [...new Set(itens.map((i) => i[campo]).filter(Boolean))];

function telaMissoes() {
  const f = filtroMissoes;
  const opcao = ([k, r]) => [k, `${r} (${missoes.filter((m) => temStatus(m, k)).length})`];
  const pares = (campo, todas) => [['', todas], ...distintos(missoes, campo).map((v) => [v, v])];
  return `<h1>Missões</h1>
    <div class="busca"><input type="search" id="busca" placeholder="Buscar por nome, local ou história" aria-label="Buscar missão" value="${esc(f.busca)}" autocomplete="off" enterkeyhint="search"></div>
    <div class="filtros">
      ${seletor('missoes', 'status', 'Status', [['', 'Todos'],
        { grupo: 'Meu progresso', pares: [['pendente', PROGRESSO.pendente], ['iniciada', PROGRESSO.iniciada], ['feita', STATUS.feita]].map(opcao) },
        { grupo: 'Situação na história', pares: Object.entries(STATUS).filter(([k]) => k !== 'feita').map(opcao) }], f.status)}
      ${seletor('missoes', 'tipo', 'Tipo', pares('tipo', 'Todos'), f.tipo)}
      ${seletor('missoes', 'regiao', 'Região', pares('regiao', 'Todas'), f.regiao)}
      ${seletor('missoes', 'aviso', 'Aviso', pares('aviso', 'Todos'), f.aviso)}
    </div>
    <div id="resultado">${resultadoMissoes()}</div>`;
}

// "pendente" e "iniciada" vêm do que você marcou; os demais, do ponto da história.
const temStatus = (m, s) => (s === 'pendente' || s === 'iniciada' ? progressoDe(m.n) === s : status.get(m.n) === s);

function resultadoMissoes() {
  const f = filtroMissoes;
  const termo = semAcento(f.busca.trim()).replace(/^#/, '');
  const itens = missoes.filter((m) => {
    if (f.status && !temStatus(m, f.status)) return false;
    if (['tipo', 'regiao', 'aviso'].some((c) => f[c] && m[c] !== f[c])) return false;
    if (!termo) return true;
    if (/^\d+$/.test(termo)) return String(m.n) === termo;
    return !escondida(m) && semAcento(`${m.pt} ${m.en} ${m.local} ${m.sinopse}`).includes(termo);
  });
  const filtrado = Object.values(f).some(Boolean);
  return `<div class="contagem"><span role="status">${contar(itens.length)}</span>
    ${filtrado ? '<button class="link" data-acao="limpar">Limpar filtros</button>' : ''}</div>
    ${lista(itens, itemMissao, 'Nenhuma missão com esses filtros.')}`;
}

function telaTrofeus() {
  const f = filtroTrofeus;
  const doConteudo = trofeus.filter((t) => !f.conteudo || t.conteudo === f.conteudo);
  const itens = doConteudo.filter((t) => {
    const feito = estado.trofeus.has(t.n);
    if (f.situacao === 'pendentes') return !feito;
    if (f.situacao === 'perdiveis') return !feito && t.perdivel;
    if (f.situacao === 'feitos') return feito;
    return true;
  });
  const rotulo = f.conteudo === 'Jogo base' ? 'Platina' : f.conteudo || 'Todos os troféus';
  return `<h1>Troféus</h1>
    <div class="progresso trofeus-cor" style="grid-template-columns:1fr;border:0">${barra(esc(rotulo), doConteudo.filter((t) => estado.trofeus.has(t.n)).length, doConteudo.length)}</div>
    <div class="filtros">
      ${seletor('trofeus', 'situacao', 'Situação', [['pendentes', 'Pendentes'], ['perdiveis', 'Perdíveis pendentes'], ['feitos', 'Feitos'], ['', 'Todos']], f.situacao)}
      ${seletor('trofeus', 'conteudo', 'Conteúdo', [['', 'Todos'], ...distintos(trofeus, 'conteudo').map((v) => [v, v])], f.conteudo)}
    </div>
    <div class="contagem"><span role="status">${itens.length} ${itens.length === 1 ? 'troféu' : 'troféus'}</span></div>
    ${lista(itens, itemTrofeu, 'Nenhum troféu com esses filtros.')}`;
}

function telaAjustes() {
  const data = estado.ultimoBackup
    ? `Último backup: ${new Date(estado.ultimoBackup).toLocaleDateString('pt-BR', { dateStyle: 'long' })}.`
    : 'Você ainda não exportou um backup.';
  return `<h1>Ajustes</h1>
    <section class="secao"><h2>Backup</h2>
      <p>O progresso fica só neste aparelho. Guarde o arquivo de backup em outro lugar, como o Drive ou o e-mail.</p>
      <p class="fraco">${data}</p>
      <div class="botoes"><button class="botao forte" data-acao="exportar">Exportar backup</button>
      <button class="botao" data-acao="importar">Importar backup</button></div></section>
    <section class="secao"><h2>Spoilers</h2>
      <label class="opcao"><span>Ocultar missões bloqueadas<small>Mostra só o número até a missão abrir.</small></span>
      <input type="checkbox" id="spoilers" ${estado.ocultarSpoilers ? 'checked' : ''}></label></section>
    <section class="secao"><h2>Sobre os textos</h2>
      <p>Nomes com ≈ são tradução livre. O prazo é o número da missão principal que você só deve iniciar depois de terminar a secundária. Algumas só existem durante uma principal; nesse caso, termine antes de concluí-la.</p>
      <p class="fraco">Guia de fã, sem vínculo com a Warhorse Studios.</p></section>`;
}

const TELAS = { agora: telaAgora, missoes: telaMissoes, trofeus: telaTrofeus, ajustes: telaAjustes };
const telaAtiva = () => (TELAS[location.hash.slice(1)] ? location.hash.slice(1) : 'agora');

function desenhar() {
  status = calcularStatus(missoes, estado.missoes);
  const foco = descreverFoco();
  const tela = telaAtiva();
  $('#tela').innerHTML = TELAS[tela]();
  document.querySelectorAll('.abas a').forEach((a) => {
    if (a.hash === `#${tela}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (aberto && $('#detalhe').open) desenharDetalhe();
  if (foco) devolverFoco(foco);
}

/* ---------- Foco ---------- */
// A tela é redesenhada a cada mudança. Sem isto, teclado e leitor de tela voltariam ao início.

function descreverFoco() {
  const el = document.activeElement?.closest?.('[data-acao]');
  if (!el || el.closest('#aviso')) return null;
  const { acao, n, valor } = el.dataset;
  return {
    area: el.closest('#detalhe') ? '#detalhe' : '#tela',
    seletor: `[data-acao="${acao}"]${n ? `[data-n="${n}"]` : ''}${valor ? `[data-valor="${valor}"]` : ''}`,
    acao,
    posicao: [...document.querySelectorAll('#tela .item')].indexOf(el.closest('.item')),
  };
}

function devolverFoco(foco) {
  const naFolha = $('#detalhe').open;
  const onde = foco?.area === '#detalhe' && !naFolha ? origem : foco;
  let alvo = onde && $(`${onde.area} ${onde.seletor}`);
  if (!alvo && onde?.area === '#tela' && onde.posicao >= 0) {
    // O item saiu da lista: vai para o que ocupou o lugar dele.
    const itens = document.querySelectorAll('#tela .item');
    alvo = itens[Math.min(onde.posicao, itens.length - 1)]?.querySelector(`[data-acao="${onde.acao}"]`);
  }
  (alvo ?? $(naFolha ? '#detalhe-titulo' : '#tela'))?.focus({ preventScroll: true });
}

// Logo depois de sumir, o elemento ainda consta como focado; por isso a checagem de visibilidade.
const semFoco = () => {
  const el = document.activeElement;
  return !el || el === document.body || !el.checkVisibility();
};

/* ---------- Detalhe ---------- */

function abrir(tipo, n, revelado = false) {
  const d = $('#detalhe');
  if (!d.open) origem = descreverFoco();
  aberto = { tipo, n, revelado };
  desenharDetalhe();
  if (!d.open) d.showModal();
  ancorarAviso();
  $('#detalhe-titulo').focus({ preventScroll: true });
  d.scrollTop = 0;
}

function desenharDetalhe() {
  $('#detalhe-corpo').innerHTML = aberto.tipo === 'missao' ? detalheMissao() : detalheTrofeu();
}

const linhaDl = (rotulo, valor) => (valor ? `<dt>${rotulo}</dt><dd>${valor}</dd>` : '');
const fechar = '<button class="botao" data-acao="fechar">Fechar</button>';

function detalheMissao() {
  const m = porNumero.get(aberto.n);
  const s = status.get(m.n);
  if (escondida(m) && !aberto.revelado) {
    return `<h2 id="detalhe-titulo" tabindex="-1">Missão #${m.n}</h2><p class="nota">Esta missão está bloqueada, e os spoilers estão ocultos.</p>
      <div class="botoes"><button class="botao" data-acao="revelar">Mostrar mesmo assim</button>${fechar}</div>`;
  }
  const ligados = trofeus.filter((t) => t.missao === m.n);
  return `<p class="s-${s}">${STATUS[s]}</p>
    <h2 id="detalhe-titulo" tabindex="-1">${esc(m.pt)}</h2><p class="fraco">${esc(m.en)}</p>
    <p class="nota">${esc(m.sinopse)}</p>
    ${controleProgresso(m.n)}
    <dl>${linhaDl('Número', `#${m.n} · ${esc(m.tipo)}`)}${linhaDl('Local', esc(m.local))}${linhaDl('Região', m.regiao === 'DLC' ? '' : esc(m.regiao))}
      ${linhaDl('Prioridade', esc(prioridade(m)))}${linhaDl('Aviso', m.aviso && `<span class="ambar">${esc(m.aviso)}</span>`)}
      ${m.abre && m.abre !== m.n ? linhaDl('Abre em', comAtalhos(`#${m.abre}`)) : ''}${m.prazo ? linhaDl('Prazo', `Antes de ${m.abre === m.prazo ? 'concluir' : 'iniciar'} ${comAtalhos(`#${m.prazo}`)}`) : ''}</dl>
    ${paragrafos(m.notas)}
    ${ligados.length ? `<h3>Troféus desta missão</h3>${lista(ligados, itemTrofeu)}` : ''}
    <div class="botoes">${fechar}</div>`;
}

function detalheTrofeu() {
  const t = trofeus.find((x) => x.n === aberto.n);
  const m = porNumero.get(t.missao);
  const feito = estado.trofeus.has(t.n);
  const oculto = m && escondida(m) && !aberto.revelado;
  return `<p class="ambar">${t.perdivel ? 'Troféu perdível' : 'Troféu'}${t.auto ? ' · marcado ao concluir a missão' : ''}</p>
    <h2 id="detalhe-titulo" tabindex="-1">${esc(t.nome)}</h2><p class="fraco">${esc(t.en)} · ${esc(t.conteudo)}</p>
    ${oculto ? '<p class="nota">A missão deste troféu está bloqueada, e os spoilers estão ocultos.</p>' : paragrafos(t.como)}
    ${m ? `<h3>Missão</h3>${lista([m], itemMissao)}` : ''}
    <div class="botoes">${oculto ? '<button class="botao" data-acao="revelar">Mostrar mesmo assim</button>'
      : `<button class="botao ${feito ? '' : 'forte'}" data-acao="marcar-trofeu" data-n="${t.n}">${feito ? 'Desmarcar' : 'Conquistado'}</button>`}${fechar}</div>`;
}

/* ---------- Ações ---------- */

// Com a folha aberta, o que está fora dela não recebe toque. Por isso o aviso muda de lugar.
function ancorarAviso() {
  const el = $('#aviso');
  const lugar = $('#detalhe').open ? $('#detalhe') : document.body;
  if (el.parentElement === lugar) return;
  lugar.append(el);
  if (avisoVisivel) el.showPopover();
}

function esconderAviso() {
  clearTimeout(avisoTimer);
  avisoVisivel = false;
  $('#aviso').hidePopover();
}

function avisar(texto, desfazer) {
  const el = $('#aviso');
  const foco = descreverFoco();
  esconderAviso();
  ancorarAviso();
  el.showPopover();
  avisoVisivel = true;
  el.innerHTML = `<span>${esc(texto)}</span>${desfazer ? '<button>Desfazer</button>' : ''}`;
  if (desfazer) {
    el.querySelector('button').onclick = () => {
      esconderAviso();
      desfazer();
      if (semFoco()) devolverFoco(foco ?? origem);
    };
  }
  avisoTimer = setTimeout(esconderAviso, 6000);
}

function confirmar({ titulo, corpo, sim, perigo }) {
  esconderAviso();
  const d = $('#confirmar');
  d.innerHTML = `<h2 id="confirmar-titulo">${esc(titulo)}</h2>${corpo}
    <div class="botoes"><button class="botao" value="nao" autofocus>Cancelar</button>
    <button class="botao ${perigo ? 'perigo' : 'forte'}" value="sim">${esc(sim)}</button></div>`;
  d.showModal();
  d.scrollTop = 0;
  return new Promise((ok) => {
    d.querySelectorAll('.botoes button').forEach((b) => {
      b.onclick = () => { d.close(); ok(b.value === 'sim'); };
    });
    // Voltar, Esc ou toque fora. O evento chega depois; se outra confirmação já abriu, não é dela.
    d.onclose = () => { if (!d.open) ok(false); };
  });
}

// "soma" conta para o lembrete de backup: 1 ao marcar algo, -1 ao desfazer.
const somarAoLembrete = (soma) => { estado.semBackup = Math.max(0, estado.semBackup + soma); };

function alternarTrofeu(n, soma) {
  const set = estado.trofeus;
  if (!set.delete(n)) set.add(n);
  somarAoLembrete(soma);
  const salvou = salvar();
  desenhar();
  return salvou;
}

// Toque no quadradinho: pendente > iniciada > concluída > pendente.
const PROXIMO = { pendente: 'iniciada', iniciada: 'concluida', concluida: 'pendente' };

function gravarProgresso(n, novo, soma) {
  estado.missoes.delete(n);
  estado.iniciadas.delete(n);
  if (novo === 'concluida') estado.missoes.add(n);
  if (novo === 'iniciada') estado.iniciadas.add(n);
  somarAoLembrete(soma);
  const salvou = salvar();
  desenhar();
  return salvou;
}

async function definirProgresso(n, novo) {
  const m = porNumero.get(n);
  const antes = progressoDe(n);
  if (antes === novo) return;

  const iniciando = novo === 'iniciada' && antes === 'pendente';
  const perde = iniciando ? perdidasAoIniciar(missoes, estado.missoes, n)
    : novo === 'concluida' ? perdidasAoConcluir(missoes, estado.missoes, n) : [];
  if (perde.length) {
    // As que você já começou vêm primeiro; depois, as mais fáceis de perder.
    const comecada = (p) => estado.iniciadas.has(p.n);
    perde.sort((a, b) => comecada(b) - comecada(a) || porRisco(a, b));
    const extra = (p) => (comecada(p) ? ' <span class="s-iniciada">(iniciada)</span>' : '')
      + (risco(p) === 0 ? ' <span class="ambar">(muito perdível)</span>' : '');
    const seguir = await confirmar({
      titulo: `Você vai perder ${contar(perde.length)}`,
      corpo: `<p class="nota">Ao ${iniciando ? 'iniciar' : 'concluir'} ${esc(m.pt)}, o prazo destas missões acaba:</p>
        <ul>${perde.map((p) => `<li>#${p.n} ${esc(p.pt)}${extra(p)}</li>`).join('')}</ul>`,
      sim: iniciando ? 'Iniciar mesmo assim' : 'Concluir mesmo assim', perigo: true,
    });
    if (!seguir) return;
  }

  const ganhos = novo === 'concluida'
    ? trofeusGarantidos(trofeus, new Set(estado.missoes).add(n), estado.trofeus).filter((t) => t.auto.includes(n))
    : [];
  // Se a missão deixou de estar concluída, os troféus que dependem dela também não valem.
  const retirados = antes === 'concluida'
    ? trofeus.filter((t) => t.auto?.includes(n) && estado.trofeus.has(t.n))
    : [];
  ganhos.forEach((t) => estado.trofeus.add(t.n));
  retirados.forEach((t) => estado.trofeus.delete(t.n));

  // Mesma ideia para as missões que começam sozinhas.
  const comecam = novo === 'concluida'
    ? iniciamSozinhas(missoes, estado.missoes, new Set(estado.missoes).add(n)).filter((x) => !estado.iniciadas.has(x.n))
    : [];
  const recuam = antes === 'concluida'
    ? missoes.filter((x) => x.inicia?.includes(n) && estado.iniciadas.has(x.n))
    : [];
  comecam.forEach((x) => estado.iniciadas.add(x.n));
  recuam.forEach((x) => estado.iniciadas.delete(x.n));

  const soma = novo === 'concluida' ? 1 : 0;
  if (!gravarProgresso(n, novo, soma)) return;

  if (novo === 'concluida' && $('#detalhe').open) $('#detalhe').close();
  const texto = { pendente: 'voltou a pendente', iniciada: 'iniciada', concluida: 'concluída' }[novo];
  const sobreTrofeus = [textoTrofeus(ganhos, 'conquistado'), textoTrofeus(retirados, 'desmarcado')].filter(Boolean);
  const sobreMissoes = [textoIniciadas(comecam), recuam.length && `Também ${recuam.length > 1 ? 'voltaram' : 'voltou'} a pendente: ${nomes(recuam)}`].filter(Boolean);
  avisar([`${nomeMissao(m)} ${texto}`, ...sobreMissoes, ...sobreTrofeus].join('. '), () => {
    comecam.forEach((x) => estado.iniciadas.delete(x.n));
    recuam.forEach((x) => estado.iniciadas.add(x.n));
    ganhos.forEach((t) => estado.trofeus.delete(t.n));
    retirados.forEach((t) => estado.trofeus.add(t.n));
    gravarProgresso(n, antes, -soma);
  });
}

const nomes = (lista) => lista.map(nomeMissao).join(', ');
const textoIniciadas = (lista) => (lista.length ? `${lista.length > 1 ? 'Iniciadas' : 'Iniciada'}: ${nomes(lista)}` : '');
const textoTrofeus = (lista, verbo) => (lista.length
  ? `${lista.length > 1 ? `Troféus ${verbo}s` : `Troféu ${verbo}`}: ${lista.map((t) => t.nome).join(', ')}` : '');

// Uma única vez cada, para quem já tinha missões concluídas antes destes recursos.
function aplicarAutomaticosAntigos() {
  if (estado.autoAplicado && estado.inicioAplicado) return;
  const ganhos = estado.autoAplicado ? [] : trofeusGarantidos(trofeus, estado.missoes, estado.trofeus);
  const comecam = estado.inicioAplicado ? []
    : iniciamSozinhas(missoes, null, estado.missoes).filter((m) => !estado.iniciadas.has(m.n));
  ganhos.forEach((t) => estado.trofeus.add(t.n));
  comecam.forEach((m) => estado.iniciadas.add(m.n));
  Object.assign(estado, { autoAplicado: true, inicioAplicado: true });
  const texto = [textoIniciadas(comecam), textoTrofeus(ganhos, 'conquistado')].filter(Boolean).join('. ');
  if (salvar() && texto && estado.missoes.size) avisar(texto);
}

function marcarTrofeu(n) {
  const feito = !estado.trofeus.has(n);
  const soma = feito ? 1 : 0;
  if (!alternarTrofeu(n, soma)) return;
  avisar(`${trofeus.find((t) => t.n === n).nome} ${feito ? 'conquistado' : 'desmarcado'}`, () => alternarTrofeu(n, -soma));
}

async function exportar() {
  const agora = new Date();
  const texto = JSON.stringify({
    app: 'kcd2-missoes', versao: 1, exportadoEm: agora.toISOString(),
    missoes: [...estado.missoes], iniciadas: [...estado.iniciadas], trofeus: [...estado.trofeus],
  });
  const nome = `kcd2-backup-${agora.toLocaleDateString('sv')}.json`;
  const arquivo = new File([texto], nome, { type: 'application/json' });
  const toque = matchMedia('(pointer: coarse)').matches;
  let feito = false;
  if (toque && navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo] });
      feito = true;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  if (!feito) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(arquivo);
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  Object.assign(estado, { semBackup: 0, lembrarEm: MARCACOES_ATE_LEMBRETE, ultimoBackup: agora.toISOString() });
  salvar();
  desenhar();
  avisar('Backup exportado');
}

const resumo = (m, i, t) => `${m} ${m === 1 ? 'missão concluída' : 'missões concluídas'}, ${i} ${i === 1 ? 'iniciada' : 'iniciadas'} e ${t} ${t === 1 ? 'troféu' : 'troféus'}`;

async function importar(arquivo) {
  let novo;
  try {
    novo = lerBackup(await arquivo.text(), missoes, trofeus);
  } catch (e) {
    avisar(e.message);
    return;
  }
  trofeusGarantidos(trofeus, new Set(novo.missoes), new Set(novo.trofeus)).forEach((t) => novo.trofeus.push(t.n));
  if (novo.semIniciadas) novo.iniciadas = iniciamSozinhas(missoes, null, new Set(novo.missoes)).map((m) => m.n);
  const seguir = await confirmar({
    titulo: 'Substituir o progresso?',
    corpo: `<p class="nota">No backup: ${resumo(novo.missoes.length, novo.iniciadas.length, novo.trofeus.length)}. Neste aparelho: ${resumo(estado.missoes.size, estado.iniciadas.size, estado.trofeus.size)}.</p>`,
    sim: 'Substituir', perigo: estado.missoes.size + estado.iniciadas.size + estado.trofeus.size > 0,
  });
  if (!seguir) return;
  const antes = { ...estado };
  Object.assign(estado, { missoes: new Set(novo.missoes), iniciadas: new Set(novo.iniciadas), trofeus: new Set(novo.trofeus), semBackup: 0, lembrarEm: MARCACOES_ATE_LEMBRETE });
  if (!salvar()) return;
  desenhar();
  avisar('Backup importado', () => { Object.assign(estado, antes); salvar(); desenhar(); });
}

const ACOES = {
  'marcar-missao': (d) => definirProgresso(+d.n, PROXIMO[progressoDe(+d.n)]),
  'avancar-principal': (d) => {
    // Depois de concluir, o botão da próxima aparece no mesmo lugar: um toque duplo não pode valer por dois.
    if (performance.now() - ultimoAvanco < 700) return;
    ultimoAvanco = performance.now();
    definirProgresso(+d.n, PROXIMO[progressoDe(+d.n)]);
  },
  definir: (d) => definirProgresso(+d.n, d.valor),
  'marcar-trofeu': (d) => marcarTrofeu(+d.n),
  'abrir-missao': (d) => abrir('missao', +d.n),
  'abrir-trofeu': (d) => abrir('trofeu', +d.n),
  revelar: () => abrir(aberto.tipo, aberto.n, true),
  fechar: () => $('#detalhe').close(),
  'ver-status': (d) => {
    Object.assign(filtroMissoes, { busca: '', status: d.status, tipo: '', regiao: '', aviso: '' });
    location.hash = '#missoes';
  },
  limpar: () => {
    Object.keys(filtroMissoes).forEach((k) => { filtroMissoes[k] = ''; });
    desenhar();
  },
  exportar,
  importar: () => $('#arquivo').click(),
  adiar: () => {
    estado.lembrarEm = estado.semBackup + MARCACOES_ATE_LEMBRETE;
    salvar();
    desenhar();
  },
};

document.addEventListener('click', (e) => {
  const alvo = e.target.closest('[data-acao]');
  if (alvo) ACOES[alvo.dataset.acao]?.(alvo.dataset);
  else if (e.target.matches('dialog')) {
    // Toque fora da folha. Conferir a posição evita fechar ao tocar na margem interna.
    const r = e.target.getBoundingClientRect();
    if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right) e.target.close();
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id !== 'busca') return;
  filtroMissoes.busca = e.target.value;
  $('#resultado').innerHTML = resultadoMissoes();
});

document.addEventListener('change', (e) => {
  const { filtro, campo } = e.target.dataset;
  if (filtro) {
    (filtro === 'missoes' ? filtroMissoes : filtroTrofeus)[campo] = e.target.value;
    desenhar();
    $(`[data-filtro="${filtro}"][data-campo="${campo}"]`)?.focus({ preventScroll: true });
  } else if (e.target.id === 'spoilers') {
    estado.ocultarSpoilers = e.target.checked;
    salvar();
  } else if (e.target.id === 'arquivo' && e.target.files[0]) {
    importar(e.target.files[0]);
    e.target.value = '';
  }
});

$('#detalhe').addEventListener('close', () => {
  if ($('#detalhe').open) return;
  ancorarAviso();
  if (semFoco()) devolverFoco(origem);
});

window.addEventListener('hashchange', () => {
  if ($('#detalhe').open) $('#detalhe').close();
  desenhar();
  scrollTo(0, 0);
  $('#tela').focus({ preventScroll: true });
});

/* ---------- Início ---------- */

async function iniciar() {
  const ler = async (nome) => {
    const r = await fetch(`dados/${nome}.json`);
    if (!r.ok) throw new Error(nome);
    return r.json();
  };
  try {
    [missoes, trofeus] = await Promise.all([ler('missoes'), ler('trofeus')]);
  } catch {
    $('#tela').innerHTML = '<p class="vazio">Não foi possível carregar o guia. Verifique a conexão e abra o app de novo.</p>';
    return;
  }
  porNumero = new Map(missoes.map((m) => [m.n, m]));
  aplicarAutomaticosAntigos();
  desenhar();
}

iniciar();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
