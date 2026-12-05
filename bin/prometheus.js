#!/usr/bin/env node
import { carregarEnv } from '../src/config/env.js';
import { criarPrometheus } from '../src/core/index.js';

const [comando, ...resto] = process.argv.slice(2);

function ajuda() {
  console.log(`Uso:
  prometheus run "<objetivo>"   executa um objetivo com os agentes
  prometheus history            lista as tarefas anteriores
  prometheus events <id>        mostra os eventos de uma tarefa`);
}

async function main() {
  if (!comando || comando === '--help' || comando === '-h') {
    ajuda();
    return;
  }

  const env = carregarEnv();
  const app = criarPrometheus(env);
  try {
    if (comando === 'run') {
      const objetivo = resto.join(' ');
      await app.prepararWorkspace();
      app.orchestrator.eventos.on('evento', (e) => {
        const quem = e.agente ? `[${e.agente}] ` : '';
        console.log(`${new Date(e.em).toLocaleTimeString('pt-BR')} ${quem}${e.mensagem}`);
      });
      const relatorio = await app.orchestrator.executar(objetivo);
      console.log(JSON.stringify(relatorio, null, 2));
      process.exitCode = relatorio.aprovado ? 0 : 1;
      return;
    }
    if (comando === 'history') {
      console.table(app.memory.historico());
      return;
    }
    if (comando === 'events') {
      const id = Number(resto[0]);
      if (!Number.isInteger(id)) throw new Error('informe o id da tarefa');
      console.log(JSON.stringify(app.memory.eventos(id), null, 2));
      return;
    }
    ajuda();
    process.exitCode = 2;
  } finally {
    app.fechar();
  }
}

main().catch((erro) => {
  console.error(`erro: ${erro.message}`);
  process.exitCode = 1;
});
