/**
 * Backup do banco de dados (PostgreSQL) com pg_dump.
 *
 *   npm run backup
 *
 * Gera `backups/raizes-AAAA-MM-DD_HH-mm.dump` (formato custom, compactado),
 * confere o arquivo com `pg_restore --list` e apaga os mais antigos,
 * mantendo os últimos BACKUP_MANTER (padrão: 14).
 *
 * Variáveis (.env): DATABASE_URL (obrigatória), BACKUP_DATABASE_URL (opcional,
 * conexão direta), BACKUP_DIR (padrão: backups), BACKUP_MANTER (padrão: 14).
 *
 * Os arquivos têm dados pessoais (LGPD): ficam fora do Git (ver .gitignore)
 * e devem ser guardados em local seguro (ex.: pasta privada do parceiro).
 */
import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';

const PREFIXO = 'raizes-';
const EXTENSAO = '.dump';

/** Converte a URL em variáveis PG*, para a senha não aparecer na linha de comando. */
function ambienteDoPostgres(urlTexto: string): NodeJS.ProcessEnv {
  const url = new URL(urlTexto);
  // pg_dump precisa de conexão direta: o pooler do Neon (host "-pooler") não serve.
  const host = url.hostname.replace('-pooler', '');
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PGHOST: host,
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.replace(/^\//, '')),
  };
  const ssl = url.searchParams.get('sslmode');
  if (ssl) env.PGSSLMODE = ssl;
  return env;
}

function nomeDoArquivo(data: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const dia = `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())}`;
  const hora = `${p(data.getHours())}-${p(data.getMinutes())}`;
  return `${PREFIXO}${dia}_${hora}${EXTENSAO}`;
}

function executar(comando: string, args: string[], env: NodeJS.ProcessEnv) {
  const r = spawnSync(comando, args, { env, encoding: 'utf8' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ENOENT') {
    console.error(
      `\n"${comando}" não foi encontrado. Instale as ferramentas de cliente do PostgreSQL ` +
        '(Windows: instalador oficial em postgresql.org, marcando "Command Line Tools"; ' +
        'Linux: pacote postgresql-client) e abra um novo terminal.',
    );
    process.exit(1);
  }
  return r;
}

function limparAntigos(pasta: string, manter: number) {
  const arquivos = readdirSync(pasta)
    .filter((n) => n.startsWith(PREFIXO) && n.endsWith(EXTENSAO))
    .sort(); // o nome tem a data, então ordem alfabética = ordem cronológica
  for (const nome of arquivos.slice(0, Math.max(0, arquivos.length - manter))) {
    unlinkSync(join(pasta, nome));
    console.log(`Backup antigo removido: ${nome}`);
  }
}

function principal() {
  const urlTexto = process.env.BACKUP_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!urlTexto) {
    console.error('Defina DATABASE_URL (ou BACKUP_DATABASE_URL) no .env.');
    process.exit(1);
  }
  const manter = Number(process.env.BACKUP_MANTER ?? 14);
  const pasta = resolve(process.env.BACKUP_DIR ?? 'backups');
  mkdirSync(pasta, { recursive: true });

  const arquivo = join(pasta, nomeDoArquivo(new Date()));
  const env = ambienteDoPostgres(urlTexto);

  console.log(`Gerando backup de ${env.PGDATABASE} em ${env.PGHOST}...`);
  const dump = executar(
    'pg_dump',
    ['--format=custom', '--no-owner', '--no-privileges', '--file', arquivo],
    env,
  );
  if (dump.status !== 0) {
    console.error(dump.stderr || 'pg_dump falhou.');
    try {
      unlinkSync(arquivo); // não deixa arquivo incompleto passar por backup válido
    } catch {
      /* ainda não existia */
    }
    process.exit(1);
  }

  // Confere que o arquivo é legível e tem as tabelas do projeto.
  const lista = executar('pg_restore', ['--list', arquivo], env);
  if (lista.status !== 0 || !lista.stdout.includes('TABLE DATA')) {
    console.error(
      'O backup foi gerado, mas a verificação falhou:',
      lista.stderr,
    );
    process.exit(1);
  }

  const kb = Math.round(statSync(arquivo).size / 1024);
  console.log(`Backup concluído e verificado: ${arquivo} (${kb} KB)`);
  limparAntigos(pasta, manter);
  console.log(
    'Para restaurar (em banco VAZIO): pg_restore --no-owner --clean --if-exists -d "<URL do banco>" ' +
      arquivo,
  );
}

principal();
