import { STATUS, HISTORIA_CONCLUIDA, calcularStatus, principalAtual, perdidasAoConcluir, trofeusGarantidos, lerBackup } from './logica.js';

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
let aberto = null; // { tipo: 'missao' | 'trofeu', n, revelado }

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
    missoes: new Set(salvo.missoes),
    trofeus: new Set(salvo.trofeus),
    semBackup: salvo.semBackup ?? 0,
    lembrarEm: salvo.lembrarEm ?? MARCACOES_ATE_LEMBRETE,
    ultimoBackup: salvo.ultimoBackup ?? null,
    ocultarSpoilers: salvo.ocultarSpoilers ?? false,
    autoAplicado: salvo.autoAplicado ?? false,
  };
}

function salvar() {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({
      ...estado, missoes: [...estado.missoes], trofeus: [...estado.trofeus],
    }));
    return true;
  } catch {
    avisar('Não foi possível salvar neste navegador. Verifique se ele está em modo anônimo.');
    return false;
  }
}

/* ---------- Peças de tela ---------- */

const escondida = (m) => estado.ocultarSpoilers && status.get(m.n) === 'bloqueada';
const nomeMissao = (m) => (escondida(m) ? `Missão #${m.n}` : m.pt);
const pendentesDa = (n) => trofeus.filter((t) => t.missao === n && !estado.trofeus.has(t.n));
const prioridade = (m) => m.prioridade?.replace(/^\S+\s/, '');

const marca = (tipo, n, feito, nome) =>
  `<button class="marca" role="checkbox" aria-checked="${feito}" aria-label="${esc(nome)}" data-acao="marcar-${tipo}" data-n="${n}"></button>`;

