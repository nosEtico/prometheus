import { promises as fs } from 'node:fs';
import path from 'node:path';

const agora = () => new Date().toISOString();

async function listarTestes(raiz) {
  try {
    const nomes = await fs.readdir(path.join(raiz, 'test'));
    return nomes.filter((n) => n.endsWith('.test.js')).sort().map((n) => path.join('test', n));
  } catch (erro) {
    if (erro.code === 'ENOENT') return [];
    throw erro;
  }
}

export class VerificationEngine {
  constructor({ workspace, memory = null }) {
    this.workspace = workspace;
    this.memory = memory;
  }

  async verificar({ taskId = null, arquivos = [], checarSintaxe = true, testes = false }) {
    const evidencias = [];
    const problemas = [];

    for (const arquivo of arquivos) {
      const existe = await this.workspace.existe(arquivo);
      evidencias.push({ tipo: 'arquivo-existe', alvo: arquivo, ok: existe, em: agora() });
      if (!existe) {
        problemas.push(`arquivo ausente ou ilegível: ${arquivo}`);
        continue;
      }
      if (checarSintaxe && arquivo.endsWith('.js')) {
        const r = await this.workspace.executar('node-check', [arquivo]);
        const ok = r.codigoSaida === 0;
        evidencias.push({ tipo: 'sintaxe', alvo: arquivo, ok, codigoSaida: r.codigoSaida, saida: r.saida, duracaoMs: r.duracaoMs, em: agora() });
        if (!ok) problemas.push(`erro de sintaxe em ${arquivo}`);
      }
    }

    if (testes) {
      const arquivosTeste = await listarTestes(this.workspace.raiz);
      if (arquivosTeste.length === 0) {
        problemas.push('nenhum teste encontrado em test/');
      }
      for (const arquivo of arquivosTeste) {
        const r = await this.workspace.executar('node-run', [arquivo]);
        const ok = r.codigoSaida === 0;
        evidencias.push({ tipo: 'testes', alvo: arquivo, ok, codigoSaida: r.codigoSaida, saida: r.saida, duracaoMs: r.duracaoMs, em: agora() });
        if (!ok) problemas.push(`testes falharam em ${arquivo}`);
      }
    }

    const aprovado = problemas.length === 0 && evidencias.length > 0;
    const veredito = {
      aprovado,
      problemas,
      evidencias,
      emitidoEm: agora(),
    };

    if (this.memory && taskId !== null) {
      this.memory.registrarEvento(taskId, {
        level: aprovado ? 'info' : 'warn',
        agent: 'verifier',
        message: aprovado ? 'verificação aprovada' : 'verificação reprovada',
        data: { problemas, evidencias: evidencias.length },
      });
      for (const p of problemas) {
        this.memory.registrarErro(taskId, assinatura(p), p, null);
      }
    }
    return veredito;
  }
}

export function assinatura(mensagem) {
  return String(mensagem).toLowerCase().replace(/[0-9]+/g, '#').replace(/[^a-z#./ ]+/g, '').trim().slice(0, 120);
}
