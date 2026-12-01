import { Injectable } from '@nestjs/common';
import {
  BusinessRuleError,
  NotFoundError,
  UnauthorizedError,
} from '../common/errors.js';
import { UsuarioRepository } from '../usuarios/usuarios.repository.js';
import { hashSenha, verificarSenha } from './password.hasher.js';
import { TokenService } from './token.service.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly usuarios: UsuarioRepository,
    private readonly tokens: TokenService,
  ) {}

  async login(email: string, senha: string) {
    const usuario = await this.usuarios.buscarPorEmail(email);
    // Mesma mensagem para e-mail inexistente e senha errada (não revela quais e-mails existem).
    if (!usuario || !(await verificarSenha(senha, usuario.senha))) {
      throw new UnauthorizedError('E-mail ou senha incorretos.');
    }
    const { senha: _senha, ...publico } = usuario;
    return {
      token: this.tokens.gerar({
        id: usuario.id,
        perfil: usuario.perfil,
        trocarSenha: usuario.deveTrocarSenha,
      }),
      usuario: publico,
    };
  }

  /** O próprio usuário troca a senha (obrigatório quando a senha é provisória). */
  async trocarSenha(usuarioId: number, senhaAtual: string, novaSenha: string) {
    const usuario = await this.usuarios.buscarComSenhaPorId(usuarioId);
    if (!usuario) throw new NotFoundError('Usuário', usuarioId);
    if (!(await verificarSenha(senhaAtual, usuario.senha))) {
      throw new BusinessRuleError('Senha atual incorreta.');
    }
    if (senhaAtual === novaSenha) {
      throw new BusinessRuleError('A nova senha deve ser diferente da atual.');
    }
    await this.usuarios.atualizarSenha(
      usuarioId,
      await hashSenha(novaSenha),
      false,
    );

    const { senha: _senha, ...publico } = usuario;
    return {
      // Novo token, já sem a marca de "senha provisória"
      token: this.tokens.gerar({
        id: usuario.id,
        perfil: usuario.perfil,
        trocarSenha: false,
      }),
      usuario: { ...publico, deveTrocarSenha: false },
    };
  }
}