function itemMissao(m) {
  const s = status.get(m.n);
  const oculta = escondida(m);
  const meta = [`<span class="s-${s}">${STATUS[s]}</span>`];
  if (!oculta) {
    if (m.aviso && s !== 'feita') meta.push(`<span class="ambar">${esc(m.aviso)}</span>`);
    if (m.prazo && s !== 'feita') meta.push(`<span>Até #${m.prazo}</span>`);
    const nt = pendentesDa(m.n).length;
    if (nt) meta.push(`<span class="ambar">${nt} ${nt > 1 ? 'troféus' : 'troféu'}</span>`);
  }
  return `<li class="item ${s === 'feita' ? 'feito' : ''}">
    ${marca('missao', m.n, s === 'feita', nomeMissao(m))}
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

const comoComecar = (m) => (m.notas ?? '').split('\n')[0].replace(/^▶\s*Como começar:\s*/, '').replace(/^./, (c) => c.toUpperCase());

/* ---------- Telas ---------- */

function telaAgora() {
  const n = principalAtual(missoes, estado.missoes);
  const m = porNumero.get(n);
  const com = (s) => missoes.filter((x) => status.get(x.n) === s);
  const base = trofeus.filter((t) => t.conteudo === 'Jogo base');

  const topo = m
    ? `<p class="s-atual">Missão principal #${m.n}</p>
       <h1>${esc(m.pt)}</h1><p class="fraco">${esc(m.en)}</p>
       <p class="como">${comAtalhos(comoComecar(m))}</p>
       <div class="botoes"><button class="botao forte" data-acao="marcar-missao" data-n="${m.n}">Concluir</button>
       <button class="botao" data-acao="abrir-missao" data-n="${m.n}">Ver notas</button></div>`
    : `<h1>História concluída</h1><p class="fraco">Ainda dá para fazer o que está disponível abaixo.</p>`;

  const secao = (chave, titulo, texto) => {
    const itens = com(chave);
    if (!itens.length) return '';
    const resto = itens.length > LIMITE_AGORA;
    return `<section class="secao"><h2>${titulo} (${itens.length})</h2><p class="fraco">${texto}</p>
      ${lista(itens.slice(0, LIMITE_AGORA), itemMissao)}
      ${resto ? `<button class="link" data-acao="ver-status" data-status="${chave}">Ver todas as ${itens.length}</button>` : ''}</section>`;
  };

  const perdidas = com('perdida').length;
  return `<section class="atual">${topo}</section>
    <div class="progresso">${barra('Missões', estado.missoes.size, missoes.length)}
      ${barra('Platina', base.filter((t) => estado.trofeus.has(t.n)).length, base.length, 'trofeus-cor')}</div>
    ${lembrete()}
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

const opcoes = (pares, atual) => pares.map(([v, r]) =>
  `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(r)}</option>`).join('');
const seletor = (grupo, campo, rotulo, pares, atual) =>
  `<label>${rotulo}<select data-filtro="${grupo}" data-campo="${campo}">${opcoes(pares, atual)}</select></label>`;
const distintos = (itens, campo) => [...new Set(itens.map((i) => i[campo]).filter(Boolean))];

function telaMissoes() {
  const f = filtroMissoes;
  const conta = (s) => missoes.filter((m) => status.get(m.n) === s).length;
  const pares = (campo, todas) => [['', todas], ...distintos(missoes, campo).map((v) => [v, v])];
  return `<h1>Missões</h1>
    <div class="busca"><input type="search" id="busca" placeholder="Buscar por nome, número ou local" aria-label="Buscar missão" value="${esc(f.busca)}" autocomplete="off" enterkeyhint="search"></div>
    <div class="filtros">
      ${seletor('missoes', 'status', 'Status', [['', 'Todos'], ...Object.entries(STATUS).map(([k, r]) => [k, `${r} (${conta(k)})`])], f.status)}
      ${seletor('missoes', 'tipo', 'Tipo', pares('tipo', 'Todos'), f.tipo)}
      ${seletor('missoes', 'regiao', 'Região', pares('regiao', 'Todas'), f.regiao)}
      ${seletor('missoes', 'aviso', 'Aviso', pares('aviso', 'Todos'), f.aviso)}
    </div>
    <div id="resultado">${resultadoMissoes()}</div>`;
}

function resultadoMissoes() {
  const f = filtroMissoes;
  const termo = semAcento(f.busca.trim()).replace(/^#/, '');
  const itens = missoes.filter((m) => {
    if (f.status && status.get(m.n) !== f.status) return false;
    if (['tipo', 'regiao', 'aviso'].some((c) => f[c] && m[c] !== f[c])) return false;
    if (!termo) return true;
    if (/^\d+$/.test(termo)) return String(m.n) === termo;
    return !escondida(m) && semAcento(`${m.pt} ${m.en} ${m.local}`).includes(termo);
  });
  const filtrado = Object.values(f).some(Boolean);
  return `<div class="contagem"><span role="status">${itens.length} ${itens.length === 1 ? 'missão' : 'missões'}</span>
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
      <p>Nomes com ≈ são tradução livre. O prazo é o número da missão principal que você só deve iniciar depois de terminar a secundária.</p>
      <p class="fraco">Guia de fã, sem vínculo com a Warhorse Studios.</p></section>`;
}

const TELAS = { agora: telaAgora, missoes: telaMissoes, trofeus: telaTrofeus, ajustes: telaAjustes };
const telaAtiva = () => (TELAS[location.hash.slice(1)] ? location.hash.slice(1) : 'agora');

function desenhar() {
  status = calcularStatus(missoes, estado.missoes);
  const foco = document.activeElement?.closest?.('[data-acao][data-n]');
  const area = foco?.closest('#detalhe') ? '#detalhe' : '#tela';
  const tela = telaAtiva();
  $('#tela').innerHTML = TELAS[tela]();
  document.querySelectorAll('.abas a').forEach((a) => {
    if (a.hash === `#${tela}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (aberto && $('#detalhe').open) desenharDetalhe();
  if (foco) $(`${area} [data-acao="${foco.dataset.acao}"][data-n="${foco.dataset.n}"]`)?.focus({ preventScroll: true });
}

/* ---------- Detalhe ---------- */

function abrir(tipo, n, revelado = false) {
  aberto = { tipo, n, revelado };
  desenharDetalhe();
  const d = $('#detalhe');
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}

function desenharDetalhe() {
  $('#detalhe').innerHTML = aberto.tipo === 'missao' ? detalheMissao() : detalheTrofeu();
}

const linhaDl = (rotulo, valor) => (valor ? `<dt>${rotulo}</dt><dd>${valor}</dd>` : '');
const fechar = '<button class="botao" data-acao="fechar">Fechar</button>';

function detalheMissao() {
  const m = porNumero.get(aberto.n);
  const s = status.get(m.n);
  if (escondida(m) && !aberto.revelado) {
    return `<h2 id="detalhe-titulo">Missão #${m.n}</h2><p class="nota">Esta missão está bloqueada, e os spoilers estão ocultos.</p>
      <div class="botoes"><button class="botao" data-acao="revelar">Mostrar mesmo assim</button>${fechar}</div>`;
  }
  const ligados = trofeus.filter((t) => t.missao === m.n);
  const feita = s === 'feita';
  return `<p class="s-${s}">${STATUS[s]}</p>
    <h2 id="detalhe-titulo">${esc(m.pt)}</h2><p class="fraco">${esc(m.en)}</p>
    <dl>${linhaDl('Número', `#${m.n} · ${esc(m.tipo)}`)}${linhaDl('Local', esc(m.local))}${linhaDl('Região', m.regiao === 'DLC' ? '' : esc(m.regiao))}
      ${linhaDl('Prioridade', esc(prioridade(m)))}${linhaDl('Aviso', m.aviso && `<span class="ambar">${esc(m.aviso)}</span>`)}
      ${m.abre && m.abre !== m.n ? linhaDl('Abre em', comAtalhos(`#${m.abre}`)) : ''}${m.prazo ? linhaDl('Prazo', `Antes de iniciar ${comAtalhos(`#${m.prazo}`)}`) : ''}</dl>
    ${paragrafos(m.notas)}
    ${ligados.length ? `<h3>Troféus desta missão</h3>${lista(ligados, itemTrofeu)}` : ''}
    <div class="botoes"><button class="botao ${feita ? '' : 'forte'}" data-acao="marcar-missao" data-n="${m.n}">${feita ? 'Desmarcar' : 'Concluir'}</button>${fechar}</div>`;
}

function detalheTrofeu() {
  const t = trofeus.find((x) => x.n === aberto.n);
  const m = porNumero.get(t.missao);
  const feito = estado.trofeus.has(t.n);
  const oculto = m && escondida(m) && !aberto.revelado;
  return `<p class="ambar">${t.perdivel ? 'Troféu perdível' : 'Troféu'}${t.auto ? ' · marcado ao concluir a missão' : ''}</p>
    <h2 id="detalhe-titulo">${esc(t.nome)}</h2><p class="fraco">${esc(t.en)} · ${esc(t.conteudo)}</p>
    ${oculto ? '<p class="nota">A missão deste troféu está bloqueada, e os spoilers estão ocultos.</p>' : paragrafos(t.como)}
    ${m ? `<h3>Missão</h3>${lista([m], itemMissao)}` : ''}
    <div class="botoes">${oculto ? '<button class="botao" data-acao="revelar">Mostrar mesmo assim</button>'
      : `<button class="botao ${feito ? '' : 'forte'}" data-acao="marcar-trofeu" data-n="${t.n}">${feito ? 'Desmarcar' : 'Conquistado'}</button>`}${fechar}</div>`;
}

/* ---------- Ações ---------- */

function avisar(texto, desfazer) {
  const el = $('#aviso');
  clearTimeout(avisoTimer);
  el.innerHTML = `<span>${esc(texto)}</span>${desfazer ? '<button>Desfazer</button>' : ''}`;
  if (desfazer) el.querySelector('button').onclick = () => { el.hidePopover(); desfazer(); };
  // Popover fica na camada superior, por cima de um dialog aberto.
  el.hidePopover();
  el.showPopover();
  avisoTimer = setTimeout(() => el.hidePopover(), 6000);
}

function confirmar({ titulo, corpo, sim, perigo }) {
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

function alternar(grupo, n) {
  const set = estado[grupo];
  const feito = !set.has(n);
  if (feito) set.add(n); else set.delete(n);
  estado.semBackup += 1;
  const salvou = salvar();
  desenhar();
  return salvou && feito;
}

async function marcarMissao(n) {
  const m = porNumero.get(n);
  if (!estado.missoes.has(n)) {
    const perde = perdidasAoConcluir(missoes, estado.missoes, n);
    if (perde.length) {
      const seguir = await confirmar({
        titulo: perde.length === 1 ? 'Você vai perder 1 missão' : `Você vai perder ${perde.length} missões`,
        corpo: `<p class="nota">Ao concluir ${esc(m.pt)}, o prazo destas missões acaba:</p>
          <ul>${perde.map((p) => `<li>#${p.n} ${esc(p.pt)}</li>`).join('')}</ul>`,
        sim: 'Concluir mesmo assim', perigo: true,
      });
      if (!seguir) return;
    }
  }
  if (estado.missoes.has(n)) {
    // A missão não foi feita: os troféus que dependem dela também não.
    trofeus.filter((t) => t.auto?.includes(n)).forEach((t) => estado.trofeus.delete(t.n));
    alternar('missoes', n);
    return;
  }
  const ganhos = trofeusGarantidos(trofeus, new Set(estado.missoes).add(n), estado.trofeus)
    .filter((t) => t.auto.includes(n));
  ganhos.forEach((t) => estado.trofeus.add(t.n));
  if (alternar('missoes', n)) {
    if ($('#detalhe').open) $('#detalhe').close();
    avisar(`${nomeMissao(m)} concluída${ganhos.length ? `. ${textoGanhos(ganhos)}` : ''}`, () => {
      ganhos.forEach((t) => estado.trofeus.delete(t.n));
      alternar('missoes', n);
    });
  }
}

const textoGanhos = (ganhos) =>
  `${ganhos.length > 1 ? 'Troféus conquistados' : 'Troféu conquistado'}: ${ganhos.map((t) => t.nome).join(', ')}`;

// Uma única vez, para quem já tinha missões concluídas antes deste recurso.
function aplicarAutomaticosAntigos() {
  if (estado.autoAplicado) return;
  const ganhos = trofeusGarantidos(trofeus, estado.missoes, estado.trofeus);
  ganhos.forEach((t) => estado.trofeus.add(t.n));
  estado.autoAplicado = true;
  if (salvar() && ganhos.length) avisar(textoGanhos(ganhos));
}

function marcarTrofeu(n) {
  const noDetalhe = $('#detalhe').open;
  if (alternar('trofeus', n) && !noDetalhe) {
    avisar(`${trofeus.find((t) => t.n === n).nome} conquistado`, () => alternar('trofeus', n));
  }
}

async function exportar() {
  const agora = new Date();
  const texto = JSON.stringify({
    app: 'kcd2-missoes', versao: 1, exportadoEm: agora.toISOString(),
    missoes: [...estado.missoes], trofeus: [...estado.trofeus],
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

const resumo = (m, t) => `${m} ${m === 1 ? 'missão' : 'missões'} e ${t} ${t === 1 ? 'troféu' : 'troféus'}`;

async function importar(arquivo) {
  let novo;
  try {
    novo = lerBackup(await arquivo.text(), missoes, trofeus);
  } catch (e) {
    avisar(e.message);
    return;
  }
  trofeusGarantidos(trofeus, new Set(novo.missoes), new Set(novo.trofeus)).forEach((t) => novo.trofeus.push(t.n));
  const seguir = await confirmar({
    titulo: 'Substituir o progresso?',
    corpo: `<p class="nota">No backup: ${resumo(novo.missoes.length, novo.trofeus.length)}. Neste aparelho: ${resumo(estado.missoes.size, estado.trofeus.size)}.</p>`,
    sim: 'Substituir', perigo: estado.missoes.size + estado.trofeus.size > 0,
  });
  if (!seguir) return;
  const antes = { ...estado };
  Object.assign(estado, { missoes: new Set(novo.missoes), trofeus: new Set(novo.trofeus), semBackup: 0, lembrarEm: MARCACOES_ATE_LEMBRETE });
  if (!salvar()) return;
  desenhar();
  avisar('Backup importado', () => { Object.assign(estado, antes); salvar(); desenhar(); });
}

const ACOES = {
  'marcar-missao': (d) => marcarMissao(+d.n),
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
