import { Injectable } from '@nestjs/common';
import type { Perfil } from '../auth/auth.types.js';
import { RepositorioBase } from '../common/repository.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AtualizacaoUsuario,
  NovoUsuario,
  Usuario,
  UsuarioComSenha,
} from './usuarios.types.js';

/** Abstração usada pelos serviços (e substituída por um fake nos testes). */
export abstract class UsuarioRepository extends RepositorioBase<
  Usuario,
  NovoUsuario
> {
  protected readonly entidade = 'Usuário';
  abstract buscarPorEmail(email: string): Promise<UsuarioComSenha | null>;
  abstract buscarComSenhaPorId(id: number): Promise<UsuarioComSenha | null>;
  abstract listar(): Promise<Usuario[]>;
  abstract atualizar(id: number, dados: AtualizacaoUsuario): Promise<Usuario>;
  abstract atualizarSenha(
    id: number,
    senhaHash: string,
    deveTrocarSenha: boolean,
  ): Promise<void>;
  abstract remover(id: number): Promise<void>;
  abstract contarPorPerfil(perfil: Perfil): Promise<number>;
}

const selecaoPublica = {
  id: true,
  nome: true,
  email: true,
  perfil: true,
  deveTrocarSenha: true,
  criadoEm: true,
} as const;

@Injectable()
export class PrismaUsuarioRepository extends UsuarioRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  buscarPorId(id: number) {
    return this.prisma.usuario.findUnique({
      where: { id },
      select: selecaoPublica,
    });
  }

  buscarPorEmail(email: string) {
    return this.prisma.usuario.findUnique({ where: { email } });
  }

  buscarComSenhaPorId(id: number) {
    return this.prisma.usuario.findUnique({ where: { id } });
  }

  criar(dados: NovoUsuario) {
    return this.prisma.usuario.create({
      data: {
        nome: dados.nome,
        email: dados.email,
        senha: dados.senhaHash,
        perfil: dados.perfil,
        deveTrocarSenha: dados.deveTrocarSenha,
      },
      select: selecaoPublica,
    });
  }

  listar() {
    return this.prisma.usuario.findMany({
      select: selecaoPublica,
      orderBy: { nome: 'asc' },
    });
  }

  atualizar(id: number, dados: AtualizacaoUsuario) {
    return this.prisma.usuario.update({
      where: { id },
      data: dados,
      select: selecaoPublica,
    });
  }

  async atualizarSenha(
    id: number,
    senhaHash: string,
    deveTrocarSenha: boolean,
  ) {
    await this.prisma.usuario.update({
      where: { id },
      data: { senha: senhaHash, deveTrocarSenha },
    });
  }

  async remover(id: number) {
    await this.prisma.usuario.delete({ where: { id } });
  }

  contarPorPerfil(perfil: Perfil) {
    return this.prisma.usuario.count({ where: { perfil } });
  }
}
