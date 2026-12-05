import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { SqliteStore } from '../memory/store.js';
import { MemoryService } from '../memory/index.js';
import { criarProvider } from '../providers/registry.js';
import { Workspace } from '../tools/workspace.js';
import { VerificationEngine } from '../verification/engine.js';
import { Orchestrator } from './orchestrator.js';

function inteiro(valor, padrao, minimo, maximo) {
  const n = Number(valor ?? padrao);
  if (!Number.isInteger(n) || n < minimo || n > maximo) {
    throw new RangeError(`valor inteiro fora do intervalo ${minimo}-${maximo}: ${valor}`);
  }
  return n;
}

export function carregarConfig(env = process.env, cwd = process.cwd()) {
  const workspace = path.resolve(cwd, env.PROMETHEUS_WORKSPACE || './workspace');
  const banco = env.PROMETHEUS_DB || './data/prometheus.db';
  const precos = env.PROMETHEUS_PRICE_INPUT_PER_MTOK && env.PROMETHEUS_PRICE_OUTPUT_PER_MTOK
    ? {
        entradaPorMilhao: Number(env.PROMETHEUS_PRICE_INPUT_PER_MTOK),
        saidaPorMilhao: Number(env.PROMETHEUS_PRICE_OUTPUT_PER_MTOK),
        moeda: env.PROMETHEUS_PRICE_CURRENCY || 'USD',
      }
    : null;
  return {
    workspace,
    banco: banco === ':memory:' ? banco : path.resolve(cwd, banco),
    maxTentativas: inteiro(env.PROMETHEUS_MAX_ATTEMPTS, 3, 1, 10),
    maxChamadas: inteiro(env.PROMETHEUS_MAX_CALLS, 40, 1, 500),
    precos,
  };
}

export function criarPrometheus(env = process.env, { cwd = process.cwd(), provider = null } = {}) {
  const config = carregarConfig(env, cwd);
  if (config.banco !== ':memory:') mkdirSync(path.dirname(config.banco), { recursive: true });
  const store = new SqliteStore(config.banco);
  const memory = new MemoryService(store);
  const ws = new Workspace(config.workspace);
  const verifier = new VerificationEngine({ workspace: ws, memory });
  const orchestrator = new Orchestrator({
    provider: provider || criarProvider(env),
    memory,
    verifier,
    workspace: ws,
    maxTentativas: config.maxTentativas,
    maxChamadas: config.maxChamadas,
    precos: config.precos,
  });
  return {
    config,
    store,
    memory,
    orchestrator,
    prepararWorkspace: () => ws.iniciar(),
    fechar: () => store.close(),
  };
}
