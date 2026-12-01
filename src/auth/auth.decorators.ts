import { SetMetadata } from '@nestjs/common';
import type { Perfil } from './auth.types.js';

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';

/** Rota aberta (parte pública do sistema, sem login). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Restringe a rota a determinados perfis. Sem @Roles, qualquer usuário logado entra. */
export const Roles = (...perfis: Perfil[]) => SetMetadata(ROLES_KEY, perfis);

export const PERMITIR_SENHA_PROVISORIA_KEY = 'permitirSenhaProvisoria';

/** Rota que o usuário com senha provisória pode acessar (ex.: ver o próprio perfil e trocar a senha). */
export const PermitirComSenhaProvisoria = () =>
  SetMetadata(PERMITIR_SENHA_PROVISORIA_KEY, true);
