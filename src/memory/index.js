const agora = () => new Date().toISOString();

export class ShortTermMemory {
  constructor(limit = 200) {
    this.limit = limit;
    this.items = [];
  }

  push(entry) {
    this.items.push({ at: agora(), ...entry });
    if (this.items.length > this.limit) this.items.shift();
  }

  recent(n = 20) {
    return this.items.slice(-n);
  }

  clear() {
    this.items = [];
  }
}

function termos(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);
}

export class MemoryService {
  constructor(store) {
    this.store = store;
    this.curto = new ShortTermMemory();
  }

  criarTarefa(goal) {
    const r = this.store.run(
      'INSERT INTO tasks (goal, status, created_at) VALUES (?, ?, ?)',
      [goal, 'running', agora()],
    );
    return Number(r.lastInsertRowid);
  }

  finalizarTarefa(taskId, status) {
    this.store.run('UPDATE tasks SET status = ?, finished_at = ? WHERE id = ?', [status, agora(), taskId]);
  }

  historico(limite = 20) {
    return this.store.all(
      'SELECT id, goal, status, created_at, finished_at FROM tasks ORDER BY id DESC LIMIT ?',
      [limite],
    );
  }

  registrarEvento(taskId, { level = 'info', agent = null, message, data = null }) {
    this.curto.push({ taskId, level, agent, message });
    this.store.run(
      'INSERT INTO events (task_id, level, agent, message, data, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [taskId, level, agent, message, data === null ? null : JSON.stringify(data), agora()],
    );
  }

  eventos(taskId) {
    return this.store.all('SELECT level, agent, message, data, created_at FROM events WHERE task_id = ? ORDER BY id', [taskId])
      .map((e) => ({ ...e, data: e.data ? JSON.parse(e.data) : null }));
  }

  registrarDecisao(taskId, agent, decision, reason = '') {
    this.store.run(
      'INSERT INTO decisions (task_id, agent, decision, reason, created_at) VALUES (?, ?, ?, ?, ?)',
      [taskId, agent, decision, reason, agora()],
    );
  }

  registrarErro(taskId, signature, message, solution = null) {
    this.store.run(
      'INSERT INTO errors (task_id, signature, message, solution, created_at) VALUES (?, ?, ?, ?, ?)',
      [taskId, signature, message, solution, agora()],
    );
  }

  solucoesConhecidas(signature, limite = 5) {
    return this.store.all(
      'SELECT message, solution FROM errors WHERE signature = ? AND solution IS NOT NULL ORDER BY id DESC LIMIT ?',
      [signature, limite],
    );
  }

  salvarDocumento(path, body, summary = '') {
    this.store.run(
      `INSERT INTO documents (path, summary, body, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(path) DO UPDATE SET summary = excluded.summary, body = excluded.body, updated_at = excluded.updated_at`,
      [path, summary, body, agora()],
    );
  }

  relacionar(origem, destino, tipo = 'relacionado') {
    this.store.run(
      'INSERT OR IGNORE INTO relations (source, target, kind) VALUES (?, ?, ?)',
      [origem, destino, tipo],
    );
  }

  recuperar(consulta, limite = 5) {
    const busca = termos(consulta);
    if (!busca.length) return [];
    const docs = this.store.all('SELECT path, summary, body FROM documents');
    const pontuados = docs.map((d) => {
      const alvo = termos(`${d.path} ${d.summary} ${d.body}`);
      const conj = new Set(alvo);
      const acertos = busca.filter((t) => conj.has(t)).length;
      return { path: d.path, summary: d.summary, score: acertos / busca.length };
    });
    return pontuados
      .filter((d) => d.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limite);
  }

  vizinhos(nome) {
    return this.store
      .all(
        'SELECT target AS nome, kind FROM relations WHERE source = ? UNION SELECT source AS nome, kind FROM relations WHERE target = ?',
        [nome, nome],
      )
      .map((linha) => ({ nome: linha.nome, kind: linha.kind }));
  }

  definir(chave, valor) {
    this.store.run(
      'INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      [chave, JSON.stringify(valor), agora()],
    );
  }

  obter(chave) {
    const linha = this.store.get('SELECT value FROM kv WHERE key = ?', [chave]);
    return linha ? JSON.parse(linha.value) : null;
  }
}
