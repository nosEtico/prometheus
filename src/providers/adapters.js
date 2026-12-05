import { ModelProvider, ProviderError, classificarStatus, comTentativas } from './base.js';

async function chamar(url, { headers, corpo, timeoutMs }) {
  const controle = new AbortController();
  const temporizador = setTimeout(() => controle.abort(), timeoutMs);
  let resposta;
  try {
    resposta = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(corpo),
      signal: controle.signal,
    });
  } catch (erro) {
    throw new ProviderError(`falha de rede: ${erro.message}`, { retryable: true });
  } finally {
    clearTimeout(temporizador);
  }
  const texto = await resposta.text();
  let dados;
  try {
    dados = texto ? JSON.parse(texto) : {};
  } catch {
    throw new ProviderError('resposta da API não é JSON', { status: resposta.status, retryable: classificarStatus(resposta.status) });
  }
  if (!resposta.ok) {
    const msg = dados?.error?.message || dados?.error || `HTTP ${resposta.status}`;
    throw new ProviderError(`API recusou a chamada: ${msg}`, { status: resposta.status, retryable: classificarStatus(resposta.status) });
  }
  return dados;
}

export class OpenAICompatibleProvider extends ModelProvider {
  constructor({ nome = 'openai-compatible', modelo, baseUrl, apiKey, timeoutMs = 60000, tentativas = 3, esperaBaseMs = 500 }) {
    super({ nome, modelo });
    if (!baseUrl) throw new Error('baseUrl é obrigatório');
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.apiKey = apiKey;
    this.timeoutMs = timeoutMs;
    this.tentativas = tentativas;
    this.esperaBaseMs = esperaBaseMs;
  }

  async completar({ sistema, usuario, maxTokens = 2048 }) {
    const dados = await comTentativas(
      () => chamar(`${this.baseUrl}/chat/completions`, {
        headers: this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {},
        corpo: {
          model: this.modelo,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: sistema },
            { role: 'user', content: usuario },
          ],
        },
        timeoutMs: this.timeoutMs,
      }),
      { tentativas: this.tentativas, esperaBaseMs: this.esperaBaseMs },
    );
    const texto = dados?.choices?.[0]?.message?.content;
    if (typeof texto !== 'string') throw new ProviderError('resposta sem conteúdo de texto', { provider: this.nome });
    return { texto, uso: dados.usage || null, modelo: this.modelo };
  }
}

export class AnthropicProvider extends ModelProvider {
  constructor({ nome = 'anthropic', modelo, apiKey, baseUrl = 'https://api.anthropic.com', timeoutMs = 60000, tentativas = 3, esperaBaseMs = 500 }) {
    super({ nome, modelo });
    if (!apiKey) throw new Error('apiKey é obrigatória para o provider Anthropic');
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.timeoutMs = timeoutMs;
    this.tentativas = tentativas;
    this.esperaBaseMs = esperaBaseMs;
  }

  async completar({ sistema, usuario, maxTokens = 2048 }) {
    const dados = await comTentativas(
      () => chamar(`${this.baseUrl}/v1/messages`, {
        headers: { 'x-api-key': this.apiKey, 'anthropic-version': '2023-06-01' },
        corpo: {
          model: this.modelo,
          max_tokens: maxTokens,
          system: sistema,
          messages: [{ role: 'user', content: usuario }],
        },
        timeoutMs: this.timeoutMs,
      }),
      { tentativas: this.tentativas, esperaBaseMs: this.esperaBaseMs },
    );
    const texto = (dados.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (!texto) throw new ProviderError('resposta sem bloco de texto', { provider: this.nome });
    return { texto, uso: dados.usage || null, modelo: this.modelo };
  }
}
