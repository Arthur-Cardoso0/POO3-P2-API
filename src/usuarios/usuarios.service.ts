import { Injectable } from '@nestjs/common';
import { hashSenha } from '../auth/password.hasher.js';
import { BusinessRuleError, ConflictError } from '../common/errors.js';
import { UsuarioRepository } from './usuarios.repository.js';
import type {
  AtualizarUsuarioDto,
  CriarUsuarioDto,
} from './usuarios.schemas.js';

@Injectable()
export class UsuariosService {
  constructor(private readonly repo: UsuarioRepository) {}

  /** O administrador cadastra o usuário com uma senha PROVISÓRIA: ele terá de trocá-la no 1º acesso. */
  async criar(dto: CriarUsuarioDto) {
    if (await this.repo.buscarPorEmail(dto.email)) {
      throw new ConflictError('Já existe um usuário com este e-mail.');
    }
    return this.repo.criar({
      nome: dto.nome,
      email: dto.email,
      senhaHash: await hashSenha(dto.senha),
      perfil: dto.perfil,
      deveTrocarSenha: true,
    });
  }

  listar() {
    return this.repo.listar();
  }

  obter(id: number) {
    return this.repo.obter(id);
  }

  async atualizar(id: number, dto: AtualizarUsuarioDto, executorId: number) {
    const usuario = await this.repo.obter(id);
    if (dto.perfil && dto.perfil !== usuario.perfil) {
      if (id === executorId) {
        throw new BusinessRuleError(
          'Você não pode alterar o seu próprio perfil.',
        );
      }
      await this.garantirOutroAdministrador(usuario.perfil);
    }
    return this.repo.atualizar(id, dto);
  }

  /** Redefinição feita por um administrador: gera nova senha provisória. */
  async redefinirSenha(id: number, novaSenha: string) {
    await this.repo.obter(id);
    await this.repo.atualizarSenha(id, await hashSenha(novaSenha), true);
  }

  async remover(id: number, executorId: number) {
    if (id === executorId) {
      throw new BusinessRuleError(
        'Você não pode remover o seu próprio usuário.',
      );
    }
    const usuario = await this.repo.obter(id);
    await this.garantirOutroAdministrador(usuario.perfil);
    await this.repo.remover(id);
  }

  /** Regra: o sistema nunca pode ficar sem administrador. */
  private async garantirOutroAdministrador(perfilAtual: string) {
    if (
      perfilAtual === 'ADMIN' &&
      (await this.repo.contarPorPerfil('ADMIN')) <= 1
    ) {
      throw new BusinessRuleError(
        'É necessário manter ao menos um administrador.',
      );
    }
  }
}
