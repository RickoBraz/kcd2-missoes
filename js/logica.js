// Regras de status, equivalentes às fórmulas da planilha original.
// Nada aqui depende da página: recebe dados, devolve dados.

export const HISTORIA_CONCLUIDA = 999;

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
 * Missões que começam sozinhas (campo "inicia") quando as feitas passam de "antes" para "depois".
 * Sem "antes", devolve todas as que já deveriam ter começado.
 * Uma principal que faria perder outras missões não entra: quem joga decide quando iniciá-la.
 */
export function iniciamSozinhas(missoes, antes, depois) {
  const prontas = (feitas) => {
    const status = calcularStatus(missoes, feitas);
    return new Set(missoes.filter((m) => {
      if (!m.inicia || !m.inicia.every((n) => feitas.has(n))) return false;
      if (m.tipo !== 'Principal') return !['feita', 'perdida'].includes(status.get(m.n));
      return status.get(m.n) === 'atual' && !perdidasAoIniciar(missoes, feitas, m.n).length;
    }));
  };
  const ja = antes ? prontas(antes) : new Set();
  return [...prontas(depois)].filter((m) => !ja.has(m));
}

/** Troféus ainda não marcados que as missões feitas já garantem (campo "auto"). */
export function trofeusGarantidos(trofeus, missoesFeitas, trofeusFeitos) {
  return trofeus.filter((t) =>
    t.auto && !trofeusFeitos.has(t.n) && t.auto.every((n) => missoesFeitas.has(n)));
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
  const conhecidos = (lista, itens) => {
    const validos = new Set(itens.map((i) => i.n));
    return [...new Set(lista)].filter((n) => validos.has(n));
  };
  const concluidas = conhecidos(dados.missoes, missoes);
  // Backups antigos não têm "iniciadas".
  const iniciadas = conhecidos(Array.isArray(dados.iniciadas) ? dados.iniciadas : [], missoes);
  return {
    missoes: concluidas,
    iniciadas: iniciadas.filter((n) => !concluidas.includes(n)),
    trofeus: conhecidos(dados.trofeus, trofeus),
    semIniciadas: !Array.isArray(dados.iniciadas),
  };
}
