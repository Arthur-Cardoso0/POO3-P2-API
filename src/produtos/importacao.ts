/**
 * Importação de produtos a partir de uma planilha exportada como CSV.
 * Funções PURAS (sem banco): leitura do CSV e validação linha a linha.
 */

export interface ProdutoImportado {
  /** Número da linha na planilha, para mensagens de erro. */
  linha: number;
  categoria: string;
  nome: string;
  descricao: string;
  /** Obrigatórios quando `ativo` é true. */
  preco?: number;
  estoque?: number;
  ativo: boolean;
  imagemUrl?: string;
}

export interface ResultadoLeitura {
  produtos: ProdutoImportado[];
  /** Linhas com preço e estoque em branco, puladas por opção (`pularIncompletos`). */
  puladas: { linha: number; nome: string }[];
  erros: string[];
}

export interface OpcoesLeitura {
  pularIncompletos?: boolean;
}

const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/** Lê CSV (aspas, aspas duplicadas, CRLF, BOM). O separador (`;` ou `,`) é detectado no cabeçalho. */
export function lerCsv(texto: string): string[][] {
  const limpo = texto.replace(/^\uFEFF/, '');
  const todas = limpo.split(/\r?\n/);
  // A planilha tem linhas de título antes do cabeçalho: o separador é detectado na linha do cabeçalho.
  const referencia =
    todas.find(
      (l) => /categoria/.test(semAcento(l)) && /produto/.test(semAcento(l)),
    ) ??
    todas[0] ??
    '';
  const separador =
    (referencia.match(/;/g)?.length ?? 0) >=
    (referencia.match(/,/g)?.length ?? 0)
      ? ';'
      : ',';

  const linhas: string[][] = [];
  let campo = '';
  let linha: string[] = [];
  let entreAspas = false;

  for (let i = 0; i < limpo.length; i++) {
    const c = limpo[i]!;
    if (entreAspas) {
      if (c === '"' && limpo[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') {
        entreAspas = false;
      } else {
        campo += c;
      }
    } else if (c === '"') {
      entreAspas = true;
    } else if (c === separador) {
      linha.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && limpo[i + 1] === '\n') i++;
      linha.push(campo);
      linhas.push(linha);
      campo = '';
      linha = [];
    } else {
      campo += c;
    }
  }
  if (campo !== '' || linha.length > 0) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas;
}

