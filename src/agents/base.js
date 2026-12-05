export class AgentOutputError extends Error {
  constructor(agente, motivo) {
    super(`${agente}: saída inválida (${motivo})`);
    this.name = 'AgentOutputError';
    this.agente = agente;
  }
}

export function extrairJson(texto) {
  const limpo = String(texto).replace(/^```(?:json)?/gm, '').replace(/```$/gm, '').trim();
  const inicio = limpo.indexOf('{');
  const fim = limpo.lastIndexOf('}');
  if (inicio < 0 || fim <= inicio) throw new Error('nenhum objeto JSON encontrado');
  return JSON.parse(limpo.slice(inicio, fim + 1));
}

export function validarCampos(obj, regras, agente) {
  for (const [campo, tipo] of Object.entries(regras)) {
    const valor = obj[campo];
    const ok = tipo === 'array' ? Array.isArray(valor) : tipo === 'boolean' ? typeof valor === 'boolean' : typeof valor === tipo;
    if (!ok) throw new AgentOutputError(agente, `campo "${campo}" deve ser ${tipo}`);
  }
  return obj;
}

export class Agent {
  constructor({ nome, papel, responsabilidades, contrato, regrasSaida, validar = () => {} }) {
    this.nome = nome;
    this.papel = papel;
    this.responsabilidades = responsabilidades;
    this.contrato = contrato;
    this.regrasSaida = regrasSaida;
    this.validar = validar;
  }

  sistema() {
    return [
      `Você é o agente ${this.nome} do sistema PROMETHEUS.`,
      `Papel: ${this.papel}`,
      'Responsabilidades:',
      ...this.responsabilidades.map((r) => `- ${r}`),
      'Responda somente com um objeto JSON válido, sem texto fora dele, seguindo este contrato:',
      this.contrato,
    ].join('\n');
  }

  async executar(provider, entrada, { maxTokens = 4096 } = {}) {
    const resposta = await provider.completar({
      sistema: this.sistema(),
      usuario: JSON.stringify(entrada, null, 2),
      maxTokens,
    });
    let saida;
    try {
      saida = extrairJson(resposta.texto);
    } catch (erro) {
      throw new AgentOutputError(this.nome, erro.message);
    }
    validarCampos(saida, this.regrasSaida, this.nome);
    this.validar(saida);
    return { agente: this.nome, saida, uso: resposta.uso, modelo: resposta.modelo };
  }
}
