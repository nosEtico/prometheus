export class ProviderError extends Error {
  constructor(message, { status = null, retryable = false, provider = 'desconhecido' } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.retryable = retryable;
    this.provider = provider;
  }
}

export function classificarStatus(status) {
  return status === 408 || status === 429 || status >= 500;
}

export async function comTentativas(fn, { tentativas = 3, esperaBaseMs = 500, dormir = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let ultimo;
  for (let i = 1; i <= tentativas; i += 1) {
    try {
      return await fn(i);
    } catch (erro) {
      ultimo = erro;
      const repetivel = erro instanceof ProviderError ? erro.retryable : true;
      if (!repetivel || i === tentativas) break;
      await dormir(esperaBaseMs * 2 ** (i - 1));
    }
  }
  throw ultimo;
}

export class ModelProvider {
  constructor({ nome, modelo }) {
    this.nome = nome;
    this.modelo = modelo;
  }

  async completar() {
    throw new Error('completar() deve ser implementado pelo provider');
  }
}
