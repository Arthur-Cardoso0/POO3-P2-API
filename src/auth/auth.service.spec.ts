import { FakeUsuarioRepository } from '../../test/fakes/usuario.fake.js';
import { BusinessRuleError, UnauthorizedError } from '../common/errors.js';
import { AuthService } from './auth.service.js';
import { hashSenha, verificarSenha } from './password.hasher.js';
import { TokenService } from './token.service.js';

describe('AuthService', () => {
  let repo: FakeUsuarioRepository;
  let tokens: TokenService;
  let auth: AuthService;

  beforeEach(async () => {
    process.env.JWT_SECRET = 'segredo-de-teste-123456';
    repo = new FakeUsuarioRepository();
    tokens = new TokenService();
    auth = new AuthService(repo, tokens);
    repo.semear({
      email: 'ana@x.com',
      perfil: 'OPERADOR',
      senha: await hashSenha('senha-atual-1'),
      deveTrocarSenha: true,
    });
  });

  it('login ok devolve token com a marca de senha provisória', async () => {
    const r = await auth.login('ana@x.com', 'senha-atual-1');
    expect(tokens.verificar(r.token)).toMatchObject({
      perfil: 'OPERADOR',
      trocarSenha: true,
    });
    expect(r.usuario).not.toHaveProperty('senha');
    expect(r.usuario.deveTrocarSenha).toBe(true);
  });

  it('login com senha errada ou e-mail inexistente dá a mesma mensagem', async () => {
    await expect(auth.login('ana@x.com', 'errada')).rejects.toThrow(
      'E-mail ou senha incorretos.',
    );
    await expect(auth.login('nao@x.com', 'qualquer')).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('trocar senha: exige a senha atual correta', async () => {
    await expect(
      auth.trocarSenha(1, 'errada', 'nova-senha-123'),
    ).rejects.toThrow('Senha atual incorreta.');
  });

  it('trocar senha: a nova precisa ser diferente da atual', async () => {
    await expect(
      auth.trocarSenha(1, 'senha-atual-1', 'senha-atual-1'),
    ).rejects.toBeInstanceOf(BusinessRuleError);
  });

  it('trocar senha ok: grava novo hash, limpa a marca e devolve token novo', async () => {
    const r = await auth.trocarSenha(1, 'senha-atual-1', 'nova-senha-123');
    expect(tokens.verificar(r.token).trocarSenha).toBe(false);
    expect(r.usuario.deveTrocarSenha).toBe(false);
    const guardado = await repo.buscarComSenhaPorId(1);
    expect(guardado?.deveTrocarSenha).toBe(false);
    expect(await verificarSenha('nova-senha-123', guardado!.senha)).toBe(true);
    // a senha antiga deixa de funcionar
    await expect(
      auth.login('ana@x.com', 'senha-atual-1'),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
