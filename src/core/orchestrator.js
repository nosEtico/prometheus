import { EventEmitter } from 'node:events';
import { AGENTES } from '../agents/definitions.js';
import { AgentOutputError } from '../agents/base.js';
import { ProviderError } from '../providers/base.js';

export class BudgetError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BudgetError';
  }
}

export function validarObjetivo(objetivo) {
  if (typeof objetivo !== 'string') throw new TypeError('o objetivo deve ser texto');
  const limpo = objetivo.trim();
  if (limpo.length < 10) throw new RangeError('o objetivo precisa ter ao menos 10 caracteres');
  if (limpo.length > 2000) throw new RangeError('o objetivo excede 2000 caracteres');
  return limpo;
}

function contarUso(acumulado, uso) {
  if (!uso) return acumulado;
  return {
    entrada: acumulado.entrada + (uso.input_tokens ?? uso.prompt_tokens ?? 0),
    saida: acumulado.saida + (uso.output_tokens ?? uso.completion_tokens ?? 0),
  };
}

export class Orchestrator {
  constructor({ provider, memory, verifier, workspace, maxTentativas = 3, maxChamadas = 40, precos = null }) {
    this.provider = provider;
    this.memory = memory;
    this.verifier = verifier;
    this.workspace = workspace;
    this.maxTentativas = maxTentativas;
    this.maxChamadas = maxChamadas;
    this.precos = precos;
    this.eventos = new EventEmitter();
    this.chamadas = 0;
    this.uso = { entrada: 0, saida: 0 };
  }

  registrar(taskId, agente, mensagem, dados = null, nivel = 'info') {
    this.memory.registrarEvento(taskId, { level: nivel, agent: agente, message: mensagem, data: dados });
    this.eventos.emit('evento', { taskId, agente, mensagem, nivel, dados, em: new Date().toISOString() });
  }

  async chamarAgente(nome, entrada, taskId) {
    if (this.chamadas >= this.maxChamadas) throw new BudgetError(`limite de ${this.maxChamadas} chamadas ao modelo atingido`);
    this.chamadas += 1;
    const agente = AGENTES[nome];
    const resultado = await agente.executar(this.provider, entrada);
    this.uso = contarUso(this.uso, resultado.uso);
    this.registrar(taskId, nome, 'resposta recebida', { chamadaN: this.chamadas });
    return resultado.saida;
  }

  async gravar(taskId, arquivos) {
    const gravados = [];
    for (const arq of arquivos) {
      const r = await this.workspace.escrever(arq.caminho, arq.conteudo);
      this.memory.salvarDocumento(arq.caminho, arq.conteudo, `gerado na tarefa ${taskId}`);
      this.memory.relacionar(`tarefa:${taskId}`, arq.caminho, 'produziu');
      gravados.push(r);
      this.registrar(taskId, 'ENGINEER', `arquivo gravado: ${arq.caminho}`, { bytes: r.bytes });
    }
    return gravados;
  }

  async lerArquivos(caminhos) {
    const conteudos = [];
    for (const c of caminhos) {
      conteudos.push({ caminho: c, conteudo: await this.workspace.ler(c) });
    }
    return conteudos;
  }

