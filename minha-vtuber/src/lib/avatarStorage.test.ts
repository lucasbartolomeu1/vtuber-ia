import { describe, expect, it } from 'vitest';
import {
  deriveAvatarNameFromFileName,
  formatAvatarFileSize,
  hasGlbMagicHeader,
  isValidVrmFileName,
} from './avatarStorage';

describe('avatarStorage helpers', () => {
  it('valida extensão .vrm sem diferenciar maiúsculas e minúsculas', () => {
    expect(isValidVrmFileName('meu_avatar.vrm')).toBe(true);
    expect(isValidVrmFileName('AVATAR.VRM')).toBe(true);
    expect(isValidVrmFileName('modelo.glb')).toBe(false);
    expect(isValidVrmFileName('texto.txt')).toBe(false);
  });

  it('valida cabeçalho binário glTF (GLB) de arquivos VRM', () => {
    const valid = new Uint8Array([
      0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00, 0x10, 0x00, 0x00, 0x00,
    ]);
    const invalid = new Uint8Array([
      0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    ]);
    const tooShort = new Uint8Array([0x67, 0x6c, 0x54, 0x46]);

    expect(hasGlbMagicHeader(valid.buffer)).toBe(true);
    expect(hasGlbMagicHeader(invalid.buffer)).toBe(false);
    expect(hasGlbMagicHeader(tooShort.buffer)).toBe(false);
  });

  it('deriva nome legível do arquivo e formata tamanho', () => {
    expect(deriveAvatarNameFromFileName('minha_vtuber-v2.vrm')).toBe(
      'minha vtuber v2',
    );
    expect(formatAvatarFileSize(512 * 1024)).toBe('512 KB');
    expect(formatAvatarFileSize(14.2 * 1024 * 1024)).toBe('14,2 MB');
  });
});
