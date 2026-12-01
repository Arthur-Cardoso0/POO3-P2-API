import { FakeUsuarioRepository } from '../../test/fakes/usuario.fake.js';
import { verificarSenha } from '../auth/password.hasher.js';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
} from '../common/errors.js';
import { UsuariosService } from './usuarios.service.js';

describe('UsuariosService', () => {
  let repo: FakeUsuarioRepository;
  let service: UsuariosService;

  beforeEach(() => {
    repo = new FakeUsuarioRepository();
    service = new UsuariosService(repo);
  });

  it('cria usuário com senha provisória (hash) e exige troca no 1º acesso', async () => {
    const criado = await service.criar({
      nome: 'Maria',
      email: 'maria@x.com',
      senha: 'provisoria1',
      perfil: 'OPERADOR',
    });
    expect(criado.deveTrocarSenha).toBe(true);
    const guardado = await repo.buscarPorEmail('maria@x.com');
    expect(guardado?.senha).not.toBe('provisoria1');
    expect(await verificarSenha('provisoria1', guardado!.senha)).toBe(true);
  });

  it('não permite e-mail repetido', async () => {
    repo.semear({ email: 'a@x.com', perfil: 'ADMIN' });
    await expect(
      service.criar({
        nome: 'A',
        email: 'a@x.com',
        senha: 'senha1234',
        perfil: 'OPERADOR',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('redefinir senha grava novo hash e marca como provisória', async () => {
    const u = repo.semear({
      email: 'a@x.com',
      perfil: 'OPERADOR',
      deveTrocarSenha: false,
    });
    await service.redefinirSenha(u.id, 'nova-provisoria');
    const atual = await repo.buscarComSenhaPorId(u.id);
    expect(atual?.deveTrocarSenha).toBe(true);
    expect(await verificarSenha('nova-provisoria', atual!.senha)).toBe(true);
  });

  it('não permite remover o próprio usuário', async () => {
    const admin = repo.semear({ email: 'a@x.com', perfil: 'ADMIN' });
    repo.semear({ email: 'b@x.com', perfil: 'ADMIN' });
    await expect(service.remover(admin.id, admin.id)).rejects.toBeInstanceOf(
      BusinessRuleError,
    );
  });

  it('não permite remover o último administrador', async () => {
    const admin = repo.semear({ email: 'a@x.com', perfil: 'ADMIN' });
    const operador = repo.semear({ email: 'b@x.com', perfil: 'OPERADOR' });
    await expect(service.remover(admin.id, operador.id)).rejects.toThrow(
      /ao menos um administrador/,
    );
  });

  it('remove operador normalmente', async () => {
    const admin = repo.semear({ email: 'a@x.com', perfil: 'ADMIN' });
    const operador = repo.semear({ email: 'b@x.com', perfil: 'OPERADOR' });
    await service.remover(operador.id, admin.id);
    expect(await repo.buscarPorId(operador.id)).toBeNull();
  });

  it('não permite alterar o próprio perfil nem rebaixar o último administrador', async () => {
    const admin = repo.semear({ email: 'a@x.com', perfil: 'ADMIN' });
    const outro = repo.semear({ email: 'b@x.com', perfil: 'OPERADOR' });
    await expect(
      service.atualizar(admin.id, { perfil: 'OPERADOR' }, admin.id),
    ).rejects.toThrow(/próprio perfil/);
    repo.semear({ email: 'c@x.com', perfil: 'ADMIN' });
    // com 2 admins, outro admin pode rebaixar o primeiro
    const executor = [...repo.usuarios.values()].find(
      (u) => u.email === 'c@x.com',
    )!;
    await service.atualizar(admin.id, { perfil: 'OPERADOR' }, executor.id);
    // agora só resta 1 admin (c): rebaixá-lo é proibido
    await expect(
      service.atualizar(executor.id, { perfil: 'OPERADOR' }, outro.id),
    ).rejects.toThrow(/ao menos um administrador/);
  });

  it('lança NotFoundError para usuário inexistente', async () => {
    await expect(
      service.redefinirSenha(99, 'qualquer123'),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