  async executar(objetivoBruto) {
    const objetivo = validarObjetivo(objetivoBruto);
    const taskId = this.memory.criarTarefa(objetivo);
    this.registrar(taskId, null, 'tarefa criada', { objetivo });
    const relatorio = { taskId, objetivo, status: 'running', aprovado: false, tentativas: 0, problemas: [], evidencias: [], sugestoes: [] };

    try {
      const pesquisa = await this.chamarAgente('RESEARCHER', { objetivo }, taskId);
      this.memory.registrarDecisao(taskId, 'RESEARCHER', 'contexto reunido', JSON.stringify(pesquisa.lacunas));

      const plano = await this.chamarAgente('ARCHITECT', { objetivo, evidencias: pesquisa.evidencias, lacunas: pesquisa.lacunas }, taskId);
      if (!plano.arquivos.length) throw new AgentOutputError('ARCHITECT', 'plano sem arquivos');
      this.memory.registrarDecisao(taskId, 'ARCHITECT', 'plano aceito', plano.passos.join(' | '));
      this.registrar(taskId, 'ARCHITECT', 'plano definido', { arquivos: plano.arquivos.map((a) => a.caminho), testes: plano.testes });

      let bloqueios = [];
      let problemasVerificacao = [];
      let aprovado = false;
      const caminhosProduzidos = plano.arquivos.map((a) => a.caminho);

      for (let tentativa = 1; tentativa <= this.maxTentativas && !aprovado; tentativa += 1) {
        relatorio.tentativas = tentativa;
        this.registrar(taskId, null, `tentativa ${tentativa} de ${this.maxTentativas}`);

        const contextoAnterior = bloqueios.length || problemasVerificacao.length
          ? { bloqueiosDoReviewer: bloqueios, problemasDaVerificacao: problemasVerificacao }
          : {};
        const codigo = await this.chamarAgente('ENGINEER', { objetivo, plano, ...contextoAnterior }, taskId);
        await this.gravar(taskId, codigo.arquivos);

        if (plano.testes.length) {
          const atuais = await this.lerArquivos(caminhosProduzidos);
          const testes = await this.chamarAgente('TESTER', { plano, arquivos: atuais }, taskId);
          await this.gravar(taskId, testes.arquivos);
        }

        const atuais = await this.lerArquivos(caminhosProduzidos);
        const revisao = await this.chamarAgente('REVIEWER', { objetivo, plano, arquivos: atuais }, taskId);
        bloqueios = revisao.bloqueios;
        relatorio.sugestoes = revisao.sugestoes;

        const verificacao = await this.verifier.verificar({
          taskId,
          arquivos: caminhosProduzidos,
          testes: plano.testes.length > 0,
        });
        relatorio.evidencias = verificacao.evidencias;
        problemasVerificacao = verificacao.problemas;
        relatorio.problemas = verificacao.problemas;

        aprovado = verificacao.aprovado && revisao.aprovado;
        if (!aprovado) {
          this.registrar(taskId, null, 'tentativa reprovada', { bloqueios, problemas: problemasVerificacao }, 'warn');
          for (const p of [...bloqueios, ...problemasVerificacao]) {
            this.memory.registrarErro(taskId, p.slice(0, 80), p, null);
          }
        }
      }

      if (aprovado) {
        const otimizacao = await this.chamarAgente('OPTIMIZER', { objetivo, arquivos: await this.lerArquivos(caminhosProduzidos) }, taskId);
        relatorio.sugestoes = [...relatorio.sugestoes, ...otimizacao.sugestoes.map((s) => `${s.arquivo}: ${s.melhoria}`)];
      }

      relatorio.aprovado = aprovado;
      relatorio.status = aprovado ? 'approved' : 'rejected';
    } catch (erro) {
      relatorio.status = 'failed';
      relatorio.erro = erro.message;
      const tipo = erro instanceof ProviderError ? 'erro de provider' : erro.name;
      this.registrar(taskId, null, `execução interrompida (${tipo})`, { mensagem: erro.message }, 'error');
    }

    this.memory.finalizarTarefa(taskId, relatorio.status);
    relatorio.uso = { chamadas: this.chamadas, ...this.uso };
    relatorio.custoEstimado = this.custoEstimado();
    this.registrar(taskId, null, `tarefa finalizada: ${relatorio.status}`, { aprovado: relatorio.aprovado });
    return relatorio;
  }

  custoEstimado() {
    if (!this.precos) return null;
    const { entradaPorMilhao, saidaPorMilhao, moeda = 'USD' } = this.precos;
    const total = (this.uso.entrada * entradaPorMilhao + this.uso.saida * saidaPorMilhao) / 1_000_000;
    return { valor: Number(total.toFixed(6)), moeda };
  }
}
