import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { lerCsv, linhasParaProdutos } from '../src/produtos/importacao.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

/**
 * Importa/atualiza produtos a partir da planilha exportada como CSV.
 *   npm run produtos:importar -- caminho/produtos.csv [--simular] [--pular-incompletos]
 *
 * - Produto é identificado pelo NOME (sem diferenciar maiúsculas): se existe, atualiza; se não, cria.
 * - "Vende? = Não" desativa o produto (ele some da vitrine; os pedidos antigos continuam).
 * - Tudo ou nada: qualquer erro na planilha cancela a importação inteira.
 * - --simular mostra o que aconteceria sem gravar nada.
 */
const args = process.argv.slice(2);
const arquivo = args.find((a) => !a.startsWith('--'));
const simular = args.includes('--simular');
const pularIncompletos = args.includes('--pular-incompletos');

if (!arquivo) {
  console.error(
    'Uso: npm run produtos:importar -- arquivo.csv [--simular] [--pular-incompletos]',
  );
  process.exit(1);
}

/** O Excel antigo salva CSV em Windows-1252: tenta UTF-8 e, se falhar, usa Windows-1252. */
function lerArquivo(caminho: string): string {
  const bytes = readFileSync(caminho);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const leitura = linhasParaProdutos(lerCsv(lerArquivo(arquivo)), {
  pularIncompletos,
});
if (leitura.erros.length > 0) {
  console.error(
    `Foram encontrados ${leitura.erros.length} problema(s) na planilha. Nada foi importado:\n`,
  );
  for (const erro of leitura.erros) console.error(`  • ${erro}`);
  console.error(
    '\nCorrija a planilha, salve de novo como CSV e rode o comando outra vez.',
  );
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    ...(process.env.DB_POOL_MAX
      ? { max: Number(process.env.DB_POOL_MAX) }
      : {}),
  }),
});

class Simulacao extends Error {}

async function main() {
  const resumo = { criados: 0, atualizados: 0, desativados: 0, ignorados: 0 };

  try {
    await prisma.$transaction(
      async (tx) => {
        for (const p of leitura.produtos) {
          const existente = await tx.produto.findFirst({
            where: { nome: { equals: p.nome, mode: 'insensitive' } },
          });

          if (!p.ativo) {
            if (existente) {
              await tx.produto.update({
                where: { id: existente.id },
                data: { ativo: false },
              });
              resumo.desativados++;
            } else {
              resumo.ignorados++; // produto novo que ele não vende: nada a criar
            }
            continue;
          }

          let categoria = await tx.categoria.findFirst({
            where: { nome: { equals: p.categoria, mode: 'insensitive' } },
          });
          categoria ??= await tx.categoria.create({
            data: { nome: p.categoria },
          });

          const dados = {
            nome: p.nome,
            preco: p.preco!,
            estoque: p.estoque!,
            ativo: true,
            categoriaId: categoria.id,
            ...(p.descricao ? { descricao: p.descricao } : {}),
            ...(p.imagemUrl ? { imagemUrl: p.imagemUrl } : {}),
          };
          if (existente) {
            await tx.produto.update({
              where: { id: existente.id },
              data: dados,
            });
            resumo.atualizados++;
          } else {
            await tx.produto.create({ data: dados });
            resumo.criados++;
          }
        }
        if (simular) throw new Simulacao();
      },
      {
        // Bancos na nuvem (ex.: Neon) têm latência por consulta: a importação do catálogo todo
        // passa dos 5 s padrão do Prisma. Tudo continua sendo uma única transação (tudo ou nada).
        maxWait: 30_000,
        timeout: 180_000,
      },
    );
  } catch (erro) {
    if (!(erro instanceof Simulacao)) throw erro;
  }

  console.log(
    simular ? 'SIMULAÇÃO (nada foi gravado):' : 'Importação concluída:',
  );
  console.log(
    `  criados: ${resumo.criados} | atualizados: ${resumo.atualizados} | desativados: ${resumo.desativados} | ignorados (novos e "não vende"): ${resumo.ignorados}`,
  );
  if (leitura.puladas.length > 0) {
    console.log(
      `  puladas por estarem sem preço e estoque (${leitura.puladas.length}):`,
    );
    for (const l of leitura.puladas)
      console.log(`    - linha ${l.linha}: ${l.nome}`);
  }
}

main()
  .catch((erro: unknown) => {
    console.error('Erro ao importar:', erro);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