/** Aceita "12,50", "12.50", "R$ 12,50" e "1.234,50". Devolve NaN se não for número. */
export function lerNumero(texto: string): number {
  let t = texto.replace(/r\$/i, '').replace(/\s/g, '');
  if (t === '') return NaN;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

const NAO = new Set(['nao', 'n', '0', 'false', 'desativado', 'inativo']);

type Coluna =
  | 'categoria'
  | 'produto'
  | 'descricao'
  | 'preco'
  | 'estoque'
  | 'vende'
  | 'foto';

function identificarColuna(titulo: string): Coluna | null {
  const t = semAcento(titulo);
  if (t.startsWith('categoria')) return 'categoria';
  if (t.startsWith('produto') || t === 'nome') return 'produto';
  if (t.startsWith('descri')) return 'descricao';
  if (t.startsWith('preco')) return 'preco';
  if (t.startsWith('estoque')) return 'estoque';
  if (t.startsWith('vende') || t === 'ativo') return 'vende';
  if (t.startsWith('foto') || t.startsWith('imagem')) return 'foto';
  return null;
}

export function linhasParaProdutos(
  linhas: string[][],
  opcoes: OpcoesLeitura = {},
): ResultadoLeitura {
  const resultado: ResultadoLeitura = { produtos: [], puladas: [], erros: [] };
  if (linhas.length === 0) {
    resultado.erros.push('O arquivo está vazio.');
    return resultado;
  }

  // O cabeçalho é a primeira linha que tem as colunas "Categoria" e "Produto" (linhas de título antes dele são ignoradas).
  const posCabecalho = linhas.findIndex((cel) => {
    const colunas = new Set(cel.map(identificarColuna));
    return colunas.has('categoria') && colunas.has('produto');
  });
  if (posCabecalho === -1) {
    resultado.erros.push(
      'Cabeçalho não encontrado: a planilha precisa ter as colunas "Categoria" e "Produto".',
    );
    return resultado;
  }
  const cabecalho = linhas[posCabecalho]!;
  const dados = linhas.slice(posCabecalho + 1);

  const indice = new Map<Coluna, number>();
  cabecalho.forEach((titulo, i) => {
    const coluna = identificarColuna(titulo);
    if (coluna && !indice.has(coluna)) indice.set(coluna, i);
  });
  for (const obrigatoria of [
    'categoria',
    'produto',
    'preco',
    'estoque',
  ] as const) {
    if (!indice.has(obrigatoria)) {
      resultado.erros.push(
        `Coluna obrigatória não encontrada no cabeçalho: "${obrigatoria}".`,
      );
    }
  }
  if (resultado.erros.length > 0) return resultado;

  const pegar = (celulas: string[], coluna: Coluna) =>
    (indice.has(coluna) ? (celulas[indice.get(coluna)!] ?? '') : '').trim();

  dados.forEach((celulas, i) => {
    const linha = posCabecalho + i + 2; // mesmo número da linha na planilha (a contagem começa em 1)
    // Linha vazia: nada preenchido (a coluna "Vende?" vem com "Sim" de fábrica e "Situação" é calculada).
    const preenchida = (
      ['categoria', 'produto', 'descricao', 'preco', 'estoque', 'foto'] as const
    ).some((coluna) => pegar(celulas, coluna) !== '');
    if (!preenchida) return;

    const nome = pegar(celulas, 'produto');
    const categoria = pegar(celulas, 'categoria');
    const vendeTexto = semAcento(pegar(celulas, 'vende'));
    const ativo = !NAO.has(vendeTexto);
    const precoTexto = pegar(celulas, 'preco');
    const estoqueTexto = pegar(celulas, 'estoque');

    const problemas: string[] = [];
    if (nome.length < 2) problemas.push('nome do produto vazio ou muito curto');
    if (!categoria) problemas.push('categoria em branco');

    const preco = precoTexto === '' ? undefined : lerNumero(precoTexto);
    const estoque = estoqueTexto === '' ? undefined : lerNumero(estoqueTexto);

    if (ativo) {
      if (
        precoTexto === '' &&
        estoqueTexto === '' &&
        opcoes.pularIncompletos &&
        problemas.length === 0
      ) {
        resultado.puladas.push({ linha, nome });
        return;
      }
      if (preco === undefined) problemas.push('falta o preço');
      else if (Number.isNaN(preco) || preco <= 0)
        problemas.push(`preço inválido ("${precoTexto}")`);
      if (estoque === undefined) problemas.push('falta o estoque');
      else if (
        Number.isNaN(estoque) ||
        !Number.isInteger(estoque) ||
        estoque < 0
      ) {
        problemas.push(
          `estoque inválido ("${estoqueTexto}"; use número inteiro, 0 ou mais)`,
        );
      }
    } else {
      // Produto marcado como "não vende": preço e estoque, se informados, precisam ser válidos.
      if (preco !== undefined && (Number.isNaN(preco) || preco <= 0))
        problemas.push(`preço inválido ("${precoTexto}")`);
      if (
        estoque !== undefined &&
        (Number.isNaN(estoque) || !Number.isInteger(estoque) || estoque < 0)
      ) {
        problemas.push(`estoque inválido ("${estoqueTexto}")`);
      }
    }

    if (problemas.length > 0) {
      resultado.erros.push(
        `Linha ${linha} (${nome || 'sem nome'}): ${problemas.join('; ')}.`,
      );
      return;
    }

    resultado.produtos.push({
      linha,
      categoria,
      nome,
      descricao: pegar(celulas, 'descricao'),
      preco,
      estoque,
      ativo,
      imagemUrl: pegar(celulas, 'foto') || undefined,
    });
  });

  return resultado;
}
