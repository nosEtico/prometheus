import { promises as fs } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import os from 'node:os';

export class WorkspaceError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WorkspaceError';
  }
}

const COMANDOS_PERMITIDOS = {
  'node-check': { exe: process.execPath, args: (arquivo) => ['--check', arquivo] },
  'node-run': { exe: process.execPath, args: (arquivo) => [arquivo] },
};

export class Workspace {
  constructor(raiz, { limiteBytes = 512 * 1024, timeoutMs = 60000 } = {}) {
    if (!raiz) throw new WorkspaceError('raiz do workspace é obrigatória');
    this.raiz = path.resolve(raiz);
    this.limiteBytes = limiteBytes;
    this.timeoutMs = timeoutMs;
  }

  async iniciar() {
    await fs.mkdir(this.raiz, { recursive: true });
    this.raizReal = await fs.realpath(this.raiz);
    return this;
  }

  resolver(relativo) {
    if (typeof relativo !== 'string' || !relativo.trim()) throw new WorkspaceError('caminho vazio');
    if (path.isAbsolute(relativo)) throw new WorkspaceError('caminho absoluto não é permitido');
    if (relativo.includes('\0')) throw new WorkspaceError('caminho inválido');
    const destino = path.resolve(this.raiz, relativo);
    const dentro = destino === this.raiz || destino.startsWith(this.raiz + path.sep);
    if (!dentro) throw new WorkspaceError(`caminho fora do workspace: ${relativo}`);
    return destino;
  }

  async verificarLinks(destino) {
    let atual = destino;
    while (atual.startsWith(this.raiz)) {
      try {
        const real = await fs.realpath(atual);
        const dentro = real === this.raizReal || real.startsWith(this.raizReal + path.sep);
        if (!dentro) throw new WorkspaceError(`link simbólico aponta para fora do workspace: ${atual}`);
        return;
      } catch (erro) {
        if (erro.code !== 'ENOENT') throw erro;
        atual = path.dirname(atual);
      }
    }
  }

  async escrever(relativo, conteudo) {
    if (typeof conteudo !== 'string') throw new WorkspaceError('conteúdo deve ser texto');
    if (Buffer.byteLength(conteudo, 'utf8') > this.limiteBytes) throw new WorkspaceError('arquivo excede o limite');
    const destino = this.resolver(relativo);
    await fs.mkdir(path.dirname(destino), { recursive: true });
    await this.verificarLinks(destino);
    await fs.writeFile(destino, conteudo, 'utf8');
    return { caminho: relativo, bytes: Buffer.byteLength(conteudo, 'utf8') };
  }

  async ler(relativo) {
    const destino = this.resolver(relativo);
    await this.verificarLinks(destino);
    const info = await fs.stat(destino);
    if (info.size > this.limiteBytes) throw new WorkspaceError('arquivo excede o limite de leitura');
    return fs.readFile(destino, 'utf8');
  }

  async existe(relativo) {
    try {
      await this.ler(relativo);
      return true;
    } catch {
      return false;
    }
  }

  async executar(nomeComando, argumentos = []) {
    const comando = COMANDOS_PERMITIDOS[nomeComando];
    if (!comando) throw new WorkspaceError(`comando não permitido: ${nomeComando}`);
    const arquivosAbs = argumentos.map((a) => this.resolver(a));
    const inicio = Date.now();
    let temporario = null;
    let args = comando.args(...arquivosAbs);
    if (nomeComando === 'node-check') {
      // Cópia .mjs: força a leitura como ESM em qualquer versão do Node, sem flags.
      temporario = await fs.mkdtemp(path.join(os.tmpdir(), 'prometheus-check-'));
      const copia = path.join(temporario, 'verificar.mjs');
      await fs.copyFile(arquivosAbs[0], copia);
      args = ['--check', copia];
    }
    return new Promise((resolve) => {
      const processo = spawn(comando.exe, args, { cwd: this.raiz, shell: false, env: { PATH: process.env.PATH || '' } });
      let saida = '';
      const limpar = setTimeout(() => processo.kill('SIGKILL'), this.timeoutMs);
      processo.stdout.on('data', (d) => { saida += d; });
      processo.stderr.on('data', (d) => { saida += d; });
      processo.on('close', async (codigo) => {
        clearTimeout(limpar);
        if (temporario) await fs.rm(temporario, { recursive: true, force: true });
        resolve({
          comando: nomeComando,
          argumentos,
          codigoSaida: codigo,
          duracaoMs: Date.now() - inicio,
          saida: saida.slice(-4000),
        });
      });
    });
  }
}

export const COMANDOS = Object.keys(COMANDOS_PERMITIDOS);
