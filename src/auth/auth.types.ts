export type Perfil = 'ADMIN' | 'OPERADOR';

export interface UsuarioAutenticado {
  id: number;
  perfil: Perfil;
  /** true enquanto o usuário usa uma senha provisória (só pode trocar a senha). */
  trocarSenha: boolean;
}
