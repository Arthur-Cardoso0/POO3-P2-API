import type { Perfil } from '../../src/auth/auth.types.js';
import { UsuarioRepository } from '../../src/usuarios/usuarios.repository.js';
import type {
  AtualizacaoUsuario,
  NovoUsuario,
  Usuario,
  UsuarioComSenha,
} from '../../src/usuarios/usuarios.types.js';

/** Repositório em memória usado nos testes unitários (sem banco). */
export class FakeUsuarioRepository extends UsuarioRepository {
  usuarios = new Map<number, UsuarioComSenha>();
  private proximoId = 1;

  semear(
    dados: Partial<UsuarioComSenha> & { email: string; perfil: Perfil },
  ): UsuarioComSenha {
    const usuario: UsuarioComSenha = {
      id: this.proximoId++,
      nome: 'Fulano',
      senha: 'hash-qualquer',
      deveTrocarSenha: false,
      criadoEm: new Date(),
      ...dados,
    };
    this.usuarios.set(usuario.id, usuario);
    return usuario;
  }

  private publico({ senha: _senha, ...resto }: UsuarioComSenha): Usuario {
    return resto;
  }

  async buscarPorId(id: number) {
    const u = this.usuarios.get(id);
    return u ? this.publico(u) : null;
  }
  async buscarPorEmail(email: string) {
    return [...this.usuarios.values()].find((u) => u.email === email) ?? null;
  }
  async buscarComSenhaPorId(id: number) {
    return this.usuarios.get(id) ?? null;
  }
  async criar(dados: NovoUsuario) {
    const u = this.semear({
      nome: dados.nome,
      email: dados.email,
      perfil: dados.perfil,
      senha: dados.senhaHash,
      deveTrocarSenha: dados.deveTrocarSenha,
    });
    return this.publico(u);
  }
  async listar() {
    return [...this.usuarios.values()].map((u) => this.publico(u));
  }
  async atualizar(id: number, dados: AtualizacaoUsuario) {
    const u = { ...this.usuarios.get(id)!, ...dados };
    this.usuarios.set(id, u);
    return this.publico(u);
  }
  async atualizarSenha(
    id: number,
    senhaHash: string,
    deveTrocarSenha: boolean,
  ) {
    this.usuarios.set(id, {
      ...this.usuarios.get(id)!,
      senha: senhaHash,
      deveTrocarSenha,
    });
  }
  async remover(id: number) {
    this.usuarios.delete(id);
  }
  async contarPorPerfil(perfil: Perfil) {
    return [...this.usuarios.values()].filter((u) => u.perfil === perfil)
      .length;
  }
}
