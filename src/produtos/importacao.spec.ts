import { lerCsv, lerNumero, linhasParaProdutos } from './importacao.js';

const CAB =
  'Categoria;Produto;Descrição;Preço (R$);Estoque;Vende?;Foto (opcional);Situação';

describe('lerNumero', () => {
  it.each([
    ['12,50', 12.5],
    ['12.50', 12.5],
    ['R$ 12,50', 12.5],
    ['1.234,50', 1234.5],
    ['7', 7],
    ['0', 0],
  ])('lê %s', (texto, esperado) => expect(lerNumero(texto)).toBe(esperado));

  it.each(['', 'abc', '12,5,6', '--3'])('rejeita "%s"', (t) =>
    expect(Number.isNaN(lerNumero(t))).toBe(true),
  );
});

describe('lerCsv', () => {
  it('detecta ";" (Excel pt-BR), remove BOM e aceita CRLF', () => {
    const csv = `\uFEFFa;b;c\r\n1;2;3\r\n`;
    expect(lerCsv(csv)).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('detecta "," e respeita aspas, vírgulas e aspas duplicadas dentro do campo', () => {
    const csv = 'a,b\n"Queijo, minas","disse ""oi"""\n';
    expect(lerCsv(csv)).toEqual([
      ['a', 'b'],
      ['Queijo, minas', 'disse "oi"'],
    ]);
  });
});

describe('linhasParaProdutos', () => {
  const ler = (corpo: string, opcoes = {}) =>
    linhasParaProdutos(lerCsv(`${CAB}\n${corpo}`), opcoes);

  it('converte linha válida (preço com vírgula)', () => {
    const r = ler(
      'Hortifrúti;Alface crespa (unidade);Fresca;3,50;12;Sim;/produtos/alface.jpg;OK',
    );
    expect(r.erros).toEqual([]);
    expect(r.produtos).toEqual([
      {
        linha: 2,
        categoria: 'Hortifrúti',
        nome: 'Alface crespa (unidade)',
        descricao: 'Fresca',
        preco: 3.5,
        estoque: 12,
        ativo: true,
        imagemUrl: '/produtos/alface.jpg',
      },
    ]);
  });

  it('exige preço e estoque quando o produto é vendido, listando todos os erros com o nº da linha', () => {
    const r = ler('Grãos;Feijão;;;;Sim;;\nGrãos;Fubá;;-2;1,5;Sim;;');
    expect(r.produtos).toEqual([]);
    expect(r.erros).toHaveLength(2);
    expect(r.erros[0]).toMatch(
      /Linha 2 \(Feijão\).*falta o preço.*falta o estoque/,
    );
    expect(r.erros[1]).toMatch(
      /Linha 3 \(Fubá\).*preço inválido.*estoque inválido/,
    );
  });

  it('"Vende? = Não" aceita preço e estoque em branco', () => {
    const r = ler('Frutas;Jabuticaba (kg);;;;Não;;');
    expect(r.erros).toEqual([]);
    expect(r.produtos[0]).toMatchObject({
      nome: 'Jabuticaba (kg)',
      ativo: false,
    });
  });

  it('pula linhas vazias e, com a opção, linhas sem preço e estoque', () => {
    const r = ler(
      ';;;;;;;\nFrutas;Manga (kg);;8;5;Sim;;\nFrutas;Goiaba (kg);;;;Sim;;',
      { pularIncompletos: true },
    );
    expect(r.erros).toEqual([]);
    expect(r.produtos.map((p) => p.nome)).toEqual(['Manga (kg)']);
    expect(r.puladas).toEqual([{ linha: 4, nome: 'Goiaba (kg)' }]);
  });

  it('linha em branco com "Vende? = Sim" de fábrica não é erro (linhas extras da planilha)', () => {
    const r = ler(';;;;;Sim;;\nFrutas;Manga (kg);;8;5;Sim;;');
    expect(r.erros).toEqual([]);
    expect(r.produtos.map((p) => p.nome)).toEqual(['Manga (kg)']);
  });

  it('reclama de coluna obrigatória ausente', () => {
    const r = linhasParaProdutos(lerCsv('Categoria;Produto;Estoque\nA;B;1'));
    expect(r.erros[0]).toMatch(/"preco"/);
  });

  it('ignora as linhas de título antes do cabeçalho (como na planilha exportada) e mantém o nº da linha', () => {
    const csv = [
      '"Raízes do Cerrado — lista de produtos, preços e estoque",,,,,,,',
      '"Preencha as colunas em AMARELO",,,,,,,',
      ',,,,,,,',
      'Categoria,Produto,Descrição,Preço (R$),Estoque,Vende?,Foto (opcional),Situação',
      'Frutas,Manga (kg),"Doce, madura",8.5,5,Sim,,OK',
      'Frutas,Goiaba (kg),,,,Sim,,',
    ].join('\n');
    const r = linhasParaProdutos(lerCsv(csv), { pularIncompletos: true });
    expect(r.erros).toEqual([]);
    expect(r.produtos).toEqual([
      {
        linha: 5,
        categoria: 'Frutas',
        nome: 'Manga (kg)',
        descricao: 'Doce, madura',
        preco: 8.5,
        estoque: 5,
        ativo: true,
        imagemUrl: undefined,
      },
    ]);
    expect(r.puladas).toEqual([{ linha: 6, nome: 'Goiaba (kg)' }]);
  });

  it('sem cabeçalho reconhecível, avisa', () => {
    expect(linhasParaProdutos(lerCsv('a;b\n1;2')).erros[0]).toMatch(
      /Cabeçalho não encontrado/,
    );
  });

  it('arquivo vazio', () => {
    expect(linhasParaProdutos([]).erros).toEqual(['O arquivo está vazio.']);
  });

  it('separador ";" com linhas de título antes do cabeçalho (Excel pt-BR)', () => {
    const csv =
      'Lista de produtos;;;\nCategoria;Produto;Preço (R$);Estoque\nFrutas;Manga (kg);8,5;5\n';
    const r = linhasParaProdutos(lerCsv(csv));
    expect(r.erros).toEqual([]);
    expect(r.produtos[0]).toMatchObject({
      nome: 'Manga (kg)',
      preco: 8.5,
      estoque: 5,
      linha: 3,
    });
  });
});
