import { AnthropicProvider, OpenAICompatibleProvider } from './adapters.js';

export function criarProvider(env = process.env) {
  const tipo = env.PROMETHEUS_PROVIDER || 'openai-compatible';
  const modelo = env.PROMETHEUS_MODEL;
  if (!modelo) throw new Error('defina PROMETHEUS_MODEL no arquivo .env');
  const timeoutMs = Number(env.PROMETHEUS_TIMEOUT_MS || 60000);

  if (tipo === 'anthropic') {
    return new AnthropicProvider({ modelo, apiKey: env.ANTHROPIC_API_KEY, timeoutMs });
  }
  if (tipo === 'openai-compatible') {
    return new OpenAICompatibleProvider({
      modelo,
      baseUrl: env.PROMETHEUS_BASE_URL || 'https://api.openai.com/v1',
      apiKey: env.PROMETHEUS_API_KEY,
      timeoutMs,
    });
  }
  throw new Error(`provider desconhecido: ${tipo}`);
}
