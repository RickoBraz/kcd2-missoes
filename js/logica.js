// Regras de status, equivalentes às fórmulas da planilha original.
// Nada aqui depende da página: recebe dados, devolve dados.

const HISTORIA_CONCLUIDA = 999;

export const STATUS = {
  atual: 'Atual',
  urgente: 'Urgente',
  fazerja: 'Fazer já',
  disponivel: 'Disponível',
  bloqueada: 'Bloqueada',
  perdida: 'Perdida',
  feita: 'Concluída',
};

const principais = (missoes) =>
  missoes.filter((m) => m.tipo === 'Principal').map((m) => m.n).sort((a, b) => a - b);

/** Número da primeira missão principal ainda não feita. */
export function principalAtual(missoes, feitas) {
  return principais(missoes).find((n) => !feitas.has(n)) ?? HISTORIA_CONCLUIDA;
}

/** Calcula o status de todas as missões. Devolve Map(número -> chave de STATUS). */
export function calcularStatus(missoes, feitas) {
  const ordem = principais(missoes);
  const atual = principalAtual(missoes, feitas);

  const statusDe = (m) => {
    if (feitas.has(m.n)) return 'feita';
    if (m.tipo === 'Principal') return m.n === atual ? 'atual' : 'bloqueada';
    if (atual < m.abre) return 'bloqueada';
    if (m.prazo) {
      if (atual > m.prazo) return 'perdida';
      // Urgente: a principal atual é a última antes da que fecha o prazo.
      const anterior = ordem.filter((n) => n < m.prazo).at(-1) ?? 0;
      if (atual >= anterior) return 'urgente';
    }
    return m.prioridade?.includes('Fazer já') ? 'fazerja' : 'disponivel';
  };

  return new Map(missoes.map((m) => [m.n, statusDe(m)]));
}

/** Missões que passariam a "Perdida" se a missão n fosse concluída agora. */
export function perdidasAoConcluir(missoes, feitas, n) {
  const antes = calcularStatus(missoes, feitas);
  const depois = calcularStatus(missoes, new Set(feitas).add(n));
  return missoes.filter((m) => depois.get(m.n) === 'perdida' && antes.get(m.n) !== 'perdida');
}

/** Das que se perdem com n, as que precisam terminar antes de n começar. As que só abrem durante n ficam de fora. */
export function perdidasAoIniciar(missoes, feitas, n) {
  return perdidasAoConcluir(missoes, feitas, n).filter((m) => m.abre !== m.prazo);
}

/**
 * Missões que começam sozinhas quando as feitas passam de "antes" para "depois".
 * O gatilho é só a conclusão das que estão no campo "inicia". Sem "antes", devolve todas as que já deveriam ter começado.
 * Uma principal que faria perder outras missões não entra: quem joga decide quando iniciá-la.
 */
export function iniciamSozinhas(missoes, antes, depois) {
  const status = calcularStatus(missoes, depois);
  return missoes.filter((m) => {
    const liberada = (feitas) => m.inicia?.every((n) => feitas.has(n));
    if (!liberada(depois) || (antes && liberada(antes))) return false;
    if (m.tipo !== 'Principal') return !['feita', 'perdida'].includes(status.get(m.n));
    return status.get(m.n) === 'atual' && !perdidasAoIniciar(missoes, depois, m.n).length;
  });
}

/** Missões que voltam a pendente se n deixar de estar concluída: só as que começaram sozinhas por causa dela. */
export function recuamCom(missoes, sozinhas, n) {
  return missoes.filter((m) => sozinhas.has(m.n) && m.inicia?.includes(n));
}

/** Troféus ainda não marcados que as missões feitas já garantem (campo "auto"). */
export function trofeusGarantidos(trofeus, missoesFeitas, trofeusFeitos) {
  return trofeus.filter((t) =>
    t.auto && !trofeusFeitos.has(t.n) && t.auto.every((n) => missoesFeitas.has(n)));
}

/**
 * Aproveita o que for válido nas listas de progresso: missões e troféus que existem, sem repetição.
 * "sozinhas" são as iniciadas que o app começou, não a pessoa. "defeito" diz se algo ficou de fora.
 */
function aproveitarListas(dados, missoes, trofeus) {
  let defeito = false;
  const conhecidos = (lista, itens) => {
    if (lista == null) return [];
    const validos = new Set(itens.map((i) => i.n));
    const numeros = Array.isArray(lista) ? lista.map((n) => (typeof n === 'string' ? Number(n) : n)) : [];
    const bons = [...new Set(numeros)].filter((n) => validos.has(n));
    if (bons.length !== lista.length) defeito = true;
    return bons;
  };
  const concluidas = conhecidos(dados.missoes, missoes);
  const iniciadas = conhecidos(dados.iniciadas, missoes.filter((m) => !concluidas.includes(m.n)));
  const sozinhas = conhecidos(dados.sozinhas, missoes.filter((m) => iniciadas.includes(m.n)));
  return { missoes: concluidas, iniciadas, sozinhas, trofeus: conhecidos(dados.trofeus, trofeus), defeito };
}

/**
 * Lê o progresso salvo no aparelho. Nunca lança erro: o que não serve fica de fora e "defeito" avisa.
 * Campo ausente ou inválido volta como null, para o app usar o valor padrão. Texto ilegível devolve null.
 */
export function lerProgresso(texto, missoes, trofeus) {
  let dados;
  try {
    dados = JSON.parse(texto) ?? {};
  } catch {
    return null;
  }
  if (typeof dados !== 'object' || Array.isArray(dados)) return null;
  const lido = aproveitarListas(dados, missoes, trofeus);
  const campo = (nome, valido) => {
    const valor = dados[nome] ?? null;
    if (valor === null || valido(valor)) return valor;
    lido.defeito = true;
    return null;
  };
  const contagem = (v) => Number.isInteger(v) && v >= 0;
  const simOuNao = (v) => typeof v === 'boolean';
  return Object.assign(lido, {
    semBackup: campo('semBackup', contagem),
    lembrarEm: campo('lembrarEm', contagem),
    ultimoBackup: campo('ultimoBackup', (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v))),
    ocultarSpoilers: campo('ocultarSpoilers', simOuNao),
    autoAplicado: campo('autoAplicado', simOuNao),
    inicioAplicado: campo('inicioAplicado', simOuNao),
  });
}

/** Valida um arquivo de backup. Lança Error com mensagem para o usuário. */
export function lerBackup(texto, missoes, trofeus) {
  let dados;
  try {
    dados = JSON.parse(texto);
  } catch {
    throw new Error('Este arquivo não é um backup válido.');
  }
  if (dados?.app !== 'kcd2-missoes' || !Array.isArray(dados.missoes) || !Array.isArray(dados.trofeus)) {
    throw new Error('Este arquivo não é um backup deste app.');
  }
  // Backups antigos não têm "iniciadas". Eles também podem ser anteriores aos troféus automáticos; os demais nunca são.
  return { ...aproveitarListas(dados, missoes, trofeus), antigo: !Array.isArray(dados.iniciadas) };
}
