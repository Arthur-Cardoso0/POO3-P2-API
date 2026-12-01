import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import type { RequestAutenticada } from '../auth/auth.guard.js';
import { UsuariosService } from './usuarios.service.js';
import {
  atualizarUsuarioSchema,
  criarUsuarioSchema,
  redefinirSenhaSchema,
  type AtualizarUsuarioDto,
  type CriarUsuarioDto,
  type RedefinirSenhaDto,
} from './usuarios.schemas.js';

@Controller('usuarios')
@Roles('ADMIN')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get()
  listar() {
    return this.usuarios.listar();
  }

  @Post()
  criar(@Body({ schema: criarUsuarioSchema }) dto: CriarUsuarioDto) {
    return this.usuarios.criar(dto);
  }

  @Patch(':id')
  atualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: atualizarUsuarioSchema }) dto: AtualizarUsuarioDto,
    @Req() req: RequestAutenticada,
  ) {
    return this.usuarios.atualizar(id, dto, req.usuario!.id);
  }

  @Post(':id/redefinir-senha')
  @HttpCode(204)
  redefinirSenha(
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: redefinirSenhaSchema }) dto: RedefinirSenhaDto,
  ) {
    return this.usuarios.redefinirSenha(id, dto.novaSenha);
  }

  @Delete(':id')
  @HttpCode(204)
  remover(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestAutenticada,
  ) {
    return this.usuarios.remover(id, req.usuario!.id);
  }
}
